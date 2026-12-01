"""Voice transcription endpoint tests; no network calls."""
from unittest.mock import Mock

from test_chat_routes import api


def test_audio_transcribe_requires_auth(api):
    client, _, _ = api
    res = client.post(
        "/audio/transcribe",
        files={"file": ("voice.webm", b"fake-audio-bytes", "audio/webm")},
        headers={"Authorization": ""},
    )
    assert res.status_code == 401


def test_audio_transcribe_rejects_bad_format_and_empty(api):
    client, _, _ = api
    bad = client.post(
        "/audio/transcribe",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad.status_code == 400

    empty = client.post(
        "/audio/transcribe",
        files={"file": ("voice.webm", b"", "audio/webm")},
    )
    assert empty.status_code == 400


def test_audio_transcribe_returns_whisper_transcript(api):
    client, handler, _ = api
    handler.is_user_rate_limited = Mock(return_value=False)
    handler.WHISPER_MODEL = "whisper-large-v3-turbo"
    handler.transcribe_audio = Mock(return_value="Hello bhai, kya haal hai?")

    res = client.post(
        "/audio/transcribe",
        files={"file": ("voice.webm", b"webm-bytes", "audio/webm;codecs=opus")},
        data={"language": "hi"},
    )
    assert res.status_code == 200
    assert res.json() == {
        "text": "Hello bhai, kya haal hai?",
        "model": "whisper-large-v3-turbo",
    }
    handler.transcribe_audio.assert_called_once_with(
        audio_bytes=b"webm-bytes",
        filename="voice.webm",
        language="hi",
    )
