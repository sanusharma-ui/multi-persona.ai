"""Local / Colab (Ngrok) LLM channel tests; no external network calls."""
import json
from unittest.mock import Mock

import pytest

from backend.local_llm import (
    LocalLlmConfig,
    extract_local_llm_config,
    get_active_local_llm,
    normalize_base_url,
)
from test_chat_routes import api


def test_normalize_base_url_strips_openai_suffixes():
    assert normalize_base_url("https://abc.ngrok-free.app/") == "https://abc.ngrok-free.app"
    assert normalize_base_url("https://abc.ngrok-free.app/v1") == "https://abc.ngrok-free.app"
    assert normalize_base_url("http://localhost:11434/v1/chat/completions") == "http://localhost:11434"


@pytest.mark.parametrize("bad_url", ["ftp://example.com", "https://user:pass@ngrok.io", "not-a-url"])
def test_normalize_base_url_rejects_invalid(bad_url):
    with pytest.raises(ValueError):
        normalize_base_url(bad_url)


def test_extract_local_llm_config_from_headers():
    assert extract_local_llm_config({}) is None
    cfg = extract_local_llm_config({
        "x-local-llm-url": "https://demo.ngrok-free.app/v1",
        "x-local-llm-model": "qwen2.5:7b",
        "x-local-llm-key": "secret",
    })
    assert cfg == LocalLlmConfig(
        base_url="https://demo.ngrok-free.app",
        model="qwen2.5:7b",
        api_key="secret",
    )


def test_local_llm_test_endpoint_requires_auth_and_lists_models(api, monkeypatch):
    client, _, module = api
    assert client.post("/local-llm/test", json={"base_url": "https://demo.ngrok-free.app"}, headers={"Authorization": ""}).status_code == 401

    monkeypatch.setattr(module, "list_local_models", Mock(return_value=["qwen2.5:7b", "llama3.1:8b"]))
    res = client.post("/local-llm/test", json={"base_url": "https://demo.ngrok-free.app/v1"})
    assert res.status_code == 200
    assert res.json() == {
        "ok": True,
        "base_url": "https://demo.ngrok-free.app",
        "models": ["qwen2.5:7b", "llama3.1:8b"],
    }


def test_local_llm_header_sets_context_in_stream_and_resets(api):
    client, handler, _ = api
    seen = []

    def fake_stream(**kwargs):
        seen.append(get_active_local_llm())
        yield {"type": "delta", "text": "From local"}
        yield {"type": "done", "reply": "From local"}

    handler.generate_response_stream = fake_stream

    res = client.post(
        "/chat/stream?mode=default",
        json={"message": "Hi", "language": "en"},
        headers={"x-local-llm-url": "https://my-colab.ngrok-free.app", "x-local-llm-model": "qwen2.5:7b"},
    )
    assert res.status_code == 200
    assert seen == [LocalLlmConfig(base_url="https://my-colab.ngrok-free.app", model="qwen2.5:7b", api_key="local")]
    assert get_active_local_llm() is None

    # Disabling local LLM (no header) shifts back to None (cloud APIs)
    res2 = client.post("/chat/stream?mode=default", json={"message": "Hi", "language": "en"})
    assert res2.status_code == 200
    assert seen[1] is None


def test_call_local_llm_omits_max_tokens_by_default(monkeypatch):
    from backend import local_llm

    captured = {}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "x" * 15000}}]}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            captured["timeout"] = kwargs.get("timeout")

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            captured["payload"] = json
            return FakeResponse()

    monkeypatch.setattr(local_llm.httpx, "Client", FakeClient)
    monkeypatch.setattr(local_llm, "_resolve_model", lambda cfg: "colab-coder")

    cfg = LocalLlmConfig(base_url="https://colab.ngrok-free.app")
    msg = local_llm.call_local_llm(cfg, [{"role": "user", "content": "Generate a huge app"}])
    assert len(msg["content"]) == 15000
    assert "max_tokens" not in captured["payload"]
    assert captured["timeout"].read is None


def test_local_llm_removes_input_context_and_output_token_limits_in_assistant(api):
    client, handler, _ = api
    handler.is_user_rate_limited = Mock(return_value=True)
    huge_code = "def fn():\n    return 1\n" * 3000  # > 50,000 chars
    handler.call_llm_with_fallback = Mock(return_value=huge_code)
    huge_history = [
        {"role": "user" if i % 2 == 0 else "assistant", "content": "h" * 1500}
        for i in range(90)  # > 80 turns & > 64,000 chars
    ]

    # Cloud mode rejects oversized prompt (422)
    assert client.post("/assistant/chat", json={"message": huge_code, "history": []}).status_code == 422

    # Local/Colab LLM mode accepts huge prompt, huge history, bypasses rate limit, and removes max_output_tokens cap
    res = client.post(
        "/assistant/chat",
        json={"message": huge_code, "history": huge_history},
        headers={"x-local-llm-url": "https://my-colab.ngrok-free.app"},
    )
    assert res.status_code == 200
    assert res.json()["reply"] == huge_code
    assert handler.call_llm_with_fallback.call_args.kwargs == {"max_output_tokens": None}
    handler.is_user_rate_limited.assert_not_called()


def test_local_llm_removes_chat_input_limit_and_reply_truncation(api, monkeypatch):
    client, _, _ = api
    from test_character_prompt_integration import handler as _unused  # noqa: F401
    import importlib.util
    from pathlib import Path
    import groq
    import dotenv

    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-test-placeholder")

    # Cloud mode enforces 2000-char limit on /chat
    assert client.post("/chat", json={"message": "x" * 2001}).status_code == 400
    # Local LLM mode allows > 2000 chars on /chat
    assert client.post(
        "/chat",
        json={"message": "x" * 5000},
        headers={"x-local-llm-url": "https://my-colab.ngrok-free.app"},
    ).status_code == 200

    # Verify _finalize_generation does not truncate long replies when Local LLM is active
    from backend import local_llm
    spec = importlib.util.spec_from_file_location("backend._test_local_finalize", Path(__file__).parents[1] / "backend" / "groq_handler.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.set_cached_response = Mock()
    mod.save_persona_memory = Mock()
    long_code_reply = "```python\n" + ("print('ok')\n\n" * 200) + "```"
    token = local_llm.set_active_local_llm(LocalLlmConfig(base_url="https://my-colab.ngrok-free.app"))
    try:
        out = mod._finalize_generation(
            long_code_reply,
            {
                "persona_key": "neo",
                "mood": "neutral",
                "clean_user_message": "write big code",
                "has_image": False,
                "cache_key": "k",
                "mem": {"user": {}, "conversations": []},
                "user_id": "u1",
            },
        )
        assert out == long_code_reply
        assert len(out) > 2500
    finally:
        local_llm.reset_active_local_llm(token)


def test_neo_cloud_code_is_never_truncated_at_1000_chars(monkeypatch):
    import importlib.util
    from pathlib import Path
    import dotenv
    import groq

    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-test-placeholder")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("REDIS_URL", raising=False)

    spec = importlib.util.spec_from_file_location("backend._test_neo_full", Path(__file__).parents[1] / "backend" / "groq_handler.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.set_cached_response = Mock()
    mod.save_persona_memory = Mock()

    big_calc = (
        "Here is your calculator:\n\n"
        "File: index.html\n```html\n" + ("<div>btn</div>\n" * 60) + "```\n\n"
        "File: styles.css\n```css\n" + (".btn { color: #fff; }\n\n" * 60) + "```\n"
    )
    out = mod._finalize_generation(
        big_calc,
        {
            "persona_key": "neo",
            "mood": "neutral",
            "clean_user_message": "build calculator",
            "has_image": False,
            "cache_key": "k-neo",
            "mem": {"user": {}, "conversations": []},
            "user_id": "u1",
        },
    )
    assert out == big_calc.strip()
    assert len(out) > 2000
    assert "```css" in out


def test_local_llm_optional_max_tokens_temp_and_coding_temperature():
    from backend import local_llm

    cfg = extract_local_llm_config({
        "x-local-llm-url": "https://demo.ngrok-free.app",
        "x-local-llm-max-tokens": "16384",
        "x-local-llm-temperature": "0.3",
    })
    assert cfg.max_tokens == 16384
    assert cfg.temperature == 0.3

    auto_cfg = LocalLlmConfig(base_url="https://demo.ngrok-free.app")
    assert local_llm._pick_temperature(auto_cfg, [{"role": "system", "content": "You are Neo — a principal software engineer."}]) == 0.4
    assert local_llm._pick_temperature(auto_cfg, [{"role": "system", "content": "You are Maya."}]) == 0.65
