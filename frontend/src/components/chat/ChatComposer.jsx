import { useEffect, useId, useLayoutEffect, useRef, useState, useCallback } from "react";
import { getAccessToken } from "../../lib/auth";
import {
  IconPlus,
  IconPaperclip,
  IconMic,
  IconSend,
  IconClose,
  IconCouncil,
  IconVolume,
  IconRefresh,
} from "../common/BrandMarks";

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
  const inputId = useId();
  const optionsMenuId = useId();
  const textareaRef = useRef(null);
  const optionsRef = useRef(null);
  const optionsTriggerRef = useRef(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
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
  const showCouncilOption = !isAssistant && !isAnonymousMaya && selectedPersona !== "maya";

  // Close composer "+" options popover on outside click or Escape
  useEffect(() => {
    if (!optionsOpen) return;
    const handlePointerDown = (event) => {
      if (!optionsRef.current?.contains(event.target)) setOptionsOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOptionsOpen(false);
        optionsTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [optionsOpen]);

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

  // Fallback auto-resize when CSS field-sizing: content is not supported
  useLayoutEffect(() => {
    const field = textareaRef.current;
    if (!field || window.CSS?.supports?.("field-sizing", "content")) return;
    const resize = () => {
      field.style.height = "auto";
      if (input) field.style.height = Math.min(field.scrollHeight, 136) + "px";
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
  const fieldLabel = isAssistant ? "Message Assistant" : `Message ${currentPersonaName}`;
  const hasAttachmentsOrModes = Boolean(imagePreview || isCouncilMode || voiceMode);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (canSend) sendMessage();
  };

  return (
    <div className="input-shell">
      {(composerError || storageError) && (
        <p className="chat-notice" role="alert">
          {composerError || storageError}
        </p>
      )}

      <form
        className={`composer ${isListening ? "listening-active" : ""}`}
        onSubmit={handleSubmit}
      >
        {hasAttachmentsOrModes && (
          <div className="composer-attachments">
            {imagePreview && (
              <div className="preview-container">
                <img src={imagePreview} alt="Attachment preview" className="preview-image" />
                <button
                  type="button"
                  className="remove-preview"
                  onClick={onRemoveImage}
                  aria-label="Remove image preview"
                >
                  <IconClose size={12} />
                </button>
              </div>
            )}

            {isCouncilMode && (
              <button
                type="button"
                className="composer-active-tag"
                onClick={() => setIsCouncilMode(false)}
                title="Council mode active — click to turn off"
              >
                <span className="composer-tag-dot" aria-hidden="true" />
                <span>Council</span>
                <IconClose size={11} />
              </button>
            )}

            {voiceMode && (
              <button
                type="button"
                className="composer-active-tag"
                onClick={() => setVoiceMode(false)}
                title="Voice mode active — click to turn off"
              >
                <span className="composer-tag-dot" aria-hidden="true" />
                <span>Voice</span>
                <IconClose size={11} />
              </button>
            )}
          </div>
        )}

        <div className="composer-row">
          {/* Left: "+" Options & Attach Menu Trigger */}
          <div className="composer-menu-anchor" ref={optionsRef}>
            <button
              ref={optionsTriggerRef}
              type="button"
              className={`icon-btn composer-plus-btn ${(isCouncilMode || voiceMode || imagePreview) ? "has-active" : ""}`}
              onClick={() => setOptionsOpen((prev) => !prev)}
              aria-expanded={optionsOpen}
              aria-controls={optionsMenuId}
              aria-label="Chat options and tools"
              title="Attach and options"
            >
              <IconPlus size={20} />
            </button>

            {optionsOpen && (
              <div
                id={optionsMenuId}
                className="composer-options-popover"
                role="region"
                aria-label="Message options"
              >
                {!isAnonymousMaya && (
                  <label
                    className={`composer-option-item file-option ${isCouncilMode ? "disabled" : ""}`}
                    title={isCouncilMode ? "Turn off Council to attach an image" : "Attach image"}
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      onChange={(event) => {
                        handleImageUpload(event);
                        setOptionsOpen(false);
                      }}
                      disabled={loading || isStreaming || isCouncilMode}
                      aria-label="Attach image"
                    />
                    <IconPaperclip size={18} />
                    <span className="composer-option-copy">
                      <strong>Attach image</strong>
                      <small>{isCouncilMode ? "Unavailable in Council mode" : "JPEG, PNG, GIF or WebP"}</small>
                    </span>
                  </label>
                )}

                {showCouncilOption && (
                  <button
                    type="button"
                    className={`composer-option-item ${isCouncilMode ? "active" : ""}`}
                    onClick={() => {
                      setIsCouncilMode((value) => !value);
                      setOptionsOpen(false);
                    }}
                    disabled={loading || isStreaming}
                    aria-pressed={isCouncilMode}
                  >
                    <IconCouncil size={18} />
                    <span className="composer-option-copy">
                      <strong>Council mode</strong>
                      <small>Three perspectives: Neo, Pulse &amp; Nyra</small>
                    </span>
                    <span className="composer-option-state">{isCouncilMode ? "On" : "Off"}</span>
                  </button>
                )}

                <button
                  type="button"
                  className={`composer-option-item ${voiceMode ? "active" : ""}`}
                  onClick={() => {
                    setVoiceMode((value) => !value);
                    setOptionsOpen(false);
                  }}
                  disabled={loading || isStreaming}
                  aria-pressed={voiceMode}
                >
                  <IconVolume size={18} />
                  <span className="composer-option-copy">
                    <strong>Voice mode</strong>
                    <small>Auto-send recordings &amp; read replies aloud</small>
                  </span>
                  <span className="composer-option-state">{voiceMode ? "On" : "Off"}</span>
                </button>

                <button
                  type="button"
                  className="composer-option-item"
                  onClick={() => {
                    setOptionsOpen(false);
                    regenerateLast();
                  }}
                  disabled={loading || !canRegenerate}
                >
                  <IconRefresh size={17} />
                  <span className="composer-option-copy">
                    <strong>Regenerate</strong>
                    <small>Ask for another response</small>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Center: Auto-growing Textarea */}
          <label htmlFor={inputId} className="visually-hidden">
            {fieldLabel}
          </label>
          <textarea
            id={inputId}
            ref={textareaRef}
            aria-label={fieldLabel}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                if (canSend) sendMessage();
              }
            }}
            placeholder={
              isTranscribing
                ? "Transcribing voice…"
                : isListening
                ? "Listening… speak now"
                : isCouncilMode
                ? "Ask Neo, Pulse & Nyra…"
                : `Reply to ${shortName}…`
            }
            disabled={loading || isStreaming}
            className="input-field"
            rows={1}
          />

          {/* Right: Inline Clear, Mic & Send/Stop */}
          <div className="composer-tools-right">
            {input.length > 0 && !loading && !isStreaming && (
              <button
                type="button"
                className="icon-btn clear-input-btn"
                onClick={() => setInput("")}
                aria-label="Clear input text"
                title="Clear input"
              >
                <IconClose size={18} />
              </button>
            )}

            {speechSupported && !isAnonymousMaya && (
              <button
                type="button"
                className={`icon-btn mic-btn ${isListening ? "active-listening" : ""}`}
                onClick={toggleListening}
                disabled={loading || isStreaming || isTranscribing}
                title={isTranscribing ? "Transcribing…" : isListening ? "Listening… Click to stop" : "Voice input"}
                aria-label="Voice input"
              >
                <IconMic size={20} />
              </button>
            )}

            {(loading || isStreaming) ? (
              <button
                type="button"
                className="stop-btn"
                onClick={stopResponse}
                aria-label="Stop generating"
                title="Stop generating"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className={`send-btn ${canSend ? "ready" : ""}`}
                aria-label="Send message"
                title="Send message"
              >
                <IconSend size={20} />
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Desktop-only keyboard shortcut hint */}
      <div className="composer-hint">
        <span className="hint-keys">
          <kbd className="kbd-badge">Enter</kbd> to send · <kbd className="kbd-badge">Shift + Enter</kbd> for new line
        </span>
      </div>
    </div>
  );
}
