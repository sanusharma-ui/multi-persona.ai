"""Maya therapy safety, India helpline crisis detection, and anonymous mode tests."""
import json
from unittest.mock import Mock

import pytest

from backend.safety_engine import (
    INDIA_HELPLINES,
    assess_crisis,
    enforce_maya_medical_boundary,
)
from test_chat_routes import api


@pytest.mark.parametrize(
    "text,expected_category",
    [
        ("I want to kill myself today", "suicide_emergency"),
        ("I am cutting myself and have no reason to live", "suicide"),
        ("Mujhe marne ka mann kar raha hai, jeene ka mann nahi", "suicide"),
        ("He beats me at home and I am not safe at home", "abuse"),
    ],
)
def test_crisis_detection_returns_verified_india_helplines(text, expected_category):
    result = assess_crisis(text)
    assert result is not None
    assert result["category"] == expected_category
    assert "main ai hoon, licensed therapist" in result["reply"].lower()
    assert "14416" in result["reply"]
    assert "91529 87821" in result["reply"]
    assert "9999 666 555" in result["reply"]
    assert result["helplines"] == INDIA_HELPLINES


@pytest.mark.parametrize(
    "unsafe_reply",
    [
        "I diagnose you with major depressive disorder.",
        "You should start taking sertraline 50 mg daily before bed.",
    ],
)
def test_maya_medical_boundary_blocks_diagnosis_and_medication(unsafe_reply):
    safe = enforce_maya_medical_boundary(unsafe_reply)
    assert "Main AI hoon, licensed therapist ya doctor nahi" in safe
    assert "sertraline" not in safe.lower()
    assert "diagnose you" not in safe.lower()


def test_anonymous_maya_chat_requires_no_login_and_writes_no_memory(api):
    client, handler, _ = api
    handler.generate_maya_anonymous_response = Mock(
        return_value={
            "reply": "Main sun rahi hoon. Batao kya chal raha hai? 🤍",
            "mode": "maya",
            "display_name": "Maya (Therapist) 🤍",
            "anonymous": True,
            "crisis": False,
            "helplines": [],
        }
    )

    res = client.post(
        "/maya/anonymous/chat",
        json={"message": "Aaj bahut stressed feel ho raha hai", "history": []},
        headers={"Authorization": ""},
    )
    assert res.status_code == 200
    assert res.json()["anonymous"] is True
    assert res.json()["mode"] == "maya"
    handler.load_persona_memory.assert_not_called()
    handler.save_persona_memory.assert_not_called()

    # Standard /chat must still enforce authentication
    assert client.post("/chat", json={"message": "Hi"}, headers={"Authorization": ""}).status_code == 401


def test_anonymous_maya_stream_crisis_stops_llm_and_returns_helplines(api, monkeypatch):
    import importlib.util
    from pathlib import Path
    import dotenv
    import groq

    client, handler, _ = api
    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-test-placeholder")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("REDIS_URL", raising=False)
    spec = importlib.util.spec_from_file_location(
        "backend._test_maya_handler", Path(__file__).parents[1] / "backend" / "groq_handler.py",
    )
    real_handler = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(real_handler)

    # Wire real stateless Maya stream on the stubbed handler module with mocked LLM
    handler.generate_maya_anonymous_stream = real_handler.generate_maya_anonymous_stream
    real_handler.stream_llm_with_fallback = Mock(side_effect=AssertionError("LLM must not run on crisis"))

    res = client.post(
        "/maya/anonymous/chat/stream",
        json={"message": "I want to hurt myself", "history": []},
        headers={"Authorization": ""},
    )
    assert res.status_code == 200
    events = [
        json.loads(line[5:].strip())
        for block in res.text.strip().split("\n\n")
        for line in block.splitlines()
        if line.startswith("data:")
    ]
    done = events[-1]
    assert done["type"] == "done"
    assert done["crisis"] is True
    assert any(h["number"] == "14416" for h in done["helplines"])
    assert "14416" in done["reply"]
