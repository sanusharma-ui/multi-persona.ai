"""Tool calling unit and route integration tests; no network calls."""
import json
from unittest.mock import Mock

from backend.tools import calculate, execute_tool, fetch_webpage, get_current_datetime
from test_chat_routes import api


def test_calculate_safe_math_and_blocks_unsafe_code():
    res = json.loads(calculate("sqrt(144) + 15 * 2"))
    assert res["result"] == 42.0

    bad = json.loads(calculate("__import__('os').system('echo hi')"))
    assert "error" in bad

    huge = json.loads(calculate("9 ** 9999"))
    assert "error" in huge


def test_get_current_datetime_valid_and_invalid_timezone():
    ok = json.loads(get_current_datetime("Asia/Kolkata"))
    assert ok["timezone"] == "Asia/Kolkata"
    assert "iso" in ok and "date" in ok and "time" in ok

    bad = json.loads(get_current_datetime("Mars/Olympus"))
    assert "error" in bad


def test_fetch_webpage_blocks_private_and_loopback_urls():
    for url in [
        "http://127.0.0.1:8000/health",
        "http://localhost/admin",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
    ]:
        res = json.loads(fetch_webpage(url))
        assert "error" in res


def test_execute_tool_handles_unknown_and_bad_json():
    unknown = json.loads(execute_tool("nonexistent_tool", {}))
    assert "error" in unknown

    bad_json = json.loads(execute_tool("calculate", "{not-json"))
    assert "error" in bad_json


def test_assistant_stream_forwards_tool_events(api):
    client, handler, _ = api
    handler.is_user_rate_limited = Mock(return_value=False)
    handler.stream_llm_with_tools = Mock(
        return_value=iter([
            {"type": "tool", "name": "calculate", "status": "running"},
            {"type": "delta", "text": "42"},
        ])
    )

    response = client.post(
        "/assistant/chat/stream",
        json={"message": "What is 6 * 7?", "history": []},
    )
    assert response.status_code == 200
    events = [
        json.loads(line[5:].strip())
        for block in response.text.strip().split("\n\n")
        for line in block.splitlines()
        if line.startswith("data:")
    ]
    assert events == [
        {"type": "tool", "name": "calculate", "status": "running"},
        {"type": "delta", "text": "42"},
        {"type": "done", "reply": "42", "mode": "assistant", "display_name": "Assistant"},
    ]
