"""Model routing, context-aware classification, fallback, and logging tests (no network calls)."""
from __future__ import annotations

import logging
import types
from unittest.mock import Mock

import httpx
import pytest

from backend import model_router as router


def _fake_groq_completion(text: str):
    return types.SimpleNamespace(
        choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=text))]
    )


def _fake_groq_client(reply_fn):
    client = types.SimpleNamespace()
    client.chat = types.SimpleNamespace(
        completions=types.SimpleNamespace(create=Mock(side_effect=reply_fn))
    )
    return client


def _http_status_error(code: int, body: str = "error") -> httpx.HTTPStatusError:
    req = httpx.Request("POST", "https://integrate.api.nvidia.com/v1/chat/completions")
    resp = httpx.Response(code, request=req, text=body)
    return httpx.HTTPStatusError(f"HTTP {code}: {body}", request=req, response=resp)


@pytest.fixture(autouse=True)
def reset_router_cooldowns():
    router.cooldowns.clear()
    yield
    router.cooldowns.clear()


def test_centralized_config_contains_only_active_models_and_order():
    assert router.MODELS == {
        "code": "minimaxai/minimax-m3.1-flash",
        "vision": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    }
    assert "llama-3.1-8b-instant" not in router.CLASSIFIER_MODELS
    assert router.ROUTE_PRIORITY["coding"][0] == router.ModelTarget(
        "nvidia", "minimaxai/minimax-m3.1-flash"
    )
    assert router.ROUTE_PRIORITY["general"][0].provider == "groq"
    assert all(t.provider != "nvidia" for t in router.ROUTE_PRIORITY["general"])
    assert router.ROUTE_PRIORITY["vision"][0] == router.ModelTarget(
        "nvidia", "nvidia/nemotron-3.5-super-vl-120b-a12b"
    )


def test_general_query_routes_to_groq_and_avoids_nvidia(caplog):
    caplog.set_level(logging.INFO, logger=router.__name__)
    groq_client = _fake_groq_client(lambda **kwargs: _fake_groq_completion("general"))
    nvidia_mock = Mock(return_value="should not be called")
    groq_calls = []

    def call_groq(messages, model, max_tokens, is_vision):
        groq_calls.append((model, is_vision))
        return "Hey! Doing great."

    messages = [
        {"role": "system", "content": "You are Aisha."},
        {"role": "user", "content": "Hey, how is your day going?"},
    ]
    reply, meta = router.route_complete(
        messages,
        groq_client=groq_client,
        call_groq=call_groq,
        call_nvidia_fn=nvidia_mock,
        nvidia_keys=["nvapi-test-key"],
    )

    assert reply == "Hey! Doing great."
    assert meta["route"] == "general"
    assert meta["provider"] == "groq"
    assert meta["model"] == router.GROQ_CHAT_MODELS[0]
    assert groq_calls == [(router.GROQ_CHAT_MODELS[0], False)]
    nvidia_mock.assert_not_called()
    assert "route=general provider=groq" in caplog.text


def test_coding_query_routes_to_nvidia_minimax_primary():
    groq_client = _fake_groq_client(lambda **kwargs: _fake_groq_completion("coding"))
    nvidia_calls = []
    groq_mock = Mock(return_value="groq fallback")

    def nvidia_fn(messages, model, **kwargs):
        nvidia_calls.append(model)
        return "Here is the refactored architecture."

    messages = [
        {"role": "system", "content": "You are Shifts Assistant."},
        {"role": "user", "content": "Design a distributed rate limiter in Python with Redis Lua scripts."},
    ]
    reply, meta = router.route_complete(
        messages,
        groq_client=groq_client,
        call_groq=groq_mock,
        call_nvidia_fn=nvidia_fn,
        nvidia_keys=["nvapi-test-key"],
    )

    assert reply == "Here is the refactored architecture."
    assert meta["route"] == "coding"
    assert meta["provider"] == "nvidia"
    assert meta["model"] == "minimaxai/minimax-m3.1-flash"
    assert nvidia_calls == ["minimaxai/minimax-m3.1-flash"]
    groq_mock.assert_not_called()


def test_followup_receives_conversation_context_and_preserves_history_across_model_switches():
    captured_classifier_prompts = []

    def classifier_fn(**kwargs):
        captured_classifier_prompts.append(kwargs["messages"])
        prompt_text = kwargs["messages"][1]["content"]
        return _fake_groq_completion("coding" if "TypeError" in prompt_text else "general")

    groq_client = _fake_groq_client(classifier_fn)
    received_histories = []

    def nvidia_fn(messages, model, **kwargs):
        received_histories.append(("nvidia", model, list(messages)))
        raise _http_status_error(503, "Service unavailable")

    def groq_fn(messages, model, max_tokens, is_vision):
        received_histories.append(("groq", model, list(messages)))
        return "Fixed the TypeError by guarding None."

    messages = [
        {"role": "system", "content": "You are Shifts Assistant."},
        {"role": "user", "content": "Why does my Python parser throw TypeError: NoneType is not subscriptable?"},
        {"role": "assistant", "content": "Because `row.get('meta')` returned None before indexing."},
        {"role": "user", "content": "now fix it"},
    ]
    reply, meta = router.route_complete(
        messages,
        groq_client=groq_client,
        call_groq=groq_fn,
        call_nvidia_fn=nvidia_fn,
        nvidia_keys=["nvapi-test-key"],
    )

    assert reply == "Fixed the TypeError by guarding None."
    assert meta["route"] == "coding"
    assert meta["provider"] == "groq"
    assert meta["model"] == router.GROQ_CHAT_MODELS[0]
    assert "TypeError" in captured_classifier_prompts[0][1]["content"]
    assert "now fix it" in captured_classifier_prompts[0][1]["content"]
    assert received_histories[0][2] == messages
    assert received_histories[1][2] == messages


def test_vision_query_bypasses_text_classifier_and_routes_to_nemotron():
    groq_client = _fake_groq_client(
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("Classifier should not run for images"))
    )
    nvidia_calls = []

    def nvidia_fn(messages, model, **kwargs):
        nvidia_calls.append(model)
        return "This screenshot shows a 502 Bad Gateway error in nginx."

    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": "What error is in this screenshot?"},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,/9j/4AAQ"}},
            ],
        }
    ]
    reply, meta = router.route_complete(
        messages,
        groq_client=groq_client,
        call_groq=Mock(return_value="groq vision"),
        call_gemini=Mock(return_value="gemini vision"),
        call_nvidia_fn=nvidia_fn,
        nvidia_keys=["nvapi-test-key"],
    )

    assert "502 Bad Gateway" in reply
    assert meta["route"] == "vision"
    assert meta["model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert nvidia_calls == ["nvidia/nemotron-3.5-super-vl-120b-a12b"]


def test_fallback_handles_429_timeout_5xx_empty_and_deprecated_models(caplog):
    caplog.set_level(logging.INFO, logger=router.__name__)
    groq_client = _fake_groq_client(lambda **kwargs: _fake_groq_completion("coding"))

    def nvidia_fn(messages, model, **kwargs):
        raise _http_status_error(429, "Too Many Requests")

    def groq_fn(messages, model, max_tokens, is_vision):
        if model == "openai/gpt-oss-120b":
            raise httpx.ReadTimeout("Groq timed out")
        if model == "openai/gpt-oss-20b":
            return "   "  # Empty response must trigger fallback
        if model == "qwen/qwen3.8-27b":
            raise _http_status_error(404, "model_decommissioned: deprecated")
        raise AssertionError(f"Unexpected Groq model {model}")

    def gemini_fn(messages, model, max_tokens, is_vision):
        return "Recovered via Gemini fallback."

    reply, meta = router.route_complete(
        [{"role": "user", "content": "Refactor this C++ lock-free queue"}],
        groq_client=groq_client,
        call_groq=groq_fn,
        call_gemini=gemini_fn,
        call_nvidia_fn=nvidia_fn,
        nvidia_keys=["nvapi-test-key"],
    )

    assert reply == "Recovered via Gemini fallback."
    assert meta["provider"] == "gemini"
    reasons = [item["reason"] for item in meta["fallbacks"]]
    assert reasons == [
        "rate_limit_429",
        "timeout",
        "empty_response",
        "model_deprecated_or_missing",
    ]
    assert "reason=rate_limit_429" in caplog.text
    assert "reason=timeout" in caplog.text
    assert "reason=empty_response" in caplog.text
    assert "reason=model_deprecated_or_missing" in caplog.text


def test_classifier_failure_falls_back_to_general_route(caplog):
    caplog.set_level(logging.WARNING, logger=router.__name__)
    groq_client = _fake_groq_client(
        lambda **kwargs: (_ for _ in ()).throw(httpx.ReadTimeout("classifier timeout"))
    )
    nvidia_mock = Mock(return_value="unused")

    reply, meta = router.route_complete(
        [{"role": "user", "content": "Write a quick sort"}],
        groq_client=groq_client,
        call_groq=lambda msgs, model, max_tok, is_vis: "Served by default general route",
        call_nvidia_fn=nvidia_mock,
        nvidia_keys=["nvapi-test-key"],
    )

    assert reply == "Served by default general route"
    assert meta["route"] == "general"
    assert meta["route_reason"] == "classifier_fallback:timeout"
    assert meta["provider"] == "groq"
    nvidia_mock.assert_not_called()


def test_nvidia_rotates_multiple_api_keys_on_429(monkeypatch):
    seen_auth_headers = []

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            seen_auth_headers.append(headers["Authorization"])
            req = httpx.Request("POST", url)
            if headers["Authorization"] == "Bearer key-one":
                return httpx.Response(429, request=req, text="rate limited")
            return httpx.Response(
                200,
                request=req,
                json={"choices": [{"message": {"content": "Worked with key two"}}]},
            )

    monkeypatch.setattr(router.httpx, "Client", FakeClient)
    result = router.call_nvidia(
        [{"role": "user", "content": "Fix my SQL query"}],
        model=router.MODELS["code"],
        api_keys=["key-one", "key-two"],
    )

    assert result == "Worked with key two"
    assert seen_auth_headers == ["Bearer key-one", "Bearer key-two"]


def test_stream_fallback_before_first_token():
    groq_client = _fake_groq_client(lambda **kwargs: _fake_groq_completion("coding"))

    def stream_nvidia_fn(messages, model, **kwargs):
        raise _http_status_error(429, "Rate limit")

    def stream_groq_fn(messages, model, max_tokens, is_vision):
        yield "Fixed "
        yield "code!"

    chunks = list(
        router.route_stream(
            [{"role": "user", "content": "Debug my async deadlock"}],
            groq_client=groq_client,
            stream_groq=stream_groq_fn,
            stream_nvidia_fn=stream_nvidia_fn,
            nvidia_keys=["nvapi-test-key"],
        )
    )
    assert chunks == ["Fixed ", "code!"]
    served = router.get_last_served_model()
    assert served is not None
    assert served["provider"] == "groq"
    assert served["model"] == router.GROQ_CHAT_MODELS[0]
    assert served["route"] == "coding"


def test_last_served_model_tracks_route_complete_and_clears():
    router.clear_last_served_model()
    assert router.get_last_served_model() is None

    groq_client = _fake_groq_client(lambda **kwargs: _fake_groq_completion("coding"))
    nvidia_mock = Mock(return_value="def ok(): return True")

    reply, _meta = router.route_complete(
        [{"role": "user", "content": "Write a Python helper"}],
        groq_client=groq_client,
        call_groq=Mock(),
        call_nvidia_fn=nvidia_mock,
        nvidia_keys=["nvapi-test-key"],
    )
    assert reply == "def ok(): return True"
    assert router.get_last_served_model() == {
        "provider": "nvidia",
        "model": router.MODELS["code"],
        "route": "coding",
    }

    router.clear_last_served_model()
    assert router.get_last_served_model() is None
