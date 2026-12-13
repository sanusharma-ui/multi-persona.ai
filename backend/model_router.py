"""Context-aware multi-provider model router for Groq, NVIDIA NIM, and Gemini.

All model identifiers, route priorities, timeouts, and cooldowns live here.
"""
from __future__ import annotations

import contextvars
import json
import logging
import os
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, Iterator, List, Optional, Sequence, Tuple

import httpx

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Centralized Model & Route Configuration
# ---------------------------------------------------------------------------

NVIDIA_BASE_URL = os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1").rstrip("/")

MODELS: Dict[str, str] = {
    "code": os.getenv("NVIDIA_CODE_MODEL", "minimaxai/minimax-m3.1-flash"),
    "vision": os.getenv("NVIDIA_VISION_MODEL", "nvidia/nemotron-3.5-super-vl-120b-a12b"),
}

GROQ_CHAT_MODELS: List[str] = [
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
]

GROQ_IMAGE_FALLBACK_MODEL: str = os.getenv("GROQ_IMAGE_FALLBACK_MODEL", "qwen/qwen3.8-27b")
GEMINI_TEXT_MODEL: str = os.getenv("GEMINI_TEXT_MODEL", os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
GEMINI_IMAGE_MODEL: str = os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash")

# Classifier runs on existing Groq models only so NVIDIA free-tier RPM is preserved.
CLASSIFIER_MODELS: List[str] = [
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
]

CLASSIFIER_TIMEOUT_SECONDS = float(os.getenv("ROUTER_CLASSIFIER_TIMEOUT", "4.0"))
NVIDIA_FIRST_TOKEN_TIMEOUT = float(os.getenv("NVIDIA_FIRST_TOKEN_TIMEOUT", "18.0"))
NVIDIA_TIMEOUT = httpx.Timeout(
    connect=6.0,
    read=float(os.getenv("NVIDIA_READ_TIMEOUT", "25.0")),
    write=20.0,
    pool=6.0,
)

COOLDOWN_SECONDS: Dict[str, float] = {
    "rate_limit_429": 45.0,
    "model_deprecated_or_missing": 600.0,
    "server_error_5xx": 20.0,
    "timeout": 15.0,
    "auth_error": 300.0,
}

DEFAULT_FALLBACK_ROUTE = "general"


@dataclass(frozen=True)
class ModelTarget:
    provider: str  # "groq" | "nvidia" | "gemini"
    model: str


@dataclass(frozen=True)
class RouteDecision:
    route: str  # "general" | "coding" | "vision"
    reason: str
    classifier_model: Optional[str] = None


def build_route_priority(groq_models: Optional[Sequence[str]] = None) -> Dict[str, List[ModelTarget]]:
    """Return ordered model selection chains for every route."""
    g_targets = [ModelTarget("groq", m) for m in (groq_models or GROQ_CHAT_MODELS)]
    return {
        "coding": [
            ModelTarget("nvidia", MODELS["code"]),
            *g_targets,
            ModelTarget("gemini", GEMINI_TEXT_MODEL),
        ],
        "general": [
            *g_targets,
            ModelTarget("gemini", GEMINI_TEXT_MODEL),
        ],
        "vision": [
            ModelTarget("nvidia", MODELS["vision"]),
            ModelTarget("gemini", GEMINI_IMAGE_MODEL),
            ModelTarget("groq", GROQ_IMAGE_FALLBACK_MODEL),
        ],
    }


ROUTE_PRIORITY: Dict[str, List[ModelTarget]] = build_route_priority()


class EmptyResponseError(ValueError):
    """Raised when a provider returns an empty completion or stream."""


_last_served_var: contextvars.ContextVar[Optional[Dict[str, Optional[Dict[str, str]]]]] = contextvars.ContextVar(
    "last_served_model",
    default=None,
)


def record_served_model(provider: str, model: str, route: Optional[str] = None) -> None:
    if not model:
        return
    meta = {"provider": str(provider or ""), "model": str(model), "route": str(route or "")}
    slot = _last_served_var.get()
    if slot is not None:
        slot["value"] = meta
    else:
        _last_served_var.set({"value": meta})


def get_last_served_model() -> Optional[Dict[str, str]]:
    slot = _last_served_var.get()
    return slot["value"] if slot is not None else None


def new_served_model_slot() -> Dict[str, Optional[Dict[str, str]]]:
    """Create a fresh per-request tracking slot."""
    return {"value": None}


def clear_last_served_model() -> None:
    """Reset the current context's served-model tracking slot."""
    _last_served_var.set(new_served_model_slot())


def bind_served_model_stream(
    gen: Iterator[Any],
    slot: Optional[Dict[str, Optional[Dict[str, str]]]] = None,
) -> Iterator[Any]:
    """Run every step of a generator with the same served-model slot, safe across Starlette threadpool yields."""
    active_slot = slot if slot is not None else new_served_model_slot()
    it = iter(gen)
    while True:
        token = _last_served_var.set(active_slot)
        try:
            item = next(it)
        except StopIteration:
            return
        finally:
            _last_served_var.reset(token)
        yield item


# ---------------------------------------------------------------------------
# NVIDIA API Key Management & Cooldown State
# ---------------------------------------------------------------------------

def get_nvidia_api_keys() -> List[str]:
    """Read NVIDIA_API_KEYS (comma-separated) and/or NVIDIA_API_KEY."""
    keys: List[str] = []
    for item in os.getenv("NVIDIA_API_KEYS", "").split(","):
        cleaned = item.strip()
        if cleaned and cleaned not in keys:
            keys.append(cleaned)
    single = (os.getenv("NVIDIA_API_KEY") or "").strip()
    if single and single not in keys:
        keys.append(single)
    return keys


class CooldownTracker:
    """Thread-safe per-(provider, model) cooldown registry."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._until: Dict[Tuple[str, str], float] = {}

    def mark(self, provider: str, model: str, reason: str) -> None:
        duration = COOLDOWN_SECONDS.get(reason, 0.0)
        if duration <= 0:
            return
        with self._lock:
            self._until[(provider, model)] = time.monotonic() + duration

    def is_cooling_down(self, provider: str, model: str) -> bool:
        now = time.monotonic()
        with self._lock:
            expiry = self._until.get((provider, model), 0.0)
            if expiry <= now:
                self._until.pop((provider, model), None)
                return False
            return True

    def clear(self) -> None:
        with self._lock:
            self._until.clear()


cooldowns = CooldownTracker()


# ---------------------------------------------------------------------------
# Failure Classification
# ---------------------------------------------------------------------------

def _extract_status_code(exc: Exception) -> Optional[int]:
    status = getattr(exc, "status_code", None)
    if isinstance(status, int):
        return status
    resp = getattr(exc, "response", None)
    if resp is not None:
        code = getattr(resp, "status_code", None)
        if isinstance(code, int):
            return code
    return None


def classify_error(exc: Exception) -> str:
    """Classify a provider error into a clear fallback reason."""
    if isinstance(exc, EmptyResponseError):
        return "empty_response"
    if isinstance(exc, (httpx.TimeoutException, TimeoutError)):
        return "timeout"

    status = _extract_status_code(exc)
    text = str(exc).lower()

    if status == 429 or any(k in text for k in ("429", "rate limit", "rate_limit", "too many requests", "quota")):
        return "rate_limit_429"
    if status in (404, 410) or any(
        k in text
        for k in (
            "model_not_found",
            "model_decommissioned",
            "decommissioned",
            "deprecated",
            "does not exist",
            "no longer supported",
            "not found",
        )
    ):
        return "model_deprecated_or_missing"
    if status in (500, 502, 503, 504) or any(
        k in text for k in ("internal server error", "bad gateway", "service unavailable", "overloaded", "502", "503", "504")
    ):
        return "server_error_5xx"
    if status in (401, 403) or "unauthorized" in text or "invalid api key" in text:
        return "auth_error"
    if "timed out" in text or "timeout" in text:
        return "timeout"
    if "empty response" in text or "empty stream" in text or "no choices" in text:
        return "empty_response"
    return "provider_error"


# ---------------------------------------------------------------------------
# Message Inspection & Context-Aware AI Classifier
# ---------------------------------------------------------------------------

def has_image_message(messages: Sequence[Dict[str, Any]]) -> bool:
    for msg in messages:
        content = msg.get("content")
        if not isinstance(content, list):
            continue
        for part in content:
            if isinstance(part, dict) and part.get("type") == "image_url":
                return True
    return False


def _flatten_content(content: Any, limit: int) -> str:
    if isinstance(content, list):
        parts = [str(p.get("text", "")) for p in content if isinstance(p, dict) and p.get("type") == "text"]
        text = " ".join(parts)
    else:
        text = str(content or "")
    text = " ".join(text.split())
    return text[: limit - 3] + "..." if len(text) > limit else text


CLASSIFIER_SYSTEM_PROMPT = (
    "You are a fast query router. Decide whether the latest user message requires a "
    "heavy technical/coding model or a general chat model.\n"
    "Reply with ONLY one lowercase word: 'coding' or 'general'.\n"
    "- 'coding': writing, debugging, refactoring, or reviewing code; system/software architecture; "
    "algorithms, SQL, DevOps debugging; OR a follow-up referring to prior coding context "
    "(e.g., 'now fix it', 'optimize that', 'add tests').\n"
    "- 'general': everyday chat, greetings, emotional support, creative writing, general Q&A, "
    "or switching away from coding to a casual topic."
)


def _build_classifier_messages(messages: Sequence[Dict[str, Any]]) -> List[Dict[str, str]]:
    non_system = [m for m in messages if m.get("role") in {"user", "assistant"}]
    recent = non_system[-7:]
    lines: List[str] = []
    for idx, turn in enumerate(recent):
        is_latest = idx == len(recent) - 1
        role = "USER (latest)" if is_latest and turn.get("role") == "user" else turn.get("role", "user").upper()
        snippet = _flatten_content(turn.get("content"), 1200 if is_latest else 360)
        if snippet:
            lines.append(f"{role}: {snippet}")

    transcript = "\n".join(lines) if lines else "USER (latest): (empty)"
    return [
        {"role": "system", "content": CLASSIFIER_SYSTEM_PROMPT},
        {"role": "user", "content": f"Conversation context:\n{transcript}\n\nRoute ('coding' or 'general'):"},
    ]


def _parse_classifier_label(raw: str) -> Optional[str]:
    cleaned = (raw or "").strip().lower()
    if not cleaned:
        return None
    first_token = cleaned.split()[0].strip(".,:;\"'`()[]{}")
    if first_token in {"coding", "code"}:
        return "coding"
    if first_token in {"general", "chat"}:
        return "general"
    return None


def classify_query(
    messages: Sequence[Dict[str, Any]],
    groq_client: Any = None,
    *,
    force_classify: bool = False,
) -> RouteDecision:
    """Use a fast AI model (with conversation context) to choose the route."""
    if has_image_message(messages):
        decision = RouteDecision(route="vision", reason="image_input", classifier_model=None)
        logger.info("Router decision: route=%s reason=%s", decision.route, decision.reason)
        return decision

    if not force_classify and not get_nvidia_api_keys():
        decision = RouteDecision(route="general", reason="nvidia_unconfigured_default", classifier_model=None)
        logger.info("Router decision: route=%s reason=%s", decision.route, decision.reason)
        return decision

    if groq_client is None:
        decision = RouteDecision(route=DEFAULT_FALLBACK_ROUTE, reason="classifier_fallback:no_groq_client")
        logger.warning("Router decision: route=%s reason=%s", decision.route, decision.reason)
        return decision

    classifier_messages = _build_classifier_messages(messages)
    last_reason = "no_classifier_models"

    for model in CLASSIFIER_MODELS:
        try:
            completion = groq_client.chat.completions.create(
                model=model,
                messages=classifier_messages,
                temperature=0.0,
                max_tokens=64,
                timeout=CLASSIFIER_TIMEOUT_SECONDS,
            )
            choices = getattr(completion, "choices", None) or []
            raw_text = getattr(choices[0].message, "content", "") if choices else ""
            label = _parse_classifier_label(raw_text)
            if label in {"coding", "general"}:
                decision = RouteDecision(route=label, reason="ai_classifier", classifier_model=model)
                logger.info(
                    "Router decision: route=%s reason=%s classifier_model=%s",
                    decision.route,
                    decision.reason,
                    model,
                )
                return decision
            last_reason = f"invalid_output:{(raw_text or '').strip()[:30]}"
            logger.warning("Router classifier %s returned unparseable output: %r", model, raw_text)
        except Exception as exc:
            last_reason = classify_error(exc)
            logger.warning("Router classifier %s failed (%s): %s", model, last_reason, exc)

    decision = RouteDecision(route=DEFAULT_FALLBACK_ROUTE, reason=f"classifier_fallback:{last_reason}")
    logger.warning("Router classifier exhausted; defaulting to route=%s (%s)", decision.route, decision.reason)
    return decision


# ---------------------------------------------------------------------------
# NVIDIA NIM OpenAI-Compatible Calls (Sync + Streaming)
# ---------------------------------------------------------------------------

def _nvidia_headers(api_key: str) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _build_nvidia_payload(
    messages: List[Dict[str, Any]],
    model: str,
    max_output_tokens: int,
    temperature: float,
    *,
    stream: bool,
) -> Dict[str, Any]:
    is_minimax = "minimax" in (model or "").lower()
    payload: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        # MiniMax M3.x models require temperature=1.0, top_p=0.95 to avoid
        # repetition loops and raw <tool_call> / </mm:think> token leaks.
        "temperature": 1.0 if is_minimax else temperature,
        "top_p": 0.95 if is_minimax else 0.9,
        "max_tokens": max_output_tokens,
        "stream": stream,
    }
    if is_minimax:
        payload["reasoning_effort"] = os.getenv("NVIDIA_MINIMAX_REASONING_EFFORT", "low")
    return payload


def call_nvidia(
    messages: List[Dict[str, Any]],
    model: str,
    max_output_tokens: int = 3500,
    temperature: float = 0.5,
    api_keys: Optional[Sequence[str]] = None,
) -> str:
    keys = list(api_keys) if api_keys is not None else get_nvidia_api_keys()
    if not keys:
        raise RuntimeError("NVIDIA_API_KEY is not configured.")

    url = f"{NVIDIA_BASE_URL}/chat/completions"
    payload = _build_nvidia_payload(
        messages,
        model,
        max_output_tokens=max_output_tokens,
        temperature=temperature,
        stream=False,
    )

    last_exc: Optional[Exception] = None
    for idx, key in enumerate(keys):
        try:
            with httpx.Client(timeout=NVIDIA_TIMEOUT) as client:
                resp = client.post(url, headers=_nvidia_headers(key), json=payload)
                resp.raise_for_status()
                data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                raise EmptyResponseError(f"NVIDIA model {model} returned no choices.")
            msg = choices[0].get("message") or {}
            content = msg.get("content")
            if content and str(content).strip():
                return str(content).strip()
            raise EmptyResponseError(f"NVIDIA model {model} returned empty content.")
        except Exception as exc:
            last_exc = exc
            reason = classify_error(exc)
            if reason in {"rate_limit_429", "auth_error"} and idx + 1 < len(keys):
                logger.warning("NVIDIA key #%d hit %s on %s; rotating key.", idx + 1, reason, model)
                continue
            raise

    assert last_exc is not None
    raise last_exc


def stream_nvidia(
    messages: List[Dict[str, Any]],
    model: str,
    max_output_tokens: int = 3500,
    temperature: float = 0.5,
    api_keys: Optional[Sequence[str]] = None,
) -> Iterator[str]:
    keys = list(api_keys) if api_keys is not None else get_nvidia_api_keys()
    if not keys:
        raise RuntimeError("NVIDIA_API_KEY is not configured.")

    url = f"{NVIDIA_BASE_URL}/chat/completions"
    payload = _build_nvidia_payload(
        messages,
        model,
        max_output_tokens=max_output_tokens,
        temperature=temperature,
        stream=True,
    )

    last_exc: Optional[Exception] = None
    for idx, key in enumerate(keys):
        emitted = False
        started = time.monotonic()
        try:
            with httpx.Client(timeout=NVIDIA_TIMEOUT) as client:
                with client.stream("POST", url, headers=_nvidia_headers(key), json=payload) as resp:
                    resp.raise_for_status()
                    for line in resp.iter_lines():
                        if not emitted and (time.monotonic() - started) > NVIDIA_FIRST_TOKEN_TIMEOUT:
                            raise TimeoutError(
                                f"NVIDIA model {model} did not emit content within {NVIDIA_FIRST_TOKEN_TIMEOUT}s."
                            )
                        if not line or not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if not raw or raw == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(raw)
                        except json.JSONDecodeError:
                            continue
                        choices = chunk.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        text = delta.get("content")
                        if text:
                            emitted = True
                            yield text
            if not emitted:
                raise EmptyResponseError(f"NVIDIA model {model} returned an empty stream.")
            return
        except Exception as exc:
            if emitted:
                raise
            last_exc = exc
            reason = classify_error(exc)
            if reason in {"rate_limit_429", "auth_error"} and idx + 1 < len(keys):
                logger.warning("NVIDIA key #%d hit %s on %s stream; rotating key.", idx + 1, reason, model)
                continue
            raise

    assert last_exc is not None
    raise last_exc


# ---------------------------------------------------------------------------
# Route Execution with Ordered Fallback & Logging
# ---------------------------------------------------------------------------

def _ordered_candidates(
    route: str,
    *,
    has_nvidia: bool,
    has_gemini: bool,
    route_table: Optional[Dict[str, List[ModelTarget]]] = None,
    groq_models: Optional[Sequence[str]] = None,
    skip_targets: Optional[Sequence[Tuple[str, str]]] = None,
) -> List[ModelTarget]:
    if route_table is not None:
        table = route_table
    elif groq_models is not None:
        table = build_route_priority(groq_models)
    else:
        table = ROUTE_PRIORITY

    raw_targets = table.get(route) or table[DEFAULT_FALLBACK_ROUTE]
    skipped = set(skip_targets or ())

    available: List[ModelTarget] = []
    for target in raw_targets:
        if (target.provider, target.model) in skipped:
            continue
        if target.provider == "nvidia" and not has_nvidia:
            continue
        if target.provider == "gemini" and not has_gemini:
            continue
        available.append(target)

    ready = [t for t in available if not cooldowns.is_cooling_down(t.provider, t.model)]
    cooling = [t for t in available if cooldowns.is_cooling_down(t.provider, t.model)]
    return ready + cooling


def route_complete(
    messages: List[Dict[str, Any]],
    *,
    groq_client: Any,
    call_groq: Callable[[List[Dict[str, Any]], str, int, bool], str],
    call_gemini: Optional[Callable[[List[Dict[str, Any]], str, int, bool], str]] = None,
    call_nvidia_fn: Callable[..., str] = call_nvidia,
    max_output_tokens: int = 3500,
    decision: Optional[RouteDecision] = None,
    route_table: Optional[Dict[str, List[ModelTarget]]] = None,
    groq_models: Optional[Sequence[str]] = None,
    skip_targets: Optional[Sequence[Tuple[str, str]]] = None,
    nvidia_keys: Optional[Sequence[str]] = None,
) -> Tuple[str, Dict[str, Any]]:
    """Classify (if needed) and execute non-streaming completion with ordered fallbacks."""
    resolved_nvidia_keys = list(nvidia_keys) if nvidia_keys is not None else get_nvidia_api_keys()
    has_nvidia = bool(resolved_nvidia_keys)
    has_gemini = call_gemini is not None

    if decision is None:
        decision = classify_query(messages, groq_client=groq_client, force_classify=has_nvidia)

    is_vision = decision.route == "vision"
    candidates = _ordered_candidates(
        decision.route,
        has_nvidia=has_nvidia,
        has_gemini=has_gemini,
        route_table=route_table,
        groq_models=groq_models,
        skip_targets=skip_targets,
    )

    fallbacks: List[Dict[str, str]] = []
    for target in candidates:
        try:
            if target.provider == "nvidia":
                temp = 0.4 if decision.route == "coding" else 0.5
                text = call_nvidia_fn(
                    messages,
                    target.model,
                    max_output_tokens=max_output_tokens,
                    temperature=temp,
                    api_keys=resolved_nvidia_keys,
                )
            elif target.provider == "groq":
                text = call_groq(messages, target.model, max_output_tokens, is_vision)
            elif target.provider == "gemini" and call_gemini is not None:
                text = call_gemini(messages, target.model, max_output_tokens, is_vision)
            else:
                continue

            if not text or not str(text).strip():
                raise EmptyResponseError(f"Empty response from {target.provider}:{target.model}")

            meta = {
                "route": decision.route,
                "route_reason": decision.reason,
                "classifier_model": decision.classifier_model,
                "provider": target.provider,
                "model": target.model,
                "fallbacks": fallbacks,
            }
            record_served_model(target.provider, target.model, decision.route)
            logger.info(
                "Route served: route=%s provider=%s model=%s fallbacks=%d",
                decision.route,
                target.provider,
                target.model,
                len(fallbacks),
            )
            return str(text).strip(), meta
        except Exception as exc:
            reason = classify_error(exc)
            cooldowns.mark(target.provider, target.model, reason)
            fallbacks.append({"provider": target.provider, "model": target.model, "reason": reason})
            logger.warning(
                "Route fallback: route=%s provider=%s model=%s reason=%s error=%s",
                decision.route,
                target.provider,
                target.model,
                reason,
                exc,
            )

    raise RuntimeError(f"All providers failed for route={decision.route}.")


def route_stream(
    messages: List[Dict[str, Any]],
    *,
    groq_client: Any,
    stream_groq: Callable[[List[Dict[str, Any]], str, int, bool], Iterator[str]],
    stream_gemini: Optional[Callable[[List[Dict[str, Any]], str, int, bool], Iterator[str]]] = None,
    stream_nvidia_fn: Callable[..., Iterator[str]] = stream_nvidia,
    max_output_tokens: int = 3500,
    decision: Optional[RouteDecision] = None,
    route_table: Optional[Dict[str, List[ModelTarget]]] = None,
    groq_models: Optional[Sequence[str]] = None,
    skip_targets: Optional[Sequence[Tuple[str, str]]] = None,
    nvidia_keys: Optional[Sequence[str]] = None,
) -> Iterator[str]:
    """Classify (if needed) and stream tokens with automatic fallback before first token."""
    resolved_nvidia_keys = list(nvidia_keys) if nvidia_keys is not None else get_nvidia_api_keys()
    has_nvidia = bool(resolved_nvidia_keys)
    has_gemini = stream_gemini is not None

    if decision is None:
        decision = classify_query(messages, groq_client=groq_client, force_classify=has_nvidia)

    is_vision = decision.route == "vision"
    candidates = _ordered_candidates(
        decision.route,
        has_nvidia=has_nvidia,
        has_gemini=has_gemini,
        route_table=route_table,
        groq_models=groq_models,
        skip_targets=skip_targets,
    )

    fallback_count = 0
    for target in candidates:
        emitted = False
        try:
            if target.provider == "nvidia":
                temp = 0.4 if decision.route == "coding" else 0.5
                stream_iter = stream_nvidia_fn(
                    messages,
                    target.model,
                    max_output_tokens=max_output_tokens,
                    temperature=temp,
                    api_keys=resolved_nvidia_keys,
                )
            elif target.provider == "groq":
                stream_iter = stream_groq(messages, target.model, max_output_tokens, is_vision)
            elif target.provider == "gemini" and stream_gemini is not None:
                stream_iter = stream_gemini(messages, target.model, max_output_tokens, is_vision)
            else:
                continue

            for delta in stream_iter:
                if delta:
                    emitted = True
                    yield delta

            if not emitted:
                raise EmptyResponseError(f"Empty stream from {target.provider}:{target.model}")

            record_served_model(target.provider, target.model, decision.route)
            logger.info(
                "Route stream served: route=%s provider=%s model=%s fallbacks=%d",
                decision.route,
                target.provider,
                target.model,
                fallback_count,
            )
            return
        except Exception as exc:
            if emitted:
                raise
            reason = classify_error(exc)
            cooldowns.mark(target.provider, target.model, reason)
            fallback_count += 1
            logger.warning(
                "Route stream fallback: route=%s provider=%s model=%s reason=%s error=%s",
                decision.route,
                target.provider,
                target.model,
                reason,
                exc,
            )

    raise RuntimeError(f"All stream providers failed for route={decision.route}.")
