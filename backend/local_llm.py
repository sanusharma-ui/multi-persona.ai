"""OpenAI-compatible Local / Colab (Ngrok) LLM channel with per-request ContextVar isolation."""
import contextvars
import json
import logging
from dataclasses import dataclass
from typing import Any, Dict, Iterator, List, Optional
from urllib.parse import urlparse

import httpx

logger = logging.getLogger(__name__)

LOCAL_LLM_TIMEOUT = httpx.Timeout(connect=15.0, read=None, write=60.0, pool=15.0)


@dataclass(frozen=True)
class LocalLlmConfig:
    base_url: str
    model: str = ""
    api_key: str = "local"
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None


_local_llm_var: contextvars.ContextVar[Optional[LocalLlmConfig]] = contextvars.ContextVar(
    "local_llm_config",
    default=None,
)


def normalize_base_url(raw_url: str) -> str:
    url = (raw_url or "").strip().rstrip("/")
    if not url or len(url) > 512:
        raise ValueError("Invalid local LLM URL.")
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Local LLM URL must start with http:// or https://.")
    if parsed.username or parsed.password:
        raise ValueError("Credentials in URL are not allowed.")
    for suffix in ("/v1/chat/completions", "/v1/models", "/chat/completions", "/models", "/v1"):
        if url.endswith(suffix):
            url = url[: -len(suffix)].rstrip("/")
            break
    return url


def extract_local_llm_config(headers: Any) -> Optional[LocalLlmConfig]:
    if not headers:
        return None
    raw_url = (headers.get("x-local-llm-url") or "").strip()
    if not raw_url:
        return None
    base_url = normalize_base_url(raw_url)
    model = (headers.get("x-local-llm-model") or "").strip()[:128]
    api_key = (headers.get("x-local-llm-key") or "").strip()[:256] or "local"
    temperature: Optional[float] = None
    raw_temp = (headers.get("x-local-llm-temperature") or "").strip()
    if raw_temp:
        try:
            parsed_temp = float(raw_temp)
            if 0.0 <= parsed_temp <= 2.0:
                temperature = parsed_temp
        except ValueError:
            pass
    max_tokens: Optional[int] = None
    raw_max = (headers.get("x-local-llm-max-tokens") or "").strip()
    if raw_max:
        try:
            parsed_max = int(raw_max)
            if parsed_max > 0:
                max_tokens = parsed_max
        except ValueError:
            pass
    return LocalLlmConfig(
        base_url=base_url,
        model=model,
        api_key=api_key,
        temperature=temperature,
        max_tokens=max_tokens,
    )


def get_active_local_llm() -> Optional[LocalLlmConfig]:
    return _local_llm_var.get()


def set_active_local_llm(config: Optional[LocalLlmConfig]) -> contextvars.Token:
    return _local_llm_var.set(config)


def reset_active_local_llm(token: contextvars.Token) -> None:
    try:
        _local_llm_var.reset(token)
    except ValueError:
        _local_llm_var.set(None)


def _request_headers(config: LocalLlmConfig) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {config.api_key or 'local'}",
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
    }


def list_local_models(config: LocalLlmConfig) -> List[str]:
    url = f"{config.base_url}/v1/models"
    with httpx.Client(timeout=15.0) as client:
        resp = client.get(url, headers=_request_headers(config))
        resp.raise_for_status()
        data = resp.json()
    items = data.get("data") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return []
    return [str(item.get("id")) for item in items if isinstance(item, dict) and item.get("id")]


def _resolve_model(config: LocalLlmConfig) -> str:
    if config.model:
        return config.model
    try:
        models = list_local_models(config)
        if models:
            return models[0]
    except Exception as exc:
        logger.debug("Could not auto-detect local model from /v1/models: %s", exc)
    return "local-model"


def _pick_temperature(config: LocalLlmConfig, messages: List[Dict[str, Any]]) -> float:
    if config.temperature is not None:
        return config.temperature
    sys_text = ""
    if messages and messages[0].get("role") == "system":
        sys_text = str(messages[0].get("content") or "").lower()
    if "principal software engineer" in sys_text or "shifts assistant" in sys_text:
        return 0.4
    return 0.65


def call_local_llm(
    config: LocalLlmConfig,
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    model = _resolve_model(config)
    effective_max = config.max_tokens if config.max_tokens is not None else max_output_tokens
    payload: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": _pick_temperature(config, messages),
        "top_p": 0.92,
        "stream": False,
    }
    if effective_max is not None and effective_max > 0:
        payload["max_tokens"] = effective_max
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    url = f"{config.base_url}/v1/chat/completions"
    with httpx.Client(timeout=LOCAL_LLM_TIMEOUT) as client:
        resp = client.post(url, headers=_request_headers(config), json=payload)
        if tools and resp.status_code in (400, 404, 422):
            payload.pop("tools", None)
            payload.pop("tool_choice", None)
            resp = client.post(url, headers=_request_headers(config), json=payload)
        resp.raise_for_status()
        data = resp.json()

    choices = data.get("choices") or []
    if not choices:
        raise ValueError("Local LLM returned no choices.")
    return choices[0].get("message") or {}


def stream_local_llm(
    config: LocalLlmConfig,
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
) -> Iterator[Dict[str, Any]]:
    model = _resolve_model(config)
    effective_max = config.max_tokens if config.max_tokens is not None else max_output_tokens
    payload: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": _pick_temperature(config, messages),
        "top_p": 0.92,
        "stream": True,
    }
    if effective_max is not None and effective_max > 0:
        payload["max_tokens"] = effective_max
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    url = f"{config.base_url}/v1/chat/completions"

    def _run_stream(body: Dict[str, Any]) -> Iterator[Dict[str, Any]]:
        with httpx.Client(timeout=LOCAL_LLM_TIMEOUT) as client:
            with client.stream("POST", url, headers=_request_headers(config), json=body) as resp:
                if body.get("tools") and resp.status_code in (400, 404, 422):
                    raise _ToolsUnsupportedError()
                resp.raise_for_status()
                for line in resp.iter_lines():
                    if not line:
                        continue
                    if line.startswith("data:"):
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
                        if delta:
                            yield delta

    try:
        yield from _run_stream(payload)
    except _ToolsUnsupportedError:
        payload.pop("tools", None)
        payload.pop("tool_choice", None)
        yield from _run_stream(payload)


class _ToolsUnsupportedError(Exception):
    pass
