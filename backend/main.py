import sys
import os
import json
import traceback
import hashlib
import tempfile
import io
from fastapi import FastAPI, HTTPException, File, Form, UploadFile, Request
from starlette.concurrency import run_in_threadpool
from PIL import Image, UnidentifiedImageError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from typing import Optional, List, Dict
from pathlib import Path
import uuid
import mimetypes
import logging

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from backend.groq_handler import (
    generate_response,
    load_persona_memory,
    save_persona_memory,
    delete_persona_memory,
)
from backend.auth import authenticate
from backend.assistant import router as assistant_router
from backend.character_service import characters
from backend.local_llm import (
    LocalLlmConfig,
    extract_local_llm_config,
    get_active_local_llm,
    list_local_models,
    normalize_base_url,
    reset_active_local_llm,
    set_active_local_llm,
)

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Aisha — Friendly AI",
    description="Aisha: multi-persona AI system. Uses Groq under the hood.",
    version="2.2"
)
app.include_router(assistant_router)

@app.middleware("http")
async def require_account(request: Request, call_next):
    if request.url.path not in {
        "/",
        "/health",
        "/health/ready",
        "/modes/list",
        "/maya/anonymous/chat",
        "/maya/anonymous/chat/stream",
        "/docs",
        "/docs/oauth2-redirect",
        "/openapi.json",
        "/redoc",
    }:
        try:
            request.state.user_id = await authenticate(request)
        except HTTPException as exc:
            return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)
    try:
        local_cfg = extract_local_llm_config(request.headers)
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    token = set_active_local_llm(local_cfg)
    try:
        return await call_next(request)
    finally:
        reset_active_local_llm(token)


# CORS wraps authentication so preflight and unauthorized responses keep CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://localhost:8000",
        "http://127.0.0.1:5500",
        "http://127.0.0.1:8000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://multi-persona-ai.vercel.app",
    ] + [origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "").split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path(tempfile.gettempdir()) / "shifts-uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_CHARS = 2000  # general chat ke liye best

# -------------------------
# Helpers (user_id + IP)
# -------------------------
def get_user_id(req: Request) -> str:
    user_id = getattr(req.state, "user_id", None) if req else None
    if not user_id:
        raise HTTPException(status_code=401, detail="Please sign in to continue.")
    return user_id


def get_chat_user_id(req: Request) -> str:
    """Isolate chat and emotion context without changing legacy memory clients."""
    user_id = get_user_id(req)
    conversation = req.headers.get("x-conversation-id") if req else None
    if not conversation:
        return user_id
    if len(conversation) > 128 or not all(c.isascii() and (c.isalnum() or c in "-_") for c in conversation):
        raise HTTPException(status_code=400, detail="Invalid conversation identifier.")
    return "chat_" + hashlib.sha256(f"{user_id}:{conversation}".encode()).hexdigest()

def get_user_ip(req: Request) -> str:
    if not req:
        return "anonymous"
    verified_user = getattr(req.state, "user_id", None)
    if verified_user:
        return "account:" + verified_user
    if req.client:
        return req.client.host
    return "anonymous"

# -------------------------
# Models
# -------------------------
class ChatRequest(BaseModel):
    message: str
    language: str = "en"
    aria_level: Optional[str] = None
    aria_mode: Optional[str] = None

class UpdateUserMeta(BaseModel):
    name: Optional[str] = None
    interests: Optional[List[str]] = None
    notes: Optional[Dict[str, str]] = None


class MemoryProfile(BaseModel):
    name: Optional[str] = Field(default=None, max_length=100)
    interests: List[str] = Field(default_factory=list, max_length=30)
    notes: Dict[str, str] = Field(default_factory=dict, max_length=30)


class LocalLlmTestRequest(BaseModel):
    base_url: str
    model: str = ""
    api_key: str = ""


class MayaTurn(BaseModel):
    role: str
    content: str


class MayaAnonymousRequest(BaseModel):
    message: str
    history: List[MayaTurn] = []
    language: str = "en"


@app.post("/local-llm/test")
def test_local_llm(payload: LocalLlmTestRequest, req: Request):
    get_user_id(req)
    try:
        base_url = normalize_base_url(payload.base_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    cfg = LocalLlmConfig(
        base_url=base_url,
        model=(payload.model or "").strip()[:128],
        api_key=(payload.api_key or "").strip()[:256] or "local",
    )
    try:
        models = list_local_models(cfg)
        return {"ok": True, "base_url": base_url, "models": models}
    except Exception as exc:
        return {"ok": False, "base_url": base_url, "models": [], "detail": f"Could not reach local LLM: {exc}"}

# -------------------------
# Routes
# -------------------------
@app.get("/")
def home(req: Request):
    return {
        "status": "Aisha is ready!",
        "hint": "POST /chat or /chat/image",
        "available_modes": list(characters.modes())
    }

@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/ready")
def readiness():
    from backend import groq_handler
    if getattr(groq_handler, "REQUIRE_SHARED_REDIS", False):
        try:
            groq_handler.r.ping()
        except Exception as exc:
            logger.warning("Shared Redis readiness check failed: %s", exc)
            raise HTTPException(503, "Shared storage is unavailable.") from exc
    return {"status": "ready", "memory": "redis" if getattr(groq_handler, "REDIS_AVAILABLE", False) else "local"}

@app.get("/modes/list")
def list_modes():
    return {"modes": characters.modes()}

# Per-user memory view (default persona)
@app.get("/memory")
def memory(req: Request):
    user_id = get_user_id(req)
    return {"memory": load_persona_memory("default", user_id=user_id), "user_id": user_id}

# Per-user memory update (default persona)
@app.post("/memory/update")
def memory_update(payload: UpdateUserMeta, req: Request):
    user_id = get_user_id(req)
    mem = load_persona_memory("default", user_id=user_id)

    if payload.name:
        mem["user"]["name"] = payload.name
    if payload.interests:
        mem["user"]["interests"] = payload.interests
    if payload.notes:
        mem["user"]["notes"].update(payload.notes)

    save_persona_memory("default", mem, user_id=user_id)
    return {"status": "ok", "user_id": user_id}


@app.get("/memory/persona/{mode}")
def persona_memory(mode: str, req: Request):
    persona = characters.resolve(mode)
    user_id = get_chat_user_id(req)
    mem = load_persona_memory(persona, user_id=user_id)
    profile = mem.get("user") or {}
    return {"persona": persona, "profile": {
        "name": profile.get("name"), "interests": profile.get("interests") or [],
        "notes": profile.get("notes") or {},
    }, "remembered_turns": len(mem.get("conversations") or [])}


@app.put("/memory/persona/{mode}")
def replace_persona_memory(mode: str, payload: MemoryProfile, req: Request):
    persona = characters.resolve(mode)
    user_id = get_chat_user_id(req)
    mem = load_persona_memory(persona, user_id=user_id)
    mem["user"] = payload.model_dump()
    save_persona_memory(persona, mem, user_id=user_id)
    return {"status": "ok"}


@app.delete("/memory/persona/{mode}")
def clear_persona_memory(mode: str, req: Request):
    persona = characters.resolve(mode)
    user_id = get_chat_user_id(req)
    delete_persona_memory(persona, user_id=user_id)
    from backend.emotion.emotion_state import delete_emotion_state
    delete_emotion_state(persona, user_id)
    return {"status": "ok"}

def _aria_options(payload: ChatRequest, mode: str) -> Dict[str, str]:
    if mode != "aria":
        return {}
    opts: Dict[str, str] = {}
    if payload.aria_level in {"A1", "A2", "B1", "B2", "C1"}:
        opts["aria_level"] = payload.aria_level
    if payload.aria_mode in {"free_talk", "hinglish_bridge", "daily_word"}:
        opts["aria_mode"] = payload.aria_mode
    return opts


# CHAT ROUTE (supports mode and reset)
@app.post("/chat")
def chat(payload: ChatRequest, mode: str = "default", reset: bool = False, req: Request = None):
    mode = characters.resolve(mode)
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Empty message!")

    if get_active_local_llm() is None and len(payload.message) > MAX_CHARS:
        raise HTTPException(
            status_code=400,
            detail=f"Message too long! Max {MAX_CHARS} characters allowed."
        )

    user_id = get_chat_user_id(req)
    try:
        user_ip = get_user_ip(req)

        if reset:
            logger.info(f"Resetting memory for persona={mode}, user_id={user_id}")
            mem = {"user": {"name": None, "interests": [], "notes": {}}, "conversations": []}
            save_persona_memory(mode, mem, user_id=user_id)

        reply = generate_response(
            user_message=payload.message,
            persona_key=mode,
            language=payload.language,
            user_ip=user_ip,
            user_id=user_id,
            **_aria_options(payload, mode),
        )

        from backend.model_router import get_last_served_model
        response_data = {
            "reply": reply,
            "mode": mode,
            "display_name": characters.persona(mode)["name"],
            "user_id": user_id
        }
        served = get_last_served_model()
        if served:
            response_data["model"] = served["model"]
            response_data["provider"] = served["provider"]
            response_data["route"] = served["route"]
        return response_data

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Could not generate a response. Please retry.") from e

# IMAGE CHAT ROUTE (supports mode)
@app.post("/chat/image")
async def chat_image(
    file: UploadFile = File(...),
    message: Optional[str] = Form(None),
    language: str = Form("en"),
    mode: str = "default",
    req: Request = None
):
    allowed = ["image/jpeg", "image/png", "image/gif", "image/webp"]
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, GIF, WebP allowed!")

    user_id = get_chat_user_id(req)
    # Accept older query-string clients as well as the frontend multipart fields.
    if req:
        message = message if message is not None else req.query_params.get("message")
        language = req.query_params.get("language", language)
    user_text = message.strip() if message and message.strip() else "Describe this image."
    if get_active_local_llm() is None and len(user_text) > MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"Message too long! Max {MAX_CHARS} characters allowed.")
    mode = characters.resolve(mode)
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too big! Max 5MB.")

    try:
        with Image.open(io.BytesIO(content)) as uploaded:
            if uploaded.format not in {"JPEG", "PNG", "GIF", "WEBP"}:
                raise ValueError("Unsupported image format")
            uploaded.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="This image is invalid or unsupported. Choose another image.") from exc

    ext = mimetypes.guess_extension(file.content_type) or ".jpg"
    filename = f"{uuid.uuid4()}{ext}"
    file_path = UPLOAD_DIR / filename

    try:
        with open(file_path, "wb") as f:
            f.write(content)
        user_ip = get_user_ip(req)

        def _run_image_generation():
            from backend.model_router import get_last_served_model
            reply_text = generate_response(
                user_message=user_text,
                persona_key=mode,
                language=language,
                image_path=str(file_path),
                user_ip=user_ip,
                user_id=user_id,
            )
            return reply_text, get_last_served_model()

        reply, served = await run_in_threadpool(_run_image_generation)

        response_data = {
            "reply": reply,
            "mode": mode,
            "display_name": characters.persona(mode)["name"],
            "user_id": user_id
        }
        if served:
            response_data["model"] = served["model"]
            response_data["provider"] = served["provider"]
            response_data["route"] = served["route"]
        return response_data

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Could not process the image. Please retry.") from e

    finally:
        if file_path.exists():
            file_path.unlink()


SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _sse_line(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/chat/stream")
def chat_stream(payload: ChatRequest, mode: str = "default", reset: bool = False, req: Request = None):
    mode = characters.resolve(mode)
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Empty message!")
    if get_active_local_llm() is None and len(payload.message) > MAX_CHARS:
        raise HTTPException(
            status_code=400,
            detail=f"Message too long! Max {MAX_CHARS} characters allowed.",
        )

    user_id = get_chat_user_id(req)
    user_ip = get_user_ip(req)
    display_name = characters.persona(mode)["name"]

    if reset:
        logger.info(f"Resetting memory for persona={mode}, user_id={user_id}")
        mem = {"user": {"name": None, "interests": [], "notes": {}}, "conversations": []}
        save_persona_memory(mode, mem, user_id=user_id)

    local_cfg = get_active_local_llm()
    aria_opts = _aria_options(payload, mode)

    def event_stream():
        from backend.groq_handler import generate_response_stream

        token = set_active_local_llm(local_cfg)
        try:
            yield ": thinking\n\n"
            for event in generate_response_stream(
                user_message=payload.message,
                persona_key=mode,
                language=payload.language,
                user_ip=user_ip,
                user_id=user_id,
                **aria_opts,
            ):
                if event.get("type") == "done":
                    event = {**event, "mode": mode, "display_name": display_name, "user_id": user_id}
                yield _sse_line(event)
        except Exception:
            traceback.print_exc()
            yield _sse_line({"type": "error", "detail": "Could not generate a response. Please retry."})
        finally:
            reset_active_local_llm(token)

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=SSE_HEADERS)


@app.post("/chat/image/stream")
async def chat_image_stream(
    file: UploadFile = File(...),
    message: Optional[str] = Form(None),
    language: str = Form("en"),
    mode: str = "default",
    req: Request = None,
):
    allowed = ["image/jpeg", "image/png", "image/gif", "image/webp"]
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, GIF, WebP allowed!")

    user_id = get_chat_user_id(req)
    if req:
        message = message if message is not None else req.query_params.get("message")
        language = req.query_params.get("language", language)
    user_text = message.strip() if message and message.strip() else "Describe this image."
    if get_active_local_llm() is None and len(user_text) > MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"Message too long! Max {MAX_CHARS} characters allowed.")
    mode = characters.resolve(mode)
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too big! Max 5MB.")

    try:
        with Image.open(io.BytesIO(content)) as uploaded:
            if uploaded.format not in {"JPEG", "PNG", "GIF", "WEBP"}:
                raise ValueError("Unsupported image format")
            uploaded.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="This image is invalid or unsupported. Choose another image.") from exc

    ext = mimetypes.guess_extension(file.content_type) or ".jpg"
    file_path = UPLOAD_DIR / f"{uuid.uuid4()}{ext}"
    with open(file_path, "wb") as f:
        f.write(content)

    user_ip = get_user_ip(req)
    display_name = characters.persona(mode)["name"]

    local_cfg = get_active_local_llm()

    def event_stream():
        from backend.groq_handler import generate_response_stream

        token = set_active_local_llm(local_cfg)
        try:
            yield ": thinking\n\n"
            for event in generate_response_stream(
                user_message=user_text,
                persona_key=mode,
                language=language,
                image_path=str(file_path),
                user_ip=user_ip,
                user_id=user_id,
            ):
                if event.get("type") == "done":
                    event = {**event, "mode": mode, "display_name": display_name, "user_id": user_id}
                yield _sse_line(event)
        except Exception:
            traceback.print_exc()
            yield _sse_line({"type": "error", "detail": "Could not process the image. Please retry."})
        finally:
            reset_active_local_llm(token)
            if file_path.exists():
                file_path.unlink()

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=SSE_HEADERS)

# Uploaded images are temporary inputs, never publicly served.

ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "video/webm",
    "audio/mp4",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/ogg",
    "audio/m4a",
    "audio/x-m4a",
}
MAX_AUDIO_BYTES = 10 * 1024 * 1024


@app.post("/audio/transcribe")
async def audio_transcribe(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    req: Request = None,
):
    get_user_id(req)
    raw_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    if raw_type and raw_type not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported audio format.")

    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=400, detail="Audio too big! Max 10MB.")

    import backend.groq_handler as groq_handler

    user_ip = get_user_ip(req)
    if groq_handler.is_user_rate_limited(user_ip, limit=20, period=60):
        raise HTTPException(status_code=429, detail="Rate limit reached. Please try again in one minute.")

    try:
        text = await run_in_threadpool(
            groq_handler.transcribe_audio,
            audio_bytes=audio_bytes,
            filename=file.filename or "audio.webm",
            language=language,
        )
        return {"text": text, "model": getattr(groq_handler, "WHISPER_MODEL", "whisper-large-v3-turbo")}
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=503, detail="Could not transcribe audio. Please retry.") from exc


@app.post("/maya/anonymous/chat")
def maya_anonymous_chat(payload: MayaAnonymousRequest, req: Request):
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Empty message!")
    if get_active_local_llm() is None and len(payload.message) > MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"Message too long! Max {MAX_CHARS} characters allowed.")
    import backend.groq_handler as groq_handler

    history = [
        {"role": t.role, "content": t.content[:4000]}
        for t in payload.history[-20:]
        if t.role in {"user", "assistant"} and t.content.strip()
    ]
    return groq_handler.generate_maya_anonymous_response(
        user_message=payload.message,
        history=history,
        language=payload.language,
        user_ip=get_user_ip(req),
    )


@app.post("/maya/anonymous/chat/stream")
def maya_anonymous_chat_stream(payload: MayaAnonymousRequest, req: Request):
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Empty message!")
    if get_active_local_llm() is None and len(payload.message) > MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"Message too long! Max {MAX_CHARS} characters allowed.")
    local_cfg = get_active_local_llm()
    user_ip = get_user_ip(req)
    history = [
        {"role": t.role, "content": t.content[:4000]}
        for t in payload.history[-20:]
        if t.role in {"user", "assistant"} and t.content.strip()
    ]

    def event_stream():
        import backend.groq_handler as groq_handler

        token = set_active_local_llm(local_cfg)
        try:
            for event in groq_handler.generate_maya_anonymous_stream(
                user_message=payload.message,
                history=history,
                language=payload.language,
                user_ip=user_ip,
            ):
                yield _sse_line(event)
        except Exception:
            traceback.print_exc()
            yield _sse_line({"type": "error", "detail": "Could not generate a response. Please retry."})
        finally:
            reset_active_local_llm(token)

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=SSE_HEADERS)
