import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import MarkdownMessage from "./MarkdownMessage";
import EmptyHeroState from "./EmptyHeroState";
import { PERSONA_BLURBS, personaAvatars, fallbackPersonaList } from "../../data/shifts";
import { MAYA_DISCLAIMER } from "../../data/mayaWellness";
import MayaCrisisCard from "../maya/MayaCrisisCard";
import { downloadCodeFile, downloadCodeZip, extractCodeFiles } from "../../lib/codeDownload";
import { speakText } from "../../lib/speech";
import { ShiftAvatar, IconCouncil } from "../common/BrandMarks";

function UserMessageItem({ message }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (message.content && navigator.clipboard) {
      navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <article className="message-row user">
      <div className="bubble user">
        {message.image && (
          <img src={message.image} alt="Uploaded preview" className="uploaded-image" loading="lazy" />
        )}
        <div className="user-text">{message.content}</div>
        <div className="user-bubble-footer">
          <span className="message-time">{message.timestamp}</span>
          <button
            className={`user-copy-btn ${copied ? "copied" : ""}`}
            onClick={handleCopy}
            title={copied ? "Copied" : "Copy prompt"}
            aria-label="Copy prompt"
          >
            {copied ? (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            ) : (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

function AssistantMessageItem({ message, avatar, name, isAssistant, loading, retryMessage, onOpenMayaTools }) {
  const [copied, setCopied] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [reaction, setReaction] = useState(null);

  useEffect(() => {
    return () => {
      if (isPlaying && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isPlaying]);

  const handleCopy = () => {
    if (message.content && navigator.clipboard) {
      navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const toggleListen = () => {
    if (!("speechSynthesis" in window)) return;
    if (isPlaying) {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
    } else {
      speakText(
        message.content,
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    }
  };

  const canShowActions = !message.pending && !message.isTyping && Boolean(message.content);
  const canPackCode = canShowActions && (isAssistant || message.persona === "neo");
  const codeFiles = useMemo(
    () => (canPackCode ? extractCodeFiles(message.content) : []),
    [canPackCode, message.content],
  );

  return (
    <article className={`message-row assistant ${message.council ? "council-reply" : ""}`}>
      <div className="assistant-message-content">
        <div className="assistant-header">
          <div className="assistant-avatar" aria-hidden="true">
            <ShiftAvatar
              personaKey={message.persona || (isAssistant ? "assistant" : "default")}
              isAssistant={isAssistant}
              fallbackEmoji={avatar}
              size="sm"
            />
          </div>
          <span className="assistant-name">{name}</span>
          <span className={`reply-kind ${message.council ? "council-badge" : ""}`}>
            {message.isTyping ? "Writing" : message.council ? "Council" : isAssistant ? "Assistant" : "Shift"}
          </span>
          {!message.pending && !message.isTyping && (
            <span className="message-time">{message.stopped ? "Stopped · " : ""}{message.timestamp}</span>
          )}
        </div>

        <div className="assistant-body">
          {message.image && (
            <img src={message.image} alt="Uploaded preview" className="uploaded-image" loading="lazy" />
          )}

          {message.pending ? (
            <div className="thinking-indicator" role="status" aria-live="polite" aria-label={`${name} is thinking`}>
              <span className="thinking-label">{message.content || "Thinking..."}</span>
              <span className="typing-dots" aria-hidden="true">
                <span /><span /><span />
              </span>
            </div>
          ) : message.isTyping ? (
            <div className="streaming-text" aria-label="Response is being written">
              {message.content}
              <span className="streaming-cursor" aria-hidden="true" />
            </div>
          ) : (
            <>
              <MarkdownMessage message={message.content} />
              {codeFiles.length > 0 && (
                <div className="code-pack-bar" role="region" aria-label="Downloadable code files">
                  <div className="code-pack-head">
                    <span className="code-pack-title">
                      📦 {codeFiles.length === 1 ? "Downloadable File Ready" : `${codeFiles.length} Files Packed & Ready`}
                    </span>
                    <button
                      type="button"
                      className="code-pack-zip-btn"
                      onClick={() => downloadCodeZip(codeFiles, codeFiles.length === 1 ? `${codeFiles[0].filename}.zip` : "shifts-code-pack.zip")}
                    >
                      ⬇ Download ZIP
                    </button>
                  </div>
                  <div className="code-pack-files">
                    {codeFiles.map((file) => (
                      <button
                        key={file.filename}
                        type="button"
                        className="code-pack-file-btn"
                        onClick={() => downloadCodeFile(file)}
                        title={`Download ${file.filename}`}
                      >
                        <span>⬇</span>
                        <span>{file.filename}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {message.crisis && (
                <MayaCrisisCard
                  helplines={message.helplines}
                  onOpenBreathing={onOpenMayaTools ? () => onOpenMayaTools("breathe") : undefined}
                />
              )}
            </>
          )}

          {/* Interactive Message Actions Bar */}
          {canShowActions && (
            <div className="message-actions-bar" role="toolbar" aria-label="Response actions">
              {/* Copy */}
              <button
                className={`action-pill ${copied ? "active" : ""}`}
                onClick={handleCopy}
                title={copied ? "Copied to clipboard!" : "Copy response"}
                aria-label="Copy response"
              >
                {copied ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    <span>Copy</span>
                  </>
                )}
              </button>

              {/* Read Aloud TTS */}
              <button
                className={`action-pill ${isPlaying ? "playing" : ""}`}
                onClick={toggleListen}
                title={isPlaying ? "Stop audio playback" : "Listen to response"}
                aria-label={isPlaying ? "Stop reading" : "Read aloud"}
              >
                {isPlaying ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                    <span>Listen</span>
                  </>
                )}
              </button>

              {/* Reaction */}
              <button
                className={`action-pill icon-only ${reaction === "like" ? "liked" : ""}`}
                onClick={() => setReaction((prev) => (prev === "like" ? null : "like"))}
                title={reaction === "like" ? "Liked" : "Helpful response"}
                aria-label="Like response"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill={reaction === "like" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
                </svg>
              </button>

              {/* Retry */}
              {message.request && (
                <button
                  className="action-pill icon-only"
                  disabled={loading}
                  onClick={() => retryMessage(message)}
                  title="Retry response"
                  aria-label="Retry response"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                </button>
              )}

              {/* Served Model Badge */}
              {message.model && (
                <span
                  className="model-badge"
                  title={[
                    message.provider ? message.provider.toUpperCase() : "",
                    message.model,
                    message.route ? `(${message.route})` : "",
                  ].filter(Boolean).join(" · ")}
                  aria-label={`Generated by ${message.model}`}
                >
                  <span className="model-badge-dot" aria-hidden="true" />
                  <span className="model-badge-name">
                    {String(message.model).split("/").pop()}
                  </span>
                </span>
              )}
            </div>
          )}

          {message.failed && message.request && (
            <button className="quick-btn retry-response" disabled={loading} onClick={() => retryMessage(message)}>
              Retry response
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function ChatMessages({
  isAssistant,
  isAnonymousMaya = false,
  messages,
  conversationId,
  selectedPersona,
  currentAvatar,
  currentPersonaName,
  personaList,
  coldStart,
  loading,
  onExplore,
  chooseShift,
  onOpenMayaTools,
  onOpenAriaTools,
  ariaState,
  sendMessage,
  retryMessage,
}) {
  const scrollRef = useRef(null);
  const followLatest = useRef(true);
  const previousConversation = useRef(conversationId);

  useEffect(() => {
    if (previousConversation.current !== conversationId) {
      followLatest.current = true;
      previousConversation.current = conversationId;
    }
    const viewport = scrollRef.current;
    if (viewport && followLatest.current) viewport.scrollTop = viewport.scrollHeight;
  }, [messages, conversationId]);

  return (
    <main className="main">
      <section
        className="chat-messages"
        ref={scrollRef}
        aria-label="Conversation"
        onScroll={(event) => {
          const el = event.currentTarget;
          followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
      >
        {selectedPersona === "maya" && (
          <div className="maya-disclaimer-bar" role="note">
            <div className="maya-disclaimer-copy">
              <span aria-hidden="true">🤍</span>
              <span>{MAYA_DISCLAIMER}</span>
            </div>
            {onOpenMayaTools && (
              <div className="maya-disclaimer-actions">
                <button type="button" className="maya-soft-btn" onClick={() => onOpenMayaTools("breathe")}>
                  🌿 Wellness Tools
                </button>
                <button type="button" className="maya-soft-btn" onClick={() => onOpenMayaTools("help")}>
                  📞 Helplines
                </button>
              </div>
            )}
          </div>
        )}

        {selectedPersona === "aria" && onOpenAriaTools && (
          <div className="maya-disclaimer-bar" role="note">
            <div className="maya-disclaimer-copy">
              <span aria-hidden="true">🗣️</span>
              <span>
                {ariaState?.level
                  ? `Level ${ariaState.level} active · Free conversation (no mid-talk interruption, corrections at the end)`
                  : "Take a quick 1-minute A1–C1 Level Test so Aria matches your English level."}
              </span>
            </div>
            <div className="maya-disclaimer-actions">
              <button type="button" className="maya-soft-btn" onClick={() => onOpenAriaTools("level")}>
                {ariaState?.level ? `🎯 Level ${ariaState.level}` : "🎯 Level Test"}
              </button>
              <button type="button" className="maya-soft-btn" onClick={() => onOpenAriaTools("word")}>
                ✨ Daily Word
              </button>
              <button type="button" className="maya-soft-btn" onClick={() => onOpenAriaTools("bridge")}>
                🌉 Hinglish Bridge
              </button>
            </div>
          </div>
        )}

        {Boolean(messages.length && PERSONA_BLURBS[selectedPersona] && !isAnonymousMaya) && (
          <div className="persona-banner">
            <span className="banner-dot" />
            <span>{PERSONA_BLURBS[selectedPersona]}</span>
            <button onClick={onExplore}>Switch Shift</button>
          </div>
        )}

        {coldStart && (
          <div className="cold-start" role="status">
            <div className="spinner" />
            Getting your response ready. The first reply may take a little longer.
          </div>
        )}

        {!messages.length && (
          <EmptyHeroState
            isAssistant={isAssistant}
            isAnonymousMaya={isAnonymousMaya}
            selectedPersona={selectedPersona}
            currentAvatar={currentAvatar}
            currentPersonaName={currentPersonaName}
            personaList={personaList}
            onExplore={onExplore}
            chooseShift={chooseShift}
            onOpenMayaTools={onOpenMayaTools}
            onOpenAriaTools={onOpenAriaTools}
            ariaState={ariaState}
            sendMessage={sendMessage}
          />
        )}

        {messages.map((message, index) => {
          const avatar = personaAvatars[message.persona] || currentAvatar;
          const name = personaList[message.persona] || fallbackPersonaList[message.persona] || currentPersonaName;

          return (
            <Fragment key={message.id || `${message.role}-${index}`}>
              {/* Council Divider */}
              {message.council && !messages[index - 1]?.council && (
                <div className="council-divider-wrap" role="separator" aria-label="Council of Perspectives">
                  <div className="council-divider-line" />
                  <div className="council-divider">
                    <IconCouncil size={14} />
                    <span className="council-title">Council</span>
                    <span className="council-badge">3 perspectives</span>
                  </div>
                  <div className="council-divider-line" />
                </div>
              )}

              {message.role === "assistant" ? (
                <AssistantMessageItem
                  message={message}
                  avatar={avatar}
                  name={name}
                  isAssistant={isAssistant}
                  loading={loading}
                  retryMessage={retryMessage}
                  onOpenMayaTools={onOpenMayaTools}
                />
              ) : (
                <UserMessageItem message={message} />
              )}
            </Fragment>
          );
        })}
      </section>
    </main>
  );
}
