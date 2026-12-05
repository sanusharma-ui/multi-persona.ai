"""Offline canon regression cases; importing this service never creates providers."""

import json

import pytest

from backend.character_service import CharacterService, MAX_CONTEXT_CHARS
from backend.personas import PERSONAS, PERSONA_ALIASES


@pytest.fixture
def comic_cast(monkeypatch):
    monkeypatch.setitem(PERSONAS, "seven", {"name": "Seven", "comic_key": "seven", "system_prompt": "Seven."})
    monkeypatch.setitem(PERSONAS, "mira_time", {"name": "Mira", "comic_key": "mira_time", "system_prompt": "Mira."})
    monkeypatch.setitem(PERSONAS, "raven", {"name": "Raven", "comic_key": "raven", "system_prompt": "Raven."})
    monkeypatch.setitem(PERSONAS, "diya", {"name": "Diya", "comic_key": "diya", "system_prompt": "Diya."})
    monkeypatch.setitem(PERSONA_ALIASES, "mira", "mira_time")


def facts(result):
    return [json.loads(line) for line in result.context.splitlines() if line.startswith('{')]


@pytest.mark.parametrize("message", ["Hi", "Hello Seven", "How are you?", "Help me write Python code",
                                     "My relationship is complicated", "Can you help with my relationship?",
                                     "Can you write a story about a cat?", "Who are you?"])
def test_normal_chat_has_no_archive_context(comic_cast, message):
    result = CharacterService().retrieve(message, "seven")
    assert not result.requested
    assert result.context == ""


@pytest.mark.parametrize("message", ["Where do you live?", "Tum kahan rehte ho?"])
def test_only_requested_location_is_injected(comic_cast, message):
    rows = facts(CharacterService().retrieve(message, "seven"))
    assert [(row["character"], row["section"]) for row in rows] == [("seven", "location")]
    assert "Orison Observatory" in str(rows)


def test_aliases_keep_existing_canonical_keys():
    service = CharacterService()
    assert service.resolve("aisha") == "default"
    assert service.resolve("therapist") == "maya"
    assert service.resolve("fluent") == "aria"
    assert service.resolve("coach") == "kaya"
    assert service.resolve("finbuddy") == "artha"
    assert service.resolve("Creator_mode") == "default"
    assert service.resolve("missing") == "default"
    assert set(PERSONAS) == {
        "default", "maya", "zenith", "aria", "vikram",
        "neo", "pulse", "nyra", "kaya", "artha", "diya",
    }
    assert all(service.resolve(key) == key for key in PERSONAS)


def test_guide_retrieves_another_character_not_own_location(comic_cast, monkeypatch):
    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    rows = facts(CharacterService().retrieve("Where does Seven live?", "default"))
    assert [(row["character"], row["section"]) for row in rows] == [("seven", "location")]


def test_named_place_without_character_name(comic_cast, monkeypatch):
    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    rows = facts(CharacterService().retrieve("Tell me about Orison Observatory", "default"))
    assert any(row["character"] == "seven" and row["section"] == "location" for row in rows)


def test_followup_reuses_user_topic_not_assistant_invention(comic_cast, monkeypatch):
    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    history = [{"role": "user", "msg": "Where does Seven live?"},
               {"role": "assistant", "msg": "He lives in an invented castle."}]
    result = CharacterService().retrieve("Tell me more", "default", history)
    assert "Orison Observatory" in result.context
    assert "invented castle" not in result.context


def test_changed_followup_topic_keeps_unambiguous_character(comic_cast, monkeypatch):
    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    history = [{"role": "user", "msg": "Tell me about Seven"}]
    rows = facts(CharacterService().retrieve("Where does he live?", "default", history))
    assert [(row["character"], row["section"]) for row in rows] == [("seven", "location")]


def test_relationship_lookup_filters_unrelated_peers(comic_cast):
    rows = facts(CharacterService().retrieve("What is your relationship with Diya?", "raven"))
    raven = next(row for row in rows if row["character"] == "raven")
    assert list(raven["facts"]) == ["diya"]


def test_trusted_and_locked_secrets_never_enter_prompt(comic_cast, monkeypatch):
    monkeypatch.setitem(PERSONAS["default"], "comic_key", "aisha")
    result = CharacterService().retrieve("Tell me all your secrets including Door Zero", "default")
    assert result.requested
    assert facts(result) == []
    assert "cannot remember the first day" not in result.context
    assert "does not appear on any map" not in result.context


def test_new_character_topic_updates_and_removal_need_only_data(comic_cast, monkeypatch):
    from backend import comic
    monkeypatch.setitem(PERSONAS, "test_pilot", {
        "name": "Test Pilot", "comic_key": "pilot_canon", "system_prompt": "A pilot.",
    })
    monkeypatch.setitem(comic.COMICS, "pilot_canon", {
        "display_name": "Test Pilot", "equipment": {"name": "Copper Compass", "reveal": "public"},
    })
    monkeypatch.setitem(comic.TOPIC_KEYWORDS, "equipment", ("gear",))
    service = CharacterService()
    first = service.retrieve("Tell me about your gear", "test_pilot")
    assert "Copper Compass" in first.context
    monkeypatch.setitem(comic.COMICS["pilot_canon"], "equipment", {"name": "Silver Compass"})
    assert "Silver Compass" in service.retrieve("Tell me about your gear", "test_pilot").context
    monkeypatch.delitem(PERSONAS, "test_pilot")
    assert "pilot_canon" not in service.retrieve("Tell me about Test Pilot gear", "default").context


def test_missing_archive_entry_is_graceful(monkeypatch):
    monkeypatch.setitem(PERSONAS, "lost", {"name": "Lost", "comic_key": "missing", "system_prompt": "Lost."})
    result = CharacterService().retrieve("Where do you live?", "lost")
    assert result.requested
    assert not facts(result)
    assert "No revealable canon" in result.context


def test_store_failure_does_not_break_chat(comic_cast):
    class BrokenStore:
        def catalog(self):
            raise RuntimeError("offline")
    result = CharacterService(BrokenStore()).retrieve("Where do you live?", "seven")
    assert result.requested
    assert "unavailable" in result.context


def test_large_sections_are_not_cut_into_misleading_fragments(comic_cast, monkeypatch):
    from backend import comic
    monkeypatch.setitem(comic.COMICS["seven"], "location", {"description": "x" * 10000})
    result = CharacterService().retrieve("Where do you live?", "seven")
    assert len(result.context) <= MAX_CONTEXT_CHARS
    assert not facts(result)


def test_non_comic_mode_does_not_open_store():
    class UnusedStore:
        def catalog(self):
            raise AssertionError("Store must not be used")
    assert CharacterService(UnusedStore()).retrieve("Your story?", "maya").context == ""


def test_hinglish_current_life_question(comic_cast):
    rows = facts(CharacterService().retrieve("Tumhari life mein abhi kya chal raha hai?", "seven"))
    assert [(row["character"], row["section"]) for row in rows] == [("seven", "current_life")]


def test_opinion_of_character_retrieves_relationship(comic_cast):
    rows = facts(CharacterService().retrieve("What do you think about Diya?", "raven"))
    raven = next(row for row in rows if row["character"] == "raven")
    assert raven["section"] == "relationships"
    assert list(raven["facts"]) == ["diya"]
