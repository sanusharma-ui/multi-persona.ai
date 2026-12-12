"""Offline checks for local protection and shared-store failure behavior."""

import importlib.util
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest


@pytest.fixture
def handler(monkeypatch):
    import dotenv
    import groq

    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-placeholder")
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.delenv("SHIFTS_REQUIRE_REDIS", raising=False)
    spec = importlib.util.spec_from_file_location("backend._test_reliability", Path(__file__).parents[1] / "backend" / "groq_handler.py")
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    return module


def test_local_rate_limit_remains_active_without_redis(handler):
    assert handler.is_user_rate_limited("test-client", limit=2) is False
    assert handler.is_user_rate_limited("test-client", limit=2) is False
    assert handler.is_user_rate_limited("test-client", limit=2) is True
    assert handler.is_user_rate_limited("other-client", limit=2) is False


def test_required_redis_fails_closed_on_runtime_error(handler):
    handler.REQUIRE_SHARED_REDIS = True
    handler.REDIS_AVAILABLE = True
    handler.r = Mock()
    handler.r.incr.side_effect = ConnectionError("down")
    assert handler.is_user_rate_limited("test-client") is True
    handler.r.get.side_effect = ConnectionError("down")
    with pytest.raises(RuntimeError, match="Shared persona memory"):
        handler.load_persona_memory("neo", "user")


def test_required_redis_rejects_startup_without_connection(monkeypatch):
    import dotenv
    import groq

    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setattr(groq, "Groq", Mock())
    monkeypatch.setenv("GROQ_API_KEY", "offline-placeholder")
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.setenv("SHIFTS_REQUIRE_REDIS", "true")
    spec = importlib.util.spec_from_file_location("backend._test_redis_required", Path(__file__).parents[1] / "backend" / "groq_handler.py")
    module = importlib.util.module_from_spec(spec)
    with pytest.raises(RuntimeError, match="Shared Redis is required"):
        spec.loader.exec_module(module)
