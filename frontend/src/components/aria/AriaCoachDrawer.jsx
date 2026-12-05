import { useEffect, useMemo, useRef, useState } from "react";
import {
  ARIA_LEVEL_TEST,
  CEFR_LEVELS,
  FREE_TALK_TOPICS,
  HINGLISH_BRIDGE_IDEAS,
  getDailyWord,
  scoreToCefr,
} from "../../data/ariaCoach";

export default function AriaCoachDrawer({
  ariaState,
  onUpdateAriaState,
  initialTab = "level",
  onSendToAria,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [tab, setTab] = useState(initialTab);

  // Level test state
  const [answers, setAnswers] = useState({});
  const [testDone, setTestDone] = useState(false);

  // Daily word challenge state
  const [wordOffset, setWordOffset] = useState(0);
  const [wordSentence, setWordSentence] = useState("");
  const dailyWord = useMemo(() => getDailyWord(wordOffset), [wordOffset]);

  // Hinglish bridge state
  const [stuckPhrase, setStuckPhrase] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const allAnswered = ARIA_LEVEL_TEST.every((q) => typeof answers[q.id] === "number");

  const submitLevelTest = (e) => {
    e.preventDefault();
    if (!allAnswered) return;
    const score = ARIA_LEVEL_TEST.reduce(
      (sum, q) => sum + (answers[q.id] === q.answer ? 1 : 0),
      0,
    );
    const level = scoreToCefr(score);
    onUpdateAriaState((prev) => ({ ...prev, level, testScore: score }));
    setTestDone(true);
  };

  const setManualLevel = (code) => {
    onUpdateAriaState((prev) => ({ ...prev, level: code }));
  };

  const sendWordChallenge = (e) => {
    e.preventDefault();
    if (!wordSentence.trim()) return;
    onUpdateAriaState((prev) => ({
      ...prev,
      mode: "daily_word",
      completedWords: Array.from(new Set([...(prev.completedWords || []), dailyWord.word])).slice(-30),
    }));
    const msg = `Daily Word Challenge ("${dailyWord.word}"): ${wordSentence.trim()}`;
    onSendToAria?.(msg, "daily_word");
    setWordSentence("");
    onClose();
  };

  const sendHinglishBridge = (e) => {
    e.preventDefault();
    if (!stuckPhrase.trim()) return;
    onUpdateAriaState((prev) => ({ ...prev, mode: "hinglish_bridge" }));
    const msg = `Hinglish bridge: Mujhe samjhao aur natural English mein bolna sikhayo — "${stuckPhrase.trim()}"`;
    onSendToAria?.(msg, "hinglish_bridge");
    setStuckPhrase("");
    onClose();
  };

  const activeLevel = ariaState?.level || "B1";

  return (
    <dialog
      ref={dialogRef}
      className="maya-drawer"
      aria-labelledby="aria-coach-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="maya-drawer-head">
        <div>
          <span className="maya-drawer-eyebrow">ARIA ENGLISH COACH · LEVEL {ariaState?.level || "NOT SET (B1)"}</span>
          <h2 id="aria-coach-title">Fluent English &amp; Practice Hub</h2>
          <p className="maya-drawer-disclaimer">
            Free conversation bina beech mein toke — corrections end mein (&ldquo;Tumne likha → Sahi + Kyun&rdquo;).
          </p>
        </div>
        <button type="button" className="maya-close-btn" onClick={onClose} aria-label="Close English Coach">
          ×
        </button>
      </div>

      <div className="maya-tabs" role="tablist" aria-label="Aria English tools">
        {[
          ["level", "🎯 Level Test (A1–C1)"],
          ["word", "✨ Daily Word"],
          ["bridge", "🌉 Hinglish Bridge"],
          ["talk", "💬 Free Talk"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`maya-tab-btn ${tab === id ? "active" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="maya-drawer-body">
        {tab === "level" && (
          <div className="maya-section-grid">
            <form className="maya-panel" onSubmit={submitLevelTest}>
              <h3>5-Question Level Check (A1 → C1)</h3>
              <p className="maya-muted">
                Is test ke hisaab se Aria apni English simple (A1) ya advanced (C1) rakhegi.
              </p>

              {ARIA_LEVEL_TEST.map((q, idx) => (
                <div key={q.id} className="aria-quiz-item">
                  <strong>{idx + 1}. {q.question}</strong>
                  <div className="aria-quiz-options">
                    {q.options.map((opt, optIdx) => {
                      const picked = answers[q.id] === optIdx;
                      return (
                        <label key={opt} className={`maya-check-item ${picked ? "aria-picked" : ""}`}>
                          <input
                            type="radio"
                            name={`aria-q-${q.id}`}
                            checked={picked}
                            onChange={() => {
                              setTestDone(false);
                              setAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                            }}
                          />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="maya-row-actions">
                <button type="submit" className="maya-primary-btn" disabled={!allAnswered}>
                  Check My Level
                </button>
                {testDone && ariaState?.level && (
                  <span className="maya-pill-tag">
                    Result: {ariaState.level} ({CEFR_LEVELS[ariaState.level]?.label}) · {ariaState.testScore}/5
                  </span>
                )}
              </div>
            </form>

            <section className="maya-panel">
              <h3>Current Level: {ariaState?.level ? `${ariaState.level} (${CEFR_LEVELS[ariaState.level]?.label})` : "Default (B1)"}</h3>
              <p className="maya-muted">Chahe toh manually apna level choose karein:</p>
              <div className="aria-level-grid">
                {Object.values(CEFR_LEVELS).map((lvl) => (
                  <button
                    key={lvl.code}
                    type="button"
                    className={`aria-level-chip ${activeLevel === lvl.code ? "active" : ""}`}
                    onClick={() => setManualLevel(lvl.code)}
                  >
                    <strong>{lvl.code} · {lvl.label}</strong>
                    <small>{lvl.desc}</small>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="maya-soft-btn"
                onClick={() => {
                  onUpdateAriaState((prev) => ({ ...prev, level: activeLevel, mode: "free_talk" }));
                  onSendToAria?.(
                    `Hi Aria! My English level is ${activeLevel}. Let's start a natural free conversation at my level and give corrections at the end.`,
                    "free_talk",
                  );
                  onClose();
                }}
              >
                Start Free Conversation at {activeLevel} →
              </button>
            </section>
          </div>
        )}

        {tab === "word" && (
          <div className="maya-section-grid">
            <section className="maya-panel">
              <div className="aria-word-head">
                <span className="maya-pill-tag">Daily Word · {dailyWord.level}</span>
                <button
                  type="button"
                  className="maya-soft-btn"
                  onClick={() => setWordOffset((o) => o + 1)}
                >
                  Next Word →
                </button>
              </div>
              <div className="aria-word-title">
                <h3>{dailyWord.word}</h3>
                <small>{dailyWord.phonetic}</small>
              </div>
              <p className="aria-word-hi">{dailyWord.meaningHi}</p>
              <p className="maya-muted"><strong>English meaning:</strong> {dailyWord.meaningEn}</p>
              <div className="maya-saved-list">
                <h4>2 Examples</h4>
                {dailyWord.examples.map((ex) => (
                  <div key={ex} className="maya-saved-item">
                    <span>{ex}</span>
                  </div>
                ))}
              </div>
            </section>

            <form className="maya-panel" onSubmit={sendWordChallenge}>
              <h3>Sentence Challenge ✍️</h3>
              <p className="maya-muted">
                <strong>&ldquo;{dailyWord.word}&rdquo;</strong> ko use karke apni daily life se 1 sentence likho. Aria check karegi aur zaroorat ho toh correction degi!
              </p>
              <textarea
                rows={3}
                placeholder={`Write a sentence using "${dailyWord.word}"...`}
                value={wordSentence}
                onChange={(e) => setWordSentence(e.target.value)}
              />
              <button type="submit" className="maya-primary-btn" disabled={!wordSentence.trim()}>
                Check My Sentence with Aria →
              </button>
              {(ariaState?.completedWords?.length > 0) && (
                <div className="maya-saved-list">
                  <h4>Practiced Words ({ariaState.completedWords.length})</h4>
                  <div className="maya-row-actions">
                    {ariaState.completedWords.slice(-8).map((w) => (
                      <span key={w} className="maya-pill-tag">{w}</span>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        )}

        {tab === "bridge" && (
          <div className="maya-section-grid">
            <form className="maya-panel" onSubmit={sendHinglishBridge}>
              <h3>Hinglish Bridge 🌉</h3>
              <p className="maya-muted">
                Jahan English mein atko, apni baat Hindi/Hinglish mein likho — Aria pehle Hindi mein samjhayegi (&ldquo;Is word ka matlab...&rdquo;) aur phir natural English mein bolna batayegi.
              </p>
              <textarea
                rows={3}
                placeholder="e.g. Mujhe samajh nahi aa raha boss ko politely kaise bolu ki kaam kal hoga..."
                value={stuckPhrase}
                onChange={(e) => setStuckPhrase(e.target.value)}
              />
              <button type="submit" className="maya-primary-btn" disabled={!stuckPhrase.trim()}>
                Explain &amp; Say in English →
              </button>
            </form>

            <section className="maya-panel">
              <h3>Quick Hinglish → English Bridges</h3>
              <p className="maya-muted">Tap any phrase to practice with Aria:</p>
              <div className="maya-prompt-list">
                {HINGLISH_BRIDGE_IDEAS.map((item) => (
                  <button
                    key={item.hinglish}
                    type="button"
                    className="maya-prompt-btn"
                    onClick={() => {
                      onUpdateAriaState((prev) => ({ ...prev, mode: "hinglish_bridge" }));
                      onSendToAria?.(item.prompt, "hinglish_bridge");
                      onClose();
                    }}
                  >
                    <span>{item.hinglish}</span>
                    <small>Bridge to English →</small>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "talk" && (
          <div className="maya-panel">
            <h3>Free Conversation Practice (No Interruption)</h3>
            <p className="maya-muted">
              Aria se roz normal baat karo. Woh beech mein nahi tokegi — pehle natural reply degi, aur end mein corrections degi:
              <br />
              <em>&ldquo;Tumne likha: I am going yesterday → Sahi: I went yesterday (Kyun: yesterday past time hai)&rdquo;</em>
            </p>
            <div className="maya-prompt-list">
              {FREE_TALK_TOPICS.map((topic) => (
                <button
                  key={topic.title}
                  type="button"
                  className="maya-prompt-btn"
                  onClick={() => {
                    onUpdateAriaState((prev) => ({ ...prev, mode: "free_talk" }));
                    onSendToAria?.(topic.prompt, "free_talk");
                    onClose();
                  }}
                >
                  <span><strong>{topic.title}</strong> — {topic.desc}</span>
                  <small>Start Talking (Level {activeLevel}) →</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="maya-drawer-foot">
        <span>Active Level: <strong>{activeLevel}</strong> · Progress saved in this browser.</span>
      </footer>
    </dialog>
  );
}
