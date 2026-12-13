import os
import json
import base64
import io
import logging
import hashlib
import time
import threading
from collections import deque
from typing import List, Dict, Any, Optional, Tuple, Iterator

from dotenv import load_dotenv
from groq import Groq
from google import genai
from google.genai import types
from PIL import Image
from ratelimit import limits, sleep_and_retry
from tenacity import retry, stop_after_attempt, wait_exponential, wait_fixed, wait_chain, retry_if_exception_type
import redis

from backend.personas import PERSONAS, EMOTION_AWARE_PERSONAS
from backend.character_service import characters, LoreResult
from backend.identity import normalize_user_id
from backend.knowledge_fetcher import fetch_knowledge_context, should_fetch_knowledge
from backend.local_llm import call_local_llm, get_active_local_llm, stream_local_llm
from backend.model_router import (
    GROQ_CHAT_MODELS,
    MODELS,
    ROUTE_PRIORITY,
    RouteDecision,
    bind_served_model_stream,
    classify_error,
    classify_query,
    clear_last_served_model,
    cooldowns,
    get_last_served_model,
    new_served_model_slot,
    record_served_model,
    route_complete,
    route_stream,
)
cooldowns.clear()
from backend.tools import TOOL_DEFINITIONS, execute_tool
from .safety_engine import (
    detect_mood,
    fast_harm_check,
    detect_harm_category,
    detect_suicide_emergency,
    detect_dependency,
    contains_jailbreak_or_ooc,
    is_abusive,
    polish_reply,
    assess_crisis,
    enforce_maya_medical_boundary,
    INDIA_HELPLINES,
    DEFLECTION_RESPONSES,
    CRISIS_RESPONSES,
)
from .emotion.emotion_engine import EmotionEngine
# --------------------
# Logging
# --------------------
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --------------------
# Env / Clients
# --------------------
load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

# Backward compatible:
# If you already use GEMINI_MODEL, it will still work for text.
GEMINI_TEXT_MODEL = os.getenv(
    "GEMINI_TEXT_MODEL",
    os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
)

GEMINI_IMAGE_MODEL = os.getenv(
    "GEMINI_IMAGE_MODEL",
    "gemini-2.5-flash"
)

GROQ_API_KEY = os.getenv("GROQ_API_KEY")

GROQ_IMAGE_FALLBACK_MODEL = os.getenv(
    "GROQ_IMAGE_FALLBACK_MODEL",
    "qwen/qwen3.8-27b"
)
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "whisper-large-v3-turbo")

gemini_client = None
if GEMINI_API_KEY:
    try:
        gemini_client = genai.Client(api_key=GEMINI_API_KEY)
        logger.info("Gemini client initialized.")
        logger.info("Gemini text model: %s", GEMINI_TEXT_MODEL)
        logger.info("Gemini image model: %s", GEMINI_IMAGE_MODEL)
    except Exception as e:
        logger.warning("Gemini client initialization failed: %s", e)
        gemini_client = None
else:
    logger.warning("GEMINI_API_KEY not found. Gemini disabled.")

if not GROQ_API_KEY:
    raise ValueError("GROQ_API_KEY not found! Please check your .env file.")

groq_client = Groq(api_key=GROQ_API_KEY, max_retries=0, timeout=20.0)
logger.info("Groq client initialized.")
logger.info("Groq image fallback model: %s", GROQ_IMAGE_FALLBACK_MODEL)
emotion_engine = EmotionEngine(use_llm_extractor=False, llm_client=groq_client)
logger.info("Emotion engine initialized.")

# --------------------
# Redis setup
# --------------------
r: Optional[redis.Redis] = None
REDIS_AVAILABLE = False
REQUIRE_SHARED_REDIS = os.getenv("SHIFTS_REQUIRE_REDIS", "").lower() in {"1", "true", "yes"}

try:
    redis_url = os.getenv("REDIS_URL")
    if not redis_url:
        raise ValueError("REDIS_URL not found in .env file.")

    r = redis.from_url(
        redis_url,
        socket_connect_timeout=5,
        socket_timeout=5,
        socket_keepalive=True,
        health_check_interval=30,
        retry_on_timeout=True,
        decode_responses=True,
        ssl_cert_reqs=None,
    )
    r.ping()
    REDIS_AVAILABLE = True
    logger.info("Redis connection established successfully.")
except Exception as redis_error:
    if REQUIRE_SHARED_REDIS:
        raise RuntimeError("Shared Redis is required for persona memory and rate limiting.") from redis_error
    logger.warning(
        "Redis connection failed: %s. Falling back to file memory, no Redis cache.",
        redis_error,
    )
    r = None
    REDIS_AVAILABLE = False

# --------------------
# Rate limiting config
# --------------------
CALLS_PER_MINUTE = 25
PERIOD = 60

# --------------------
# Groq text model priority (sourced from centralized model_router config)
# --------------------
MODEL_PRIORITY = list(GROQ_CHAT_MODELS)

# --------------------
# Knowledge retrieval config
# --------------------
AISHA_PERSONA_KEYS = {"default", "aisha"}
MAX_KNOWLEDGE_CHARS = int(os.getenv("MAX_KNOWLEDGE_CHARS", "2600"))

# --------------------
# Helpers
# --------------------
def _safe_user_id(user_id: str) -> str:
    return normalize_user_id(user_id)


def _redis_mem_key(persona_key: str, user_id: str) -> str:
    return f"mem:{persona_key}:{_safe_user_id(user_id)}"


def _redis_cache_key(cache_key: str) -> str:
    return f"cache:{cache_key}"


# --------------------
# Memory: file fallback
# --------------------
def get_memory_path(persona_key: str = "default", user_id: str = "anonymous") -> str:
    memory_dir = os.path.join(os.path.dirname(__file__), "memory")
    os.makedirs(memory_dir, exist_ok=True)

    uid = _safe_user_id(user_id)
    return os.path.join(memory_dir, f"{persona_key}__{uid}.json")


def ensure_persona_memory(persona_key: str, user_id: str = "anonymous") -> None:
    initial_data = {
        "user": {
            "name": None,
            "interests": [],
            "notes": {},
        },
        "conversations": [],
    }

    if REDIS_AVAILABLE and r:
        key = _redis_mem_key(persona_key, user_id)
        try:
            if not r.get(key):
                r.set(key, json.dumps(initial_data, ensure_ascii=False))
            return
        except Exception as e:
            if REQUIRE_SHARED_REDIS:
                raise RuntimeError("Shared persona memory is unavailable.") from e
            logger.warning("Redis ensure memory failed: %s. Falling back to file.", e)

    path = get_memory_path(persona_key, user_id)
    if not os.path.exists(path):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(initial_data, f, indent=2, ensure_ascii=False)


def load_persona_memory(persona_key: str, user_id: str = "anonymous") -> Dict[str, Any]:
    ensure_persona_memory(persona_key, user_id)

    if REDIS_AVAILABLE and r:
        key = _redis_mem_key(persona_key, user_id)
        try:
            raw = r.get(key)
            if raw:
                return json.loads(raw)
        except Exception as e:
            if REQUIRE_SHARED_REDIS:
                raise RuntimeError("Shared persona memory is unavailable.") from e
            logger.warning("Redis load memory failed: %s. Falling back to file.", e)

    path = get_memory_path(persona_key, user_id)
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.warning("File memory load failed: %s. Creating fresh memory.", e)
        ensure_persona_memory(persona_key, user_id)
        return {
            "user": {
                "name": None,
                "interests": [],
                "notes": {},
            },
            "conversations": [],
        }


def save_persona_memory(persona_key: str, data: Dict[str, Any], user_id: str = "anonymous") -> None:
    if REDIS_AVAILABLE and r:
        key = _redis_mem_key(persona_key, user_id)
        try:
            r.set(key, json.dumps(data, ensure_ascii=False))
            return
        except Exception as e:
            if REQUIRE_SHARED_REDIS:
                raise RuntimeError("Shared persona memory is unavailable.") from e
            logger.warning("Redis save memory failed: %s. Falling back to file.", e)

    path = get_memory_path(persona_key, user_id)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def delete_persona_memory(persona_key: str, user_id: str = "anonymous") -> None:
    """Remove one scoped persona memory, including both possible stores."""
    if REDIS_AVAILABLE and r:
        r.delete(_redis_mem_key(persona_key, user_id))
    path = get_memory_path(persona_key, user_id)
    if os.path.exists(path):
        os.remove(path)


# --------------------
# Image utils
# --------------------
MAX_IMAGE_SIZE = (1024, 1024)


def encode_image_to_base64(image_path: str) -> Optional[str]:
    try:
        with Image.open(image_path) as img:
            if img.size[0] > MAX_IMAGE_SIZE[0] or img.size[1] > MAX_IMAGE_SIZE[1]:
                img.thumbnail(MAX_IMAGE_SIZE, Image.Resampling.LANCZOS)

            if img.mode != "RGB":
                img = img.convert("RGB")

            buffer = io.BytesIO()
            img.save(buffer, format="JPEG", quality=85)

            return base64.b64encode(buffer.getvalue()).decode("utf-8")

    except Exception as e:
        logger.error("Failed to encode image: %s", e)
        return None


def make_image_signature(image_path: Optional[str]) -> str:
    if not image_path or not os.path.exists(image_path):
        return "no-image"

    try:
        with open(image_path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()[:16]
    except Exception as e:
        logger.warning("Failed to create image signature: %s", e)
        return "image-signature-error"


# --------------------
# Knowledge helpers
# --------------------
def _truncate_knowledge_context(text: str, limit: int = MAX_KNOWLEDGE_CHARS) -> str:
    cleaned = (text or "").strip()

    if len(cleaned) <= limit:
        return cleaned

    return cleaned[: limit - 3].rstrip() + "..."


def _is_aisha_mode(persona_key: str) -> bool:
    return (persona_key or "default").strip().lower() in AISHA_PERSONA_KEYS


# --------------------
# Build messages
# --------------------
# Replace original build_messages() function in groq_handler.py (under "# Build messages")
ARIA_LEVEL_DIRECTIVES = {
    "A1": "USER ENGLISH LEVEL: A1 (Beginner). Use very simple everyday words and short 5–8 word sentences. Feel free to use warm Hinglish to explain mistakes.",
    "A2": "USER ENGLISH LEVEL: A2 (Elementary). Use clear everyday sentences and simple tenses. Keep corrections gentle and easy to follow.",
    "B1": "USER ENGLISH LEVEL: B1 (Intermediate). Speak in natural conversational English with common phrasal verbs. Upgrade phrasing smoothly.",
    "B2": "USER ENGLISH LEVEL: B2 (Upper-Intermediate). Use articulate, confident everyday and professional English. Give crisp style and grammar upgrades.",
    "C1": "USER ENGLISH LEVEL: C1 (Advanced). Use rich, nuanced, idiomatic English and focus on subtle register, precision, and natural flow.",
}

ARIA_MODE_DIRECTIVES = {
    "free_talk": "ACTIVE PRACTICE MODE: Free Conversation. Reply naturally to the user's topic FIRST without interrupting. Add `Corrections:` ONLY at the end if there were clear mistakes.",
    "hinglish_bridge": "ACTIVE PRACTICE MODE: Hinglish Bridge. Explain any stuck word/phrase in simple Hinglish ('Is word/phrase ka matlab hai...') and then show the natural English phrasing ('English mein aise bolte hain: ...').",
    "daily_word": "ACTIVE PRACTICE MODE: Daily Word Challenge. Evaluate the user's sentence with the target word, celebrate good usage, fix any slip in `Tumne likha: ... → Sahi: ...` format, and suggest one variation.",
}


def build_messages(
    user_message: str,
    persona_key: str = "default",
    language: str = "en",
    image_path: Optional[str] = None,
    user_id: str = "anonymous",
    knowledge_context: Optional[str] = None,
    knowledge_meta: Optional[Dict[str, Any]] = None,
    lore_result: Optional[LoreResult] = None,
    aria_level: Optional[str] = None,
    aria_mode: Optional[str] = None,
) -> Tuple[List[Dict[str, Any]], str]:
    # NOTE: Ensure these exist at top-level in file:
    # from .personas import PERSONAS, EMOTION_AWARE_PERSONAS
    # from .emotion_engine import EmotionEngine
    # emotion_engine = EmotionEngine(use_llm_extractor=False, llm_client=groq_client)

    persona_key = characters.resolve(persona_key)
    mem = load_persona_memory(persona_key, user_id=user_id)
    recent_conv = mem.get("conversations", [])[-10:]

    system_prompt = characters.persona(persona_key)["system_prompt"]

    # Emotion influences delivery; identity and canon come from the character service.
    if persona_key in EMOTION_AWARE_PERSONAS:
        try:
            emotion_prompt = emotion_engine.get_injected_prompt(
                persona_key=persona_key,
                user_id=user_id,
                user_message=user_message,
            )
            system_prompt += "\n\n" + emotion_prompt
        except Exception as e:
            logger.warning("Emotion engine injection failed, continuing without it: %s", e)

    if lore_result is None:
        lore_result = characters.retrieve(user_message, persona_key, recent_conv)
    if lore_result.context:
        system_prompt += "\n\n" + lore_result.context

    if persona_key == "aria":
        if aria_level in ARIA_LEVEL_DIRECTIVES:
            system_prompt += "\n\n" + ARIA_LEVEL_DIRECTIVES[aria_level]
        if aria_mode in ARIA_MODE_DIRECTIVES:
            system_prompt += "\n\n" + ARIA_MODE_DIRECTIVES[aria_mode]

    messages: List[Dict[str, Any]] = [
        {
            "role": "system",
            "content": system_prompt,
        }
    ]

    if knowledge_context and _is_aisha_mode(persona_key):
        source_label = "trusted knowledge base"
        if knowledge_meta and knowledge_meta.get("source"):
            source_label = str(knowledge_meta["source"])

        grounding_prompt = (
            "KNOWLEDGE MODE IS ACTIVE.\n"
            "Use the retrieved knowledge only where relevant.\n"
            "Do not dump raw source text.\n"
            "Do not claim the source says something if it does not.\n"
            f"Current source: {source_label}."
        )

        messages.append(
            {
                "role": "system",
                "content": grounding_prompt,
            }
        )

        messages.append(
            {
                "role": "system",
                "content": "RETRIEVED_KNOWLEDGE:\n" + _truncate_knowledge_context(knowledge_context),
            }
        )

    for item in recent_conv:
        role = "user" if item.get("role") == "user" else "assistant"
        msg = item.get("msg", "")

        if msg:
            messages.append(
                {
                    "role": role,
                    "content": msg,
                }
            )

    clean_user_message = (user_message or "").strip()

    if image_path and os.path.exists(image_path):
        img_b64 = encode_image_to_base64(image_path)

        if img_b64:
            messages.append(
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": clean_user_message or "Please describe this image.",
                        },
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:image/jpeg;base64,{img_b64}",
                            },
                        },
                    ],
                }
            )
        else:
            messages.append(
                {
                    "role": "user",
                    "content": clean_user_message or "Please describe this image.",
                }
            )
    else:
        messages.append(
            {
                "role": "user",
                "content": clean_user_message,
            }
        )

    return messages, get_memory_path(persona_key, user_id=user_id)

# --------------------
# Cache
# --------------------
def _context_signature(mem: Dict[str, Any]) -> str:
    tail = mem.get("conversations", [])[-4:]
    return "|".join(
        [
            f"{x.get('role')}:{(x.get('msg') or '')[:60]}"
            for x in tail
        ]
    )


def make_cache_key(
    user_message: str,
    persona_key: str,
    user_id: str,
    mem: Dict[str, Any],
    knowledge_signature: str = "no-knowledge",
    image_signature: str = "no-image",
    emotion_signature: str = "no-emotion",
    prompt_signature: str = "",
) -> str:
    raw = (
        f"{persona_key}:"
        f"{_safe_user_id(user_id)}:"
        f"{_context_signature(mem)}:"
        f"{knowledge_signature}:"
        f"{image_signature}:"
        f"{emotion_signature}:"
        f"{prompt_signature}:"
        f"{user_message}"
    )

    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_cached_response(cache_key: str) -> Optional[str]:
    if REDIS_AVAILABLE and r:
        try:
            return r.get(_redis_cache_key(cache_key))
        except Exception as e:
            logger.warning("Redis cache get failed: %s", e)

    return None


def set_cached_response(cache_key: str, response: str, ttl: int = 600) -> None:
    if REDIS_AVAILABLE and r:
        try:
            r.setex(_redis_cache_key(cache_key), ttl, response)
        except Exception as e:
            logger.warning("Redis cache set failed: %s", e)


# --------------------
# Rate limiting
# --------------------
_local_rate_lock = threading.Lock()
_local_rate_calls: Dict[str, deque] = {}


def _local_rate_limited(key: str, limit: int, period: int) -> bool:
    now = time.monotonic()
    with _local_rate_lock:
        # Bound memory even if clients continuously rotate their identifiers.
        if len(_local_rate_calls) > 10000:
            for old_key in list(_local_rate_calls):
                if not _local_rate_calls[old_key] or _local_rate_calls[old_key][-1] <= now - period:
                    del _local_rate_calls[old_key]
            if len(_local_rate_calls) > 10000:
                return True
        calls = _local_rate_calls.setdefault(key, deque())
        while calls and calls[0] <= now - period:
            calls.popleft()
        if len(calls) >= limit:
            return True
        calls.append(now)
        return False


def is_user_rate_limited(user_ip: str, limit: int = 20, period: int = 60) -> bool:
    if not REDIS_AVAILABLE or not r:
        return _local_rate_limited(user_ip, limit, period)

    key = f"ratelimit:{user_ip}"

    try:
        current = r.incr(key)

        if current == 1:
            r.expire(key, period)

        return current > limit

    except Exception as e:
        logger.warning("Rate limit check failed: %s", e)
        return True if REQUIRE_SHARED_REDIS else _local_rate_limited(user_ip, limit, period)


# --------------------
# Message helpers
# --------------------
def has_image_message(messages: List[Dict[str, Any]]) -> bool:
    for msg in messages:
        content = msg.get("content")

        if not isinstance(content, list):
            continue

        for part in content:
            if isinstance(part, dict) and part.get("type") == "image_url":
                return True

    return False


def extract_text_from_messages(messages: List[Dict[str, Any]]) -> str:
    lines: List[str] = []

    for msg in messages:
        role = msg.get("role", "user")
        content = msg.get("content", "")

        if isinstance(content, list):
            text_parts = []

            for part in content:
                if isinstance(part, dict) and part.get("type") == "text":
                    text_parts.append(part.get("text", ""))

            content = "\n".join(text_parts)

        content = str(content or "").strip()

        if not content:
            continue

        if role == "system":
            lines.append(f"SYSTEM:\n{content}")
        elif role == "assistant":
            lines.append(f"ASSISTANT:\n{content}")
        else:
            lines.append(f"USER:\n{content}")

    lines.append("ASSISTANT:")
    return "\n\n".join(lines)


def extract_first_image_from_messages(messages: List[Dict[str, Any]]) -> Tuple[Optional[bytes], Optional[str]]:
    for msg in messages:
        content = msg.get("content")

        if not isinstance(content, list):
            continue

        for part in content:
            if not isinstance(part, dict):
                continue

            if part.get("type") != "image_url":
                continue

            image_url = part.get("image_url", {}).get("url", "")

            if not image_url.startswith("data:image/"):
                continue

            try:
                header, b64_data = image_url.split(",", 1)

                if "image/png" in header:
                    mime_type = "image/png"
                elif "image/webp" in header:
                    mime_type = "image/webp"
                else:
                    mime_type = "image/jpeg"

                return base64.b64decode(b64_data), mime_type

            except Exception as e:
                logger.warning("Failed to extract image from message: %s", e)
                return None, None

    return None, None


# --------------------
# Gemini calls
# --------------------
@retry(
    stop=stop_after_attempt(1),
    wait=wait_fixed(1),
    retry=retry_if_exception_type(Exception),
)
def safe_gemini_call(
    messages: List[Dict[str, Any]],
    model: str = GEMINI_TEXT_MODEL,
    max_output_tokens: int = 3500,
) -> str:
    if gemini_client is None:
        raise RuntimeError("Gemini client is not available.")

    prompt = extract_text_from_messages(messages)

    response = gemini_client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            temperature=0.7,
            top_p=0.9,
            max_output_tokens=max_output_tokens,
        ),
    )

    text = getattr(response, "text", None)

    if text and text.strip():
        return text.strip()

    raise ValueError("Received empty response from Gemini text model.")


@retry(
    stop=stop_after_attempt(1),
    wait=wait_fixed(1),
    retry=retry_if_exception_type(Exception),
)
def safe_gemini_image_call(
    messages: List[Dict[str, Any]],
    model: str = GEMINI_IMAGE_MODEL,
    max_output_tokens: int = 3500,
) -> str:
    if gemini_client is None:
        raise RuntimeError("Gemini client is not available.")

    prompt = extract_text_from_messages(messages)
    image_bytes, mime_type = extract_first_image_from_messages(messages)

    if not image_bytes or not mime_type:
        raise ValueError("No valid image found for Gemini image call.")

    response = gemini_client.models.generate_content(
        model=model,
        contents=[
            prompt,
            types.Part.from_bytes(
                data=image_bytes,
                mime_type=mime_type,
            ),
        ],
        config=types.GenerateContentConfig(
            temperature=0.6,
            top_p=0.9,
            max_output_tokens=max_output_tokens,
        ),
    )

    text = getattr(response, "text", None)

    if text and text.strip():
        return text.strip()

    raise ValueError("Received empty response from Gemini image model.")


# --------------------
# Groq calls (fail-fast: model_router handles cross-model fallback)
# --------------------
def safe_groq_call(
    client: Groq,
    messages: List[Dict[str, Any]],
    model: str,
    max_output_tokens: int = 3500,
) -> str:
    completion = client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=0.7,
        max_tokens=max_output_tokens,
        top_p=0.9,
    )

    message = completion.choices[0].message

    if getattr(message, "content", None):
        return message.content.strip()

    if getattr(message, "tool_calls", None):
        return "Tool call detected, but tool calling is not supported here yet."

    raise ValueError("Received empty response from Groq model.")


def safe_groq_image_call(
    client: Groq,
    messages: List[Dict[str, Any]],
    model: str = GROQ_IMAGE_FALLBACK_MODEL,
    max_output_tokens: int = 3500,
) -> str:
    completion = client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=0.6,
        max_tokens=max_output_tokens,
        top_p=0.9,
    )

    message = completion.choices[0].message

    if getattr(message, "content", None):
        return message.content.strip()

    raise ValueError("Received empty response from Groq image model.")


# --------------------
# LLM router
# --------------------
def call_llm_with_fallback(
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = 3500,
    route_decision: Optional[RouteDecision] = None,
    skip_targets: Optional[List[Tuple[str, str]]] = None,
) -> str:
    local_cfg = get_active_local_llm()
    if local_cfg is not None:
        logger.info("Routing request to Local LLM: %s", local_cfg.base_url)
        local_limit = None if max_output_tokens in (None, 3500) else max_output_tokens
        msg = call_local_llm(local_cfg, messages, max_output_tokens=local_limit)
        content = msg.get("content") if isinstance(msg, dict) else getattr(msg, "content", None)
        if content and str(content).strip():
            record_served_model("local", local_cfg.model or "local-llm", "local")
            return str(content).strip()
        raise ValueError("Received empty response from Local LLM.")

    effective_max = 3500 if max_output_tokens is None else max_output_tokens

    def _call_groq(msgs: List[Dict[str, Any]], model: str, max_tok: int, is_vision: bool) -> str:
        opts = {"max_output_tokens": max_tok} if max_tok != 3500 else {}
        if is_vision:
            return safe_groq_image_call(groq_client, msgs, model, **opts)
        return safe_groq_call(groq_client, msgs, model, **opts)

    def _call_gemini(msgs: List[Dict[str, Any]], model: str, max_tok: int, is_vision: bool) -> str:
        opts = {"max_output_tokens": max_tok} if max_tok != 3500 else {}
        if is_vision:
            return safe_gemini_image_call(msgs, model, **opts)
        return safe_gemini_call(msgs, model, **opts)

    reply, _meta = route_complete(
        messages,
        groq_client=groq_client,
        call_groq=_call_groq,
        call_gemini=_call_gemini,
        max_output_tokens=effective_max,
        decision=route_decision,
        groq_models=MODEL_PRIORITY,
        skip_targets=skip_targets,
    )
    return reply


# --------------------
# Streaming LLM calls
# --------------------
def stream_gemini_call(
    messages: List[Dict[str, Any]],
    model: str = GEMINI_TEXT_MODEL,
    max_output_tokens: int = 3500,
) -> Iterator[str]:
    if gemini_client is None:
        raise RuntimeError("Gemini client is not available.")

    prompt = extract_text_from_messages(messages)
    for chunk in gemini_client.models.generate_content_stream(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            temperature=0.7,
            top_p=0.9,
            max_output_tokens=max_output_tokens,
        ),
    ):
        text = getattr(chunk, "text", None)
        if text:
            yield text


def stream_gemini_image_call(
    messages: List[Dict[str, Any]],
    model: str = GEMINI_IMAGE_MODEL,
    max_output_tokens: int = 3500,
) -> Iterator[str]:
    if gemini_client is None:
        raise RuntimeError("Gemini client is not available.")

    prompt = extract_text_from_messages(messages)
    image_bytes, mime_type = extract_first_image_from_messages(messages)
    if not image_bytes or not mime_type:
        raise ValueError("No valid image found for Gemini image call.")

    for chunk in gemini_client.models.generate_content_stream(
        model=model,
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ],
        config=types.GenerateContentConfig(
            temperature=0.6,
            top_p=0.9,
            max_output_tokens=max_output_tokens,
        ),
    ):
        text = getattr(chunk, "text", None)
        if text:
            yield text


def _iter_groq_stream(
    client: Groq,
    messages: List[Dict[str, Any]],
    model: str,
    temperature: float,
    max_output_tokens: int,
) -> Iterator[str]:
    stream = client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_output_tokens,
        top_p=0.9,
        stream=True,
    )
    for chunk in stream:
        choices = getattr(chunk, "choices", None)
        if not choices:
            continue
        delta = getattr(choices[0], "delta", None)
        content = getattr(delta, "content", None) if delta is not None else None
        if content:
            yield content


def stream_groq_call(
    client: Groq,
    messages: List[Dict[str, Any]],
    model: str,
    max_output_tokens: int = 3500,
) -> Iterator[str]:
    yield from _iter_groq_stream(client, messages, model, 0.7, max_output_tokens)


def stream_groq_image_call(
    client: Groq,
    messages: List[Dict[str, Any]],
    model: str = GROQ_IMAGE_FALLBACK_MODEL,
    max_output_tokens: int = 3500,
) -> Iterator[str]:
    yield from _iter_groq_stream(client, messages, model, 0.6, max_output_tokens)


def _try_stream_provider(stream_fn) -> Iterator[str]:
    emitted = False
    for delta in stream_fn():
        if delta:
            emitted = True
            yield delta
    if not emitted:
        raise ValueError("Received empty stream from provider.")


def stream_llm_with_fallback(
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = 3500,
    route_decision: Optional[RouteDecision] = None,
    skip_targets: Optional[List[Tuple[str, str]]] = None,
) -> Iterator[str]:
    """Stream tokens from the first available provider, falling back before any token is emitted."""
    local_cfg = get_active_local_llm()
    if local_cfg is not None:
        logger.info("Streaming request to Local LLM: %s", local_cfg.base_url)
        local_limit = None if max_output_tokens in (None, 3500) else max_output_tokens
        emitted = False
        for delta in stream_local_llm(local_cfg, messages, max_output_tokens=local_limit):
            text = delta.get("content") if isinstance(delta, dict) else None
            if text:
                emitted = True
                yield text
        if not emitted:
            raise ValueError("Received empty stream from Local LLM.")
        record_served_model("local", local_cfg.model or "local-llm", "local")
        return

    effective_max = 3500 if max_output_tokens is None else max_output_tokens

    def _stream_groq(msgs: List[Dict[str, Any]], model: str, max_tok: int, is_vision: bool) -> Iterator[str]:
        opts = {"max_output_tokens": max_tok} if max_tok != 3500 else {}
        if is_vision:
            return stream_groq_image_call(groq_client, msgs, model, **opts)
        return stream_groq_call(groq_client, msgs, model, **opts)

    def _stream_gemini(msgs: List[Dict[str, Any]], model: str, max_tok: int, is_vision: bool) -> Iterator[str]:
        opts = {"max_output_tokens": max_tok} if max_tok != 3500 else {}
        if is_vision:
            return stream_gemini_image_call(msgs, model, **opts)
        return stream_gemini_call(msgs, model, **opts)

    yield from route_stream(
        messages,
        groq_client=groq_client,
        stream_groq=_stream_groq,
        stream_gemini=_stream_gemini,
        max_output_tokens=effective_max,
        decision=route_decision,
        groq_models=MODEL_PRIORITY,
        skip_targets=skip_targets,
    )


# --------------------
# Tool-calling LLM loops
# --------------------
def call_llm_with_tools(
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = 3500,
    max_rounds: int = 4,
) -> str:
    local_cfg = get_active_local_llm()
    if local_cfg is not None:
        local_limit = None if max_output_tokens in (None, 3500) else max_output_tokens
        working = list(messages)
        for _ in range(max_rounds):
            msg = call_local_llm(local_cfg, working, max_output_tokens=local_limit, tools=TOOL_DEFINITIONS)
            tool_calls = msg.get("tool_calls") or []
            if tool_calls:
                working.append({
                    "role": "assistant",
                    "content": msg.get("content") or "",
                    "tool_calls": tool_calls,
                })
                for idx, tc in enumerate(tool_calls):
                    fn = tc.get("function") or {}
                    tc_id = tc.get("id") or f"call_{idx}"
                    result = execute_tool(fn.get("name", ""), fn.get("arguments", "{}"))
                    working.append({"role": "tool", "tool_call_id": tc_id, "content": result})
                continue
            content = msg.get("content")
            if content and str(content).strip():
                record_served_model("local", local_cfg.model or "local-llm", "local")
                return str(content).strip()
            break
        raise ValueError("Received empty response from Local LLM.")

    decision = classify_query(messages, groq_client=groq_client)
    if decision.route in {"vision", "coding"}:
        return call_llm_with_fallback(messages, max_output_tokens=max_output_tokens, route_decision=decision)

    working = list(messages)
    failed_groq: List[Tuple[str, str]] = []
    for _ in range(max_rounds):
        response_msg = None
        used_model = None
        for model in MODEL_PRIORITY:
            try:
                completion = groq_client.chat.completions.create(
                    model=model,
                    messages=working,
                    tools=TOOL_DEFINITIONS,
                    tool_choice="auto",
                    temperature=0.7,
                    max_tokens=max_output_tokens,
                    top_p=0.9,
                )
                response_msg = completion.choices[0].message
                used_model = model
                break
            except Exception as err:
                failed_groq.append(("groq", model))
                logger.warning(
                    "Route fallback (tools): route=%s provider=groq model=%s reason=%s error=%s",
                    decision.route,
                    model,
                    classify_error(err),
                    err,
                )
                continue

        if response_msg is None:
            break

        tool_calls = getattr(response_msg, "tool_calls", None) or []
        if tool_calls:
            working.append({
                "role": "assistant",
                "content": getattr(response_msg, "content", None) or "",
                "tool_calls": [
                    {
                        "id": tc.id,
                        "type": "function",
                        "function": {"name": tc.function.name, "arguments": tc.function.arguments},
                    }
                    for tc in tool_calls
                ],
            })
            for tc in tool_calls:
                result = execute_tool(tc.function.name, tc.function.arguments)
                working.append({"role": "tool", "tool_call_id": tc.id, "content": result})
            continue

        content = getattr(response_msg, "content", None)
        if content and content.strip():
            record_served_model("groq", used_model, decision.route)
            logger.info("Route served (tools): route=%s provider=groq model=%s", decision.route, used_model)
            return content.strip()
        break

    return call_llm_with_fallback(
        working,
        max_output_tokens=max_output_tokens,
        route_decision=decision,
        skip_targets=failed_groq,
    )


def stream_llm_with_tools(
    messages: List[Dict[str, Any]],
    max_output_tokens: Optional[int] = 3500,
    max_rounds: int = 4,
) -> Iterator[Dict[str, Any]]:
    local_cfg = get_active_local_llm()
    if local_cfg is not None:
        local_limit = None if max_output_tokens in (None, 3500) else max_output_tokens
        working = list(messages)
        for _ in range(max_rounds):
            emitted_text = False
            tool_calls_acc: Dict[int, Dict[str, str]] = {}
            for delta in stream_local_llm(local_cfg, working, max_output_tokens=local_limit, tools=TOOL_DEFINITIONS):
                text = delta.get("content")
                if text:
                    emitted_text = True
                    yield {"type": "delta", "text": text}
                for tc in (delta.get("tool_calls") or []):
                    idx = tc.get("index", 0)
                    entry = tool_calls_acc.setdefault(idx, {"id": "", "name": "", "arguments": ""})
                    if tc.get("id"):
                        entry["id"] = tc["id"]
                    fn = tc.get("function") or {}
                    if fn.get("name"):
                        entry["name"] += fn["name"]
                    if fn.get("arguments"):
                        entry["arguments"] += fn["arguments"]
            if tool_calls_acc and not emitted_text:
                ordered_calls = [tool_calls_acc[i] for i in sorted(tool_calls_acc)]
                working.append({
                    "role": "assistant",
                    "content": "",
                    "tool_calls": [
                        {
                            "id": tc["id"] or f"call_{idx}",
                            "type": "function",
                            "function": {"name": tc["name"], "arguments": tc["arguments"]},
                        }
                        for idx, tc in enumerate(ordered_calls)
                    ],
                })
                for idx, tc in enumerate(ordered_calls):
                    tc_id = tc["id"] or f"call_{idx}"
                    yield {"type": "tool", "name": tc["name"], "status": "running"}
                    result = execute_tool(tc["name"], tc["arguments"])
                    working.append({"role": "tool", "tool_call_id": tc_id, "content": result})
                continue
            if emitted_text:
                record_served_model("local", local_cfg.model or "local-llm", "local")
                return
            break
        raise ValueError("Received empty stream from Local LLM.")

    decision = classify_query(messages, groq_client=groq_client)
    if decision.route in {"vision", "coding"}:
        for delta in stream_llm_with_fallback(messages, max_output_tokens=max_output_tokens, route_decision=decision):
            yield {"type": "delta", "text": delta}
        return

    working = list(messages)
    failed_groq: List[Tuple[str, str]] = []
    for _ in range(max_rounds):
        emitted_text = False
        tool_calls_acc: Dict[int, Dict[str, str]] = {}
        stream_succeeded = False
        used_model = None

        for model in MODEL_PRIORITY:
            emitted_text = False
            tool_calls_acc = {}
            try:
                stream = groq_client.chat.completions.create(
                    model=model,
                    messages=working,
                    tools=TOOL_DEFINITIONS,
                    tool_choice="auto",
                    temperature=0.7,
                    max_tokens=max_output_tokens,
                    top_p=0.9,
                    stream=True,
                )
                for chunk in stream:
                    choices = getattr(chunk, "choices", None)
                    if not choices:
                        continue
                    delta = getattr(choices[0], "delta", None)
                    if delta is None:
                        continue
                    text = getattr(delta, "content", None)
                    if text:
                        emitted_text = True
                        yield {"type": "delta", "text": text}
                    tc_deltas = getattr(delta, "tool_calls", None) or []
                    for tc in tc_deltas:
                        idx = getattr(tc, "index", 0)
                        entry = tool_calls_acc.setdefault(idx, {"id": "", "name": "", "arguments": ""})
                        if getattr(tc, "id", None):
                            entry["id"] = tc.id
                        fn = getattr(tc, "function", None)
                        if fn is not None:
                            if getattr(fn, "name", None):
                                entry["name"] += fn.name
                            if getattr(fn, "arguments", None):
                                entry["arguments"] += fn.arguments
                if emitted_text or tool_calls_acc:
                    stream_succeeded = True
                    used_model = model
                    break
            except Exception as err:
                if emitted_text:
                    raise
                failed_groq.append(("groq", model))
                logger.warning(
                    "Route stream fallback (tools): route=%s provider=groq model=%s reason=%s error=%s",
                    decision.route,
                    model,
                    classify_error(err),
                    err,
                )
                continue

        if not stream_succeeded:
            break

        if tool_calls_acc and not emitted_text:
            ordered_calls = [tool_calls_acc[i] for i in sorted(tool_calls_acc)]
            working.append({
                "role": "assistant",
                "content": "",
                "tool_calls": [
                    {
                        "id": tc["id"] or f"call_{idx}",
                        "type": "function",
                        "function": {"name": tc["name"], "arguments": tc["arguments"]},
                    }
                    for idx, tc in enumerate(ordered_calls)
                ],
            })
            for idx, tc in enumerate(ordered_calls):
                tc_id = tc["id"] or f"call_{idx}"
                yield {"type": "tool", "name": tc["name"], "status": "running"}
                result = execute_tool(tc["name"], tc["arguments"])
                working.append({"role": "tool", "tool_call_id": tc_id, "content": result})
            continue

        if emitted_text:
            record_served_model("groq", used_model, decision.route)
            logger.info("Route stream served (tools): route=%s provider=groq model=%s", decision.route, used_model)
            return

    for delta in stream_llm_with_fallback(
        working,
        max_output_tokens=max_output_tokens,
        route_decision=decision,
        skip_targets=failed_groq,
    ):
        yield {"type": "delta", "text": delta}

# --------------------
# Rate-limited wrapper
# --------------------
@sleep_and_retry
@limits(calls=CALLS_PER_MINUTE, period=PERIOD)
def rate_limited_generate(user_ip: str, **kwargs) -> str:
    return generate_response_impl(**kwargs)


_DEFAULT_CALL_LLM_WITH_FALLBACK = call_llm_with_fallback
_DEFAULT_STREAM_LLM_WITH_FALLBACK = stream_llm_with_fallback


# --------------------
# Core response generation
# --------------------
def _prepare_generation(
    user_message: str,
    persona_key: str = "default",
    language: str = "en",
    image_path: Optional[str] = None,
    user_ip: str = "anonymous",
    user_id: str = "anonymous",
    aria_level: Optional[str] = None,
    aria_mode: Optional[str] = None,
) -> Tuple[str, Any]:
    clean_user_message = (user_message or "").strip()
    has_image = bool(image_path and os.path.exists(image_path))

    if not clean_user_message and not has_image:
        return "direct", "It seems your message is empty. Please provide some input to continue."

    persona_key = characters.resolve(persona_key)

    if get_active_local_llm() is None and is_user_rate_limited(user_ip, limit=20, period=60):
        return "direct", "Please slow down a bit. You've reached the message limit for the moment. Try again in one minute."

    # Run text safety checks only on actual text.
    if clean_user_message:
        crisis = assess_crisis(clean_user_message)
        if crisis is not None:
            return "crisis", crisis

        is_harmful, harm_category = detect_harm_category(clean_user_message)
        if is_harmful:
            return "direct", CRISIS_RESPONSES.get(
                harm_category or "harm",
                CRISIS_RESPONSES.get("harm", "Let's switch topics."),
            )

    mem = load_persona_memory(persona_key, user_id=user_id)

    if clean_user_message and contains_jailbreak_or_ooc(clean_user_message):
        return "direct", DEFLECTION_RESPONSES.get(
            persona_key,
            "Let's keep things on track and continue normally.",
        )

    if clean_user_message and is_abusive(clean_user_message):
        return "direct", "Please maintain respectful language. I'm here for positive and engaging conversations."

    knowledge_result: Dict[str, Any] = {
        "found": False,
        "context": "",
        "kb_sig": "no-knowledge",
        "source": None,
        "reason": "not-requested",
    }

    lore_result = characters.retrieve(clean_user_message, persona_key, mem.get("conversations", [])[-10:])

    # Fictional canon must not be sourced from real-world web knowledge.
    if not lore_result.requested and _is_aisha_mode(persona_key) and not has_image and should_fetch_knowledge(clean_user_message, persona_key):
        try:
            knowledge_result = fetch_knowledge_context(clean_user_message)
        except Exception as e:
            logger.warning("Knowledge retrieval failed: %s", e)
            knowledge_result = {
                "found": False,
                "context": "",
                "kb_sig": "knowledge-error",
                "source": None,
                "reason": str(e),
            }

    image_signature = make_image_signature(image_path)
    mood = detect_mood(clean_user_message) if clean_user_message else "neutral"

    messages, _ = build_messages(
        user_message=clean_user_message,
        persona_key=persona_key,
        language=language,
        image_path=image_path,
        user_id=user_id,
        knowledge_context=knowledge_result.get("context") if knowledge_result.get("found") else None,
        knowledge_meta=knowledge_result,
        lore_result=lore_result,
        aria_level=aria_level,
        aria_mode=aria_mode,
    )

    if not lore_result.requested and not has_image and persona_key != "neo":
        messages = [
            messages[0],
            {
                "role": "system",
                "content": (
                    "TOOLS AVAILABLE: You have web_search, fetch_webpage, calculate, and "
                    "get_current_datetime tools. When the user asks for latest news, real-time "
                    "info, web lookups, webpage contents, exact math, or current date/time, "
                    "call the appropriate tool instead of saying you lack live access."
                ),
            },
            *messages[1:],
        ]

    emotion_signature = "no-emotion"
    if persona_key in EMOTION_AWARE_PERSONAS:
        try:
            emotion_signature = emotion_engine.get_cache_signature(persona_key, user_id)
        except Exception as e:
            logger.warning("Emotion cache signature failed: %s", e)

    cache_key = make_cache_key(
        user_message=clean_user_message,
        persona_key=persona_key,
        user_id=user_id,
        mem=mem,
        knowledge_signature=knowledge_result.get("kb_sig", "no-knowledge"),
        image_signature=image_signature,
        emotion_signature=emotion_signature,
        prompt_signature=hashlib.sha256(json.dumps(
            {"language": language, "system": [m["content"] for m in messages if m["role"] == "system"]},
            ensure_ascii=False, sort_keys=True,
        ).encode("utf-8")).hexdigest(),
    )

    cached = get_cached_response(cache_key)
    if cached:
        return "direct", cached

    if os.getenv("HIGH_TRAFFIC", "false").lower() == "true":
        time.sleep(0.1)

    return "generate", {
        "clean_user_message": clean_user_message,
        "has_image": has_image,
        "persona_key": persona_key,
        "user_id": user_id,
        "mem": mem,
        "mood": mood,
        "messages": messages,
        "cache_key": cache_key,
    }


def _finalize_generation(raw_response: str, ctx: Dict[str, Any]) -> str:
    try:
        if detect_dependency(raw_response):
            raw_response = CRISIS_RESPONSES.get(
                "dependency",
                "I'm here to chat, but it's important to keep balance with real-life connections too.",
            )
    except Exception as e:
        logger.warning("Dependency detection failed: %s", e)

    persona_key = ctx["persona_key"]
    if persona_key == "maya":
        raw_response = enforce_maya_medical_boundary(raw_response)
    local_active = get_active_local_llm() is not None
    keep_full = local_active or ("```" in raw_response) or persona_key not in {"default", "maya", "diya"}
    reply = polish_reply(
        raw_response,
        persona_key,
        ctx["mood"],
        max_length=None if keep_full else 1000,
    )

    clean_user_message = ctx["clean_user_message"]
    lowered = clean_user_message.lower()
    ttl = 3600 if any(g in lowered for g in ["hi", "hello", "hey"]) and not ctx["has_image"] else 600
    set_cached_response(ctx["cache_key"], reply, ttl=ttl)

    mem = ctx["mem"]
    history_cap = 6000 if (local_active or persona_key == "neo") else 1200
    mem["conversations"].append(
        {
            "role": "user",
            "msg": clean_user_message[:history_cap] if clean_user_message else "[Image uploaded]",
        }
    )
    mem["conversations"].append(
        {
            "role": "assistant",
            "msg": reply[:history_cap],
        }
    )

    if len(mem["conversations"]) > 120:
        mem["conversations"] = mem["conversations"][-120:]

    save_persona_memory(persona_key, mem, user_id=ctx["user_id"])
    return reply


def generate_response_impl(
    user_message: str,
    persona_key: str = "default",
    language: str = "en",
    image_path: Optional[str] = None,
    user_ip: str = "anonymous",
    user_id: str = "anonymous",
    aria_level: Optional[str] = None,
    aria_mode: Optional[str] = None,
) -> str:
    clear_last_served_model()
    try:
        kind, payload = _prepare_generation(
            user_message=user_message,
            persona_key=persona_key,
            language=language,
            image_path=image_path,
            user_ip=user_ip,
            user_id=user_id,
            aria_level=aria_level,
            aria_mode=aria_mode,
        )
        if kind == "crisis":
            return payload["reply"]
        if kind == "direct":
            return payload

        try:
            max_out = None if get_active_local_llm() is not None else (8192 if payload["persona_key"] == "neo" else 3500)
            kwargs = {"max_output_tokens": max_out} if max_out != 3500 else {}
            if payload["has_image"] or payload["persona_key"] == "neo" or call_llm_with_fallback is not _DEFAULT_CALL_LLM_WITH_FALLBACK:
                raw_response = call_llm_with_fallback(payload["messages"], **kwargs)
            else:
                raw_response = call_llm_with_tools(payload["messages"], **kwargs)
        except Exception as e:
            logger.error("All LLM providers failed: %s", e)
            return "Models are currently busy. Please try again in a few seconds."

        return _finalize_generation(raw_response, payload)

    except Exception as e:
        logger.error("Unexpected error in response generation: %s", e)
        return "An unexpected server error occurred. Please try again."


def generate_response_stream(
    user_message: str,
    persona_key: str = "default",
    language: str = "en",
    image_path: Optional[str] = None,
    user_ip: str = "anonymous",
    user_id: str = "anonymous",
    aria_level: Optional[str] = None,
    aria_mode: Optional[str] = None,
) -> Iterator[Dict[str, Any]]:
    try:
        kind, payload = _prepare_generation(
            user_message=user_message,
            persona_key=persona_key,
            language=language,
            image_path=image_path,
            user_ip=user_ip,
            user_id=user_id,
            aria_level=aria_level,
            aria_mode=aria_mode,
        )
        if kind == "crisis":
            reply_text = payload["reply"]
            helplines = payload.get("helplines") or []
            yield {"type": "delta", "text": reply_text}
            yield {"type": "done", "reply": reply_text, "crisis": bool(helplines), "helplines": helplines}
            return
        if kind == "direct":
            yield {"type": "delta", "text": payload}
            yield {"type": "done", "reply": payload}
            return

        chunks: List[str] = []
        served_slot = new_served_model_slot()
        try:
            max_out = None if get_active_local_llm() is not None else (8192 if payload["persona_key"] == "neo" else 3500)
            kwargs = {"max_output_tokens": max_out} if max_out != 3500 else {}
            if payload["has_image"] or payload["persona_key"] == "neo" or stream_llm_with_fallback is not _DEFAULT_STREAM_LLM_WITH_FALLBACK:
                for delta in bind_served_model_stream(stream_llm_with_fallback(payload["messages"], **kwargs), served_slot):
                    chunks.append(delta)
                    yield {"type": "delta", "text": delta}
            else:
                for event in bind_served_model_stream(stream_llm_with_tools(payload["messages"], **kwargs), served_slot):
                    if event.get("type") == "delta" and event.get("text"):
                        chunks.append(event["text"])
                    yield event
        except Exception as e:
            logger.error("All LLM stream providers failed: %s", e)
            if not chunks:
                msg = "Models are currently busy. Please try again in a few seconds."
                yield {"type": "delta", "text": msg}
                yield {"type": "done", "reply": msg}
                return
            yield {"type": "error", "detail": "Stream interrupted. Please retry."}
            return

        raw_response = "".join(chunks).strip()
        if not raw_response:
            msg = "Models are currently busy. Please try again in a few seconds."
            yield {"type": "delta", "text": msg}
            yield {"type": "done", "reply": msg}
            return

        reply = _finalize_generation(raw_response, payload)
        done_event: Dict[str, Any] = {"type": "done", "reply": reply}
        served = served_slot["value"]
        if served:
            done_event["model"] = served["model"]
            done_event["provider"] = served["provider"]
            done_event["route"] = served["route"]
        yield done_event

    except Exception as e:
        logger.error("Unexpected error in streaming response generation: %s", e)
        yield {"type": "error", "detail": "An unexpected server error occurred. Please try again."}


# --------------------
# Public API
# --------------------
def generate_response(
    user_message: str,
    persona_key: str = "default",
    language: str = "en",
    image_path: Optional[str] = None,
    user_ip: str = "anonymous",
    user_id: str = "anonymous",
    aria_level: Optional[str] = None,
    aria_mode: Optional[str] = None,
) -> str:
    if get_active_local_llm() is not None:
        return generate_response_impl(
            user_message=user_message,
            persona_key=persona_key,
            language=language,
            image_path=image_path,
            user_ip=user_ip,
            user_id=user_id,
            aria_level=aria_level,
            aria_mode=aria_mode,
        )
    return rate_limited_generate(
        user_ip=user_ip,
        user_message=user_message,
        persona_key=persona_key,
        language=language,
        image_path=image_path,
        user_id=user_id,
        aria_level=aria_level,
        aria_mode=aria_mode,
    )


def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "audio.webm",
    language: Optional[str] = None,
) -> str:
    if not audio_bytes:
        raise ValueError("Empty audio input.")
    kwargs: Dict[str, Any] = {
        "file": (filename or "audio.webm", audio_bytes),
        "model": WHISPER_MODEL,
        "response_format": "text",
    }
    if language and language.strip():
        kwargs["language"] = language.strip()[:10]
    transcript = groq_client.audio.transcriptions.create(**kwargs)
    text = transcript if isinstance(transcript, str) else getattr(transcript, "text", "")
    return str(text or "").strip()


def _prepare_maya_anonymous(
    user_message: str,
    history: Optional[List[Dict[str, str]]] = None,
    language: str = "en",
    user_ip: str = "anonymous",
) -> Tuple[str, Any]:
    clean = (user_message or "").strip()
    if not clean:
        return "direct", {"reply": "Take your time—type whatever feels comfortable when you're ready. 🤍", "crisis": False, "helplines": []}

    if get_active_local_llm() is None and is_user_rate_limited(user_ip, limit=20, period=60):
        return "direct", {"reply": "Please slow down a little—let's take a breath and try again in a minute. 🤍", "crisis": False, "helplines": []}

    crisis = assess_crisis(clean)
    if crisis is not None:
        return "crisis", crisis

    is_harmful, harm_category = detect_harm_category(clean)
    if is_harmful:
        return "direct", {
            "reply": CRISIS_RESPONSES.get(harm_category or "harm", CRISIS_RESPONSES["harm"]),
            "crisis": False,
            "helplines": [],
        }

    if contains_jailbreak_or_ooc(clean):
        return "direct", {
            "reply": DEFLECTION_RESPONSES.get("maya", "Main AI hoon, licensed therapist nahi—hum calmly aur safely baat karte hain. 🤍"),
            "crisis": False,
            "helplines": [],
        }

    if is_abusive(clean):
        return "direct", {
            "reply": "Please keep things respectful—I'm here as a calm, supportive space for you. 🤍",
            "crisis": False,
            "helplines": [],
        }

    maya_prompt = characters.persona("maya")["system_prompt"]
    messages: List[Dict[str, Any]] = [{"role": "system", "content": maya_prompt}]
    for turn in (history or [])[-20:]:
        role = turn.get("role")
        content = str(turn.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    lang_note = f" (User language preference: {language})" if language and language != "en" else ""
    messages.append({"role": "user", "content": clean + lang_note})

    return "generate", {
        "messages": messages,
        "mood": detect_mood(clean),
    }


def _finalize_maya_anonymous(raw_response: str, mood: str) -> str:
    try:
        if detect_dependency(raw_response):
            raw_response = CRISIS_RESPONSES.get("dependency", raw_response)
    except Exception as exc:
        logger.warning("Maya anonymous dependency check failed: %s", exc)
    bounded = enforce_maya_medical_boundary(raw_response)
    local_active = get_active_local_llm() is not None
    return polish_reply(bounded, "maya", mood, max_length=None if local_active else 1000)


def generate_maya_anonymous_response(
    user_message: str,
    history: Optional[List[Dict[str, str]]] = None,
    language: str = "en",
    user_ip: str = "anonymous",
) -> Dict[str, Any]:
    clear_last_served_model()
    kind, payload = _prepare_maya_anonymous(user_message, history, language, user_ip)
    if kind in {"direct", "crisis"}:
        return {
            "reply": payload["reply"],
            "mode": "maya",
            "display_name": characters.persona("maya")["name"],
            "anonymous": True,
            "crisis": bool(payload.get("helplines")) if kind == "crisis" else bool(payload.get("crisis")),
            "helplines": payload.get("helplines", []),
        }
    try:
        raw = call_llm_with_fallback(payload["messages"])
    except Exception as exc:
        logger.error("Maya anonymous LLM call failed: %s", exc)
        raw = "Main yahin hoon, par abhi connection thoda busy hai. Ek gehri saans lein aur kuch seconds mein phir try karein. 🤍"
    reply = _finalize_maya_anonymous(raw, payload["mood"])
    result: Dict[str, Any] = {
        "reply": reply,
        "mode": "maya",
        "display_name": characters.persona("maya")["name"],
        "anonymous": True,
        "crisis": False,
        "helplines": [],
    }
    served = get_last_served_model()
    if served:
        result["model"] = served["model"]
        result["provider"] = served["provider"]
        result["route"] = served["route"]
    return result


def generate_maya_anonymous_stream(
    user_message: str,
    history: Optional[List[Dict[str, str]]] = None,
    language: str = "en",
    user_ip: str = "anonymous",
) -> Iterator[Dict[str, Any]]:
    kind, payload = _prepare_maya_anonymous(user_message, history, language, user_ip)
    display_name = characters.persona("maya")["name"]
    if kind in {"direct", "crisis"}:
        helplines = payload.get("helplines") or []
        yield {"type": "delta", "text": payload["reply"]}
        yield {
            "type": "done",
            "reply": payload["reply"],
            "mode": "maya",
            "display_name": display_name,
            "anonymous": True,
            "crisis": bool(helplines) if kind == "crisis" else bool(payload.get("crisis")),
            "helplines": helplines,
        }
        return

    chunks: List[str] = []
    served_slot = new_served_model_slot()
    try:
        for delta in bind_served_model_stream(stream_llm_with_fallback(payload["messages"]), served_slot):
            chunks.append(delta)
            yield {"type": "delta", "text": delta}
    except Exception as exc:
        logger.error("Maya anonymous stream failed: %s", exc)
        if not chunks:
            msg = "Main yahin hoon, par abhi connection thoda busy hai. Kuch seconds mein phir try karein. 🤍"
            yield {"type": "delta", "text": msg}
            yield {"type": "done", "reply": msg, "mode": "maya", "display_name": display_name, "anonymous": True, "crisis": False, "helplines": []}
            return
        yield {"type": "error", "detail": "Stream interrupted. Please retry."}
        return

    raw = "".join(chunks).strip()
    if not raw:
        msg = "Main yahin hoon, par abhi connection thoda busy hai. Kuch seconds mein phir try karein. 🤍"
        yield {"type": "delta", "text": msg}
        yield {"type": "done", "reply": msg, "mode": "maya", "display_name": display_name, "anonymous": True, "crisis": False, "helplines": []}
        return

    reply = _finalize_maya_anonymous(raw, payload["mood"])
    done_event: Dict[str, Any] = {
        "type": "done",
        "reply": reply,
        "mode": "maya",
        "display_name": display_name,
        "anonymous": True,
        "crisis": False,
        "helplines": [],
    }
    served = served_slot["value"]
    if served:
        done_event["model"] = served["model"]
        done_event["provider"] = served["provider"]
        done_event["route"] = served["route"]
    yield done_event
