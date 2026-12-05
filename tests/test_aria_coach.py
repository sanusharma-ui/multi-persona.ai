"""Aria English Coach level adaptation, practice modes, and route wiring tests."""
from unittest.mock import Mock

from test_character_prompt_integration import handler
from test_chat_routes import api


def test_aria_prompt_adapts_by_cefr_level_and_invalidates_cache(handler):
    a1_msgs, _ = handler.build_messages(
        "I am going yesterday",
        "aria",
        aria_level="A1",
        aria_mode="free_talk",
    )
    c1_msgs, _ = handler.build_messages(
        "I am going yesterday",
        "aria",
        aria_level="C1",
        aria_mode="daily_word",
    )
    assert "USER ENGLISH LEVEL: A1" in a1_msgs[0]["content"]
    assert "ACTIVE PRACTICE MODE: Free Conversation" in a1_msgs[0]["content"]
    assert "USER ENGLISH LEVEL: C1" in c1_msgs[0]["content"]
    assert "ACTIVE PRACTICE MODE: Daily Word Challenge" in c1_msgs[0]["content"]

    handler.generate_response_impl("Hello Aria", "aria", aria_level="A1", aria_mode="free_talk")
    first_key = handler.get_cached_response.call_args.args[0]
    handler.generate_response_impl("Hello Aria", "aria", aria_level="C1", aria_mode="free_talk")
    second_key = handler.get_cached_response.call_args.args[0]
    assert first_key != second_key


def test_aria_route_forwards_valid_level_and_mode_only_for_aria(api):
    client, handler, _ = api
    res = client.post(
        "/chat?mode=aria",
        json={"message": "I am going yesterday", "aria_level": "A2", "aria_mode": "hinglish_bridge"},
    )
    assert res.status_code == 200
    assert handler.generate_response.call_args.kwargs["aria_level"] == "A2"
    assert handler.generate_response.call_args.kwargs["aria_mode"] == "hinglish_bridge"

    # Non-Aria personas do not receive aria_* kwargs
    res2 = client.post(
        "/chat?mode=neo",
        json={"message": "Hi", "aria_level": "A2", "aria_mode": "hinglish_bridge"},
    )
    assert res2.status_code == 200
    assert "aria_level" not in handler.generate_response.call_args.kwargs
