import { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react";
import { getAccessToken } from "../../lib/auth";

export default function ChatComposer({
  isAssistant,
  isAnonymousMaya = false,
  selectedPersona,
  composerError,
  setComposerError,
  storageError,
  isCouncilMode,
  setIsCouncilMode,
  voiceMode,
  setVoiceMode,
  userId,
  backendUrl,
  loading,
  isStreaming,
  regenerateLast,
  canRegenerate,
  stopResponse,
  imagePreview,
  onRemoveImage,
  handleImageUpload,
  input,
  setInput,
  sendMessage,
  currentPersonaName,
}) {
  const textareaRef = useRef(null);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speechSupported] = useState(() =>
    Boolean((navigator.mediaDevices?.getUserMedia && window.MediaRecorder) || window.SpeechRecognition || window.webkitSpeechRecognition),
  );
  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);

  const shortName = currentPersonaName ? currentPersonaName.split(" ")[0] : "Shift";

  const stopMediaStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const transcribeBlob = useCallback(async (blob) => {
    setIsTranscribing(true);
    setComposerError?.("");
    try {
      const token = await getAccessToken(userId);
      const formData = new FormData();
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      formData.append("file", blob, `voice.${ext}`);
      const res = await fetch(`${backendUrl}/audio/transcribe`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Could not transcribe audio.");
      }
      const transcript = (data.text || "").trim();
      if (!transcript) {
        setComposerError?.("No speech detected. Try speaking a bit closer to the mic.");
        return;
      }
      if (voiceMode) {
        const combined = input.trim() ? `${input.trim()} ${transcript}` : transcript;
        sendMessage(combined);
      } else {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    } catch (err) {
      setComposerError?.(err.message || "Voice transcription failed. Please retry.");
    } finally {
      setIsTranscribing(false);
    }
  }, [backendUrl, input, sendMessage, setComposerError, setInput, userId, voiceMode]);

  // Toggle voice input: prefers Groq Whisper (MediaRecorder), falls back to Web Speech API
  const toggleListening = useCallback(async () => {
    if (isTranscribing) return;

    if (isListening) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      } else {
        try { recognitionRef.current?.stop(); } catch { /* ignore */ }
      }
      setIsListening(false);
      return;
    }

    if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      try {
        setComposerError?.("");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]
          .find((type) => MediaRecorder.isTypeSupported?.(type));
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        chunksRef.current = [];

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          setIsListening(false);
          stopMediaStream();
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          chunksRef.current = [];
          if (blob.size > 0) transcribeBlob(blob);
        };
        recorder.onerror = () => {
          setIsListening(false);
          stopMediaStream();
          setComposerError?.("Microphone recording failed.");
        };

        recorderRef.current = recorder;
        recorder.start();
        setIsListening(true);
        return;
      } catch (err) {
        stopMediaStream();
        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
          setComposerError?.("Microphone access denied. Allow mic permission to use voice input.");
          return;
        }
      }
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = "en-US";
      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => setIsListening(false);
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          if (voiceMode) sendMessage(transcript);
          else setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  }, [isListening, isTranscribing, sendMessage, setComposerError, setInput, stopMediaStream, transcribeBlob, voiceMode]);

  // Clean up recorder and recognition on unmount
  useEffect(() => {
    return () => {
      try {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          recorderRef.current.onstop = null;
          recorderRef.current.stop();
        }
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      stopMediaStream();
    };
  }, [stopMediaStream]);

  // Auto-resize textarea
  useLayoutEffect(() => {
    const field = textareaRef.current;
    if (!field) return;
    const resize = () => {
      // Measure at the natural height, without an animated previous height.
      field.style.height = "auto";
      if (input) field.style.height = Math.min(field.scrollHeight, 140) + "px";
      else field.scrollTop = 0;
    };
    resize();
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      resize();
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [input]);

  const canSend = !loading && !isStreaming && (input.trim().length > 0 || Boolean(imagePreview));

  return (
    <div className="input-shell">
      {(composerError || storageError) && (
        <p className="chat-notice" role="alert">
          {composerError || storageError}
        </p>
      )}

      {/* Quick Actions Bar */}
      <div className="quick-actions">
        {!isAssistant && !isAnonymousMaya && selectedPersona !== "maya" && (
          <button
            className={`quick-btn council-toggle ${isCouncilMode ? "active" : ""}`}
            onClick={() => setIsCouncilMode((value) => !value)}
            disabled={loading || isStreaming}
            title="Ask Neo, Pulse, and Nyra for three distinct perspectives"
          >
            <span className="council-spark">✦</span>
            <span>Council {isCouncilMode ? "Active" : "Off"}</span>
          </button>
        )}

        <button
          type="button"
          className={`quick-btn ${voiceMode ? "active" : ""}`}
          onClick={() => setVoiceMode((value) => !value)}
          disabled={loading || isStreaming}
          title="Auto-send voice recordings and speak replies aloud"
        >
          <span aria-hidden="true">🎙️</span>
          <span>Voice {voiceMode ? "On" : "Off"}</span>
        </button>

        <button
          className="quick-btn"
          onClick={regenerateLast}
          disabled={loading || !canRegenerate}
          title="Regenerate last response"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
          <span>Regenerate</span>
        </button>

        {(loading || isStreaming) && (
          <button
            className="quick-btn danger stop-btn"
            onClick={stopResponse}
            title="Stop generating"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
              <rect x="4" y="4" width="16" height="16" rx="3" />
            </svg>
            <span>Stop</span>
          </button>
        )}

        <div className="composer-persona-pill" title={`Direct conversation with ${currentPersonaName}`}>
          <span className="persona-pill-dot" />
          <span>@{shortName}</span>
        </div>
      </div>

      {/* Floating Island Composer */}
      <div className={`composer ${isListening ? "listening-active" : ""}`}>
        {imagePreview && (
          <div className="preview-container">
            <img src={imagePreview} alt="Preview" className="preview-image" />
            <button
              className="remove-preview"
              onClick={onRemoveImage}
              aria-label="Remove image preview"
              title="Remove image"
            >
              ✕
            </button>
          </div>
        )}

        <div className="composer-row">
          {/* Image Upload Button */}
          {!isAnonymousMaya && (
            <label
              className={`icon-btn file-btn ${isCouncilMode ? "disabled" : ""}`}
              title={isCouncilMode ? "Turn off Council to attach an image" : "Attach image"}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handleImageUpload}
                disabled={loading || isStreaming || isCouncilMode}
                aria-label="Attach image"
              />
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </label>
          )}

          {/* Voice Input (Speech-to-Text) Button */}
          {speechSupported && !isAnonymousMaya && (
            <button
              type="button"
              className={`icon-btn mic-btn ${isListening ? "active-listening" : ""}`}
              onClick={toggleListening}
              disabled={loading || isStreaming || isTranscribing}
              title={isTranscribing ? "Transcribing…" : isListening ? "Listening... Click to stop" : "Voice input (Whisper)"}
              aria-label="Voice input"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            </button>
          )}

          {/* Text Area */}
          <textarea
            ref={textareaRef}
            aria-label={isAssistant ? "Message Assistant" : `Message ${currentPersonaName}`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) sendMessage();
              }
            }}
            placeholder={
              isTranscribing
                ? "Transcribing voice…"
                : isListening
                ? "Listening... speak now"
                : isCouncilMode
                ? "Ask the Council (Neo, Pulse & Nyra)..."
                : `Message ${shortName}...`
            }
            disabled={loading || isStreaming}
            className="input-field"
            rows={1}
          />

          {/* Clear input text button */}
          {input.length > 0 && !loading && !isStreaming && (
            <button
              type="button"
              className="clear-input-btn"
              onClick={() => setInput("")}
              aria-label="Clear input text"
              title="Clear input"
            >
              ✕
            </button>
          )}

          {/* Send Button */}
          <button
            onClick={() => sendMessage()}
            disabled={!canSend}
            className={`send-btn ${canSend ? "ready" : ""}`}
            aria-label="Send message"
            title="Send (Enter)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
      </div>

      {/* Composer Hint Footer */}
      <div className="composer-hint">
        <span className="hint-keys">
          <kbd className="kbd-badge">Enter</kbd> to send · <kbd className="kbd-badge">Shift + Enter</kbd> for new line
        </span>
        <span className="hint-feedback">
          Shifts AI · <a href="mailto:sanusharma000aaa@gmail.com?subject=Shifts%20AI%20Feedback">Feedback</a>
        </span>
      </div>
    </div>
  );
}
