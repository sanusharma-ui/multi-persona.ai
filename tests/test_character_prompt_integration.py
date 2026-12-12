"""Exercise real prompt/generation code with offline providers and isolated memory."""

import importlib.util
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest


@pytest.fixture
def handler(monkeypatch, tmp_path):
    import dotenv
    import groq

    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-test-placeholder")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("REDIS_URL", raising=False)
    spec = importlib.util.spec_from_file_location(
        "backend._test_groq_handler", Path(__file__).parents[1] / "backend" / "groq_handler.py",
    )
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    module.load_persona_memory = Mock(return_value={"user": {}, "conversations": []})
    module.save_persona_memory = Mock()
    module.get_memory_path = Mock(return_value=str(tmp_path / "memory.json"))
    module.emotion_engine = Mock()
    module.emotion_engine.get_injected_prompt.return_value = "Neutral delivery."
    module.emotion_engine.get_cache_signature.return_value = "neutral"
    module.is_user_rate_limited = Mock(return_value=False)
    module.real_router = module.call_llm_with_fallback
    module.call_llm_with_fallback = Mock(return_value="Grounded test reply.")
    module.fetch_knowledge_context = Mock(return_value={"found": False, "kb_sig": "none"})
    module.get_cached_response = Mock(return_value=None)
    module.set_cached_response = Mock()
    return module


@pytest.fixture
def comic_cast(monkeypatch):
    from backend.personas import PERSONAS, PERSONA_ALIASES

    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    monkeypatch.setitem(PERSONAS, "seven", {"name": "Seven", "comic_key": "seven", "system_prompt": "Seven."})
    monkeypatch.setitem(PERSONAS, "mira_time", {"name": "Mira", "comic_key": "mira_time", "system_prompt": "Mira."})
    monkeypatch.setitem(PERSONA_ALIASES, "mira", "mira_time")


def test_prompt_keeps_identity_and_only_requested_lore(handler, comic_cast):
    normal, _ = handler.build_messages("Hi", "seven")
    assert "COMIC CANON:" not in normal[0]["content"]
    assert "CHARACTER SOUL" not in normal[0]["content"]
    lore, _ = handler.build_messages("Where do you live?", "seven")
    system = lore[0]["content"]
    assert system.startswith(handler.characters.persona("seven")["system_prompt"])
    assert "Orison Observatory" in system
    assert '"section": "location"' in system
    assert '"section": "story_arc"' not in system


def test_aisha_prompt_requires_structured_markdown_for_options_and_code(handler):
    messages, _ = handler.build_messages("List the Shifts and show a code example.", "default")
    system = messages[0]["content"]

    assert "use a Markdown table with one item per row" in system
    assert "Never compress multiple options into one paragraph" in system
    assert "fenced block with the correct language" in system
    assert "label the fence with its filename" in system


def test_alias_uses_canonical_memory_and_lore(handler, comic_cast):
    messages, _ = handler.build_messages("Where do you live?", "mira", user_id="reader")
    handler.load_persona_memory.assert_called_once_with("mira_time", user_id="reader")
    assert '"character": "mira_time"' in messages[0]["content"]


def test_lore_bypasses_web_but_general_knowledge_does_not(handler, comic_cast):
    handler.generate_response_impl("Where does Seven live?", "default")
    handler.fetch_knowledge_context.assert_not_called()
    messages = handler.call_llm_with_fallback.call_args.args[0]
    assert "Orison Observatory" in messages[0]["content"]
    handler.generate_response_impl("What is photosynthesis?", "default")
    handler.fetch_knowledge_context.assert_called_once_with("What is photosynthesis?")


def test_changed_lore_invalidates_response_cache(handler, comic_cast, monkeypatch):
    from backend import comic

    # Keep conversation/emotion fixed so only the changed canon can alter the key.
    handler.load_persona_memory.side_effect = lambda *args, **kwargs: {"user": {}, "conversations": []}
    handler.generate_response_impl("Where do you live?", "seven")
    first_key = handler.get_cached_response.call_args.args[0]
    monkeypatch.setitem(comic.COMICS["seven"], "location", {"name": "Updated Observatory", "reveal": "public"})
    handler.generate_response_impl("Where do you live?", "seven")
    second_key = handler.get_cached_response.call_args.args[0]
    assert first_key != second_key
    assert "Updated Observatory" in handler.call_llm_with_fallback.call_args.args[0][0]["content"]


def test_assistant_budget_survives_text_and_image_fallback(handler, monkeypatch):
    monkeypatch.setattr(handler, "MODEL_PRIORITY", ["test-model"])
    handler.safe_groq_call = Mock(side_effect=RuntimeError("unavailable"))
    handler.safe_gemini_call = Mock(return_value="text fallback")
    messages = [{"role": "user", "content": "hello"}]
    assert handler.real_router(messages, max_output_tokens=8192) == "text fallback"
    assert handler.safe_groq_call.call_args.kwargs == {"max_output_tokens": 8192}
    assert handler.safe_gemini_call.call_args.kwargs == {"max_output_tokens": 8192}
    handler.real_router(messages)
    assert handler.safe_groq_call.call_args.kwargs == {}
    assert handler.safe_gemini_call.call_args.kwargs == {}
    handler.safe_gemini_image_call = Mock(side_effect=RuntimeError("unavailable"))
    handler.safe_groq_image_call = Mock(return_value="image fallback")
    images = [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,test"}}]}]
    assert handler.real_router(images, max_output_tokens=8192) == "image fallback"
    assert handler.safe_groq_image_call.call_args.kwargs == {"max_output_tokens": 8192}


def test_provider_defaults_and_assistant_token_override(handler):
    handler.groq_client.chat.completions.create.return_value.choices = [Mock(message=Mock(content="Hello"))]
    handler.safe_groq_call(handler.groq_client, [], "test-model")
    assert handler.groq_client.chat.completions.create.call_args.kwargs["max_tokens"] == 3500
    handler.safe_groq_call(handler.groq_client, [], "test-model", max_output_tokens=8192)
    assert handler.groq_client.chat.completions.create.call_args.kwargs["max_tokens"] == 8192


def test_text_fallback_uses_requested_order(handler):
    expected = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
    assert handler.MODEL_PRIORITY == expected
    handler.safe_groq_call = Mock(side_effect=[RuntimeError("429"), RuntimeError("unavailable"), "reply"])
    assert handler.real_router([{"role": "user", "content": "hello"}]) == "reply"
    assert [call.args[2] for call in handler.safe_groq_call.call_args_list] == expected


def test_stream_fallback_and_partial_response(handler):
    attempted = []

    def stream(client, messages, model, **kwargs):
        attempted.append(model)
        if len(attempted) < 3:
            raise RuntimeError("unavailable")
        yield "reply"

    handler.stream_groq_call = stream
    assert list(handler.stream_llm_with_fallback([{"role": "user", "content": "hello"}])) == ["reply"]
    assert attempted == handler.MODEL_PRIORITY

    def interrupted(client, messages, model, **kwargs):
        yield "partial"
        raise RuntimeError("interrupted")

    handler.stream_groq_call = Mock(side_effect=interrupted)
    with pytest.raises(RuntimeError, match="interrupted"):
        list(handler.stream_llm_with_fallback([{"role": "user", "content": "hello"}]))
    assert handler.stream_groq_call.call_count == 1


@pytest.mark.parametrize("streaming", [False, True])
def test_tool_requests_fall_back_in_order(handler, streaming):
    message = Mock(content="reply", tool_calls=[])
    delta = Mock(content="reply", tool_calls=[])
    result = iter([Mock(choices=[Mock(delta=delta)])]) if streaming else Mock(choices=[Mock(message=message)])
    create = handler.groq_client.chat.completions.create
    create.side_effect = [RuntimeError("429"), RuntimeError("unavailable"), result]
    messages = [{"role": "user", "content": "hello"}]
    if streaming:
        assert list(handler.stream_llm_with_tools(messages)) == [{"type": "delta", "text": "reply"}]
    else:
        assert handler.call_llm_with_tools(messages) == "reply"
    assert [call.kwargs["model"] for call in create.call_args_list] == handler.MODEL_PRIORITY
