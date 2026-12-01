"""SSE streaming route tests; no network/provider calls."""
import json
from unittest.mock import Mock

import pytest

from test_chat_routes import api, png_bytes


def _parse_sse(raw_text: str):
    events = []
    for block in raw_text.strip().split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
    return events


def test_chat_stream_emits_deltas_and_done(api):
    client, handler, _ = api
    handler.generate_response_stream = Mock(
        return_value=iter([
            {"type": "delta", "text": "Hello "},
            {"type": "delta", "text": "world!"},
            {"type": "done", "reply": "Hello world!"},
        ])
    )

    response = client.post("/chat/stream?mode=neo", json={"message": "Hi", "language": "en"})
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]
    assert response.headers["cache-control"] == "no-cache"

    events = _parse_sse(response.text)
    assert [e["type"] for e in events] == ["delta", "delta", "done"]
    assert events[-1]["reply"] == "Hello world!"
    assert events[-1]["mode"] == "neo"
    assert "Neo" in events[-1]["display_name"]


def test_chat_image_stream_cleans_upload(api):
    client, handler, module = api
    handler.generate_response_stream = Mock(
        return_value=iter([
            {"type": "delta", "text": "Nice "},
            {"type": "delta", "text": "image."},
            {"type": "done", "reply": "Nice image."},
        ])
    )

    response = client.post(
        "/chat/image/stream?mode=default",
        files={"file": ("test.png", png_bytes(), "image/png")},
        data={"message": "What is this?", "language": "en"},
    )
    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events[-1]["type"] == "done"
    assert events[-1]["reply"] == "Nice image."
    assert list(module.UPLOAD_DIR.iterdir()) == []


def test_assistant_chat_stream_emits_deltas_and_done(api):
    client, handler, _ = api
    handler.is_user_rate_limited = Mock(return_value=False)
    handler.stream_llm_with_fallback = Mock(return_value=iter(["Chunk 1 ", "Chunk 2"]))

    response = client.post(
        "/assistant/chat/stream",
        json={"message": "Explain SSE", "history": []},
    )
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]

    events = _parse_sse(response.text)
    assert events == [
        {"type": "delta", "text": "Chunk 1 "},
        {"type": "delta", "text": "Chunk 2"},
        {"type": "done", "reply": "Chunk 1 Chunk 2", "mode": "assistant", "display_name": "Assistant"},
    ]
    assert handler.stream_llm_with_fallback.call_args.kwargs == {"max_output_tokens": 8192}
    handler.load_persona_memory.assert_not_called()
    handler.save_persona_memory.assert_not_called()


def test_assistant_image_stream_emits_done(api):
    client, handler, _ = api
    handler.is_user_rate_limited = Mock(return_value=False)
    handler.stream_llm_with_fallback = Mock(return_value=iter(["A PNG ", "square."]))

    response = client.post(
        "/assistant/image/stream",
        files={"file": ("sample.png", png_bytes(), "image/png")},
        data={"message": "Describe", "history": "[]"},
    )
    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events[-1] == {
        "type": "done",
        "reply": "A PNG square.",
        "mode": "assistant",
        "display_name": "Assistant",
    }


@pytest.mark.parametrize(
    "path",
    ["/chat/stream", "/chat/image/stream", "/assistant/chat/stream", "/assistant/image/stream"],
)
def test_streaming_routes_require_auth(api, path):
    client, _, _ = api
    assert client.post(path, headers={"Authorization": ""}).status_code == 401
