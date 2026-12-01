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
