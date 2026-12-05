import { useEffect, useMemo, useRef, useState } from "react";
import {
  CBT_PATTERNS,
  GROUNDING_STEPS,
  GUIDED_PROMPTS,
  MAYA_DISCLAIMER,
  MOOD_LEVELS,
  WELLNESS_MODULES,
  clearMayaWellness,
  readMayaWellness,
  writeMayaWellness,
} from "../../data/mayaWellness";
import MayaCrisisCard from "./MayaCrisisCard";

const BOX_PHASES = [
  { label: "Inhale slowly", seconds: 4, scale: "inhale" },
  { label: "Hold gently", seconds: 4, scale: "hold-full" },
  { label: "Exhale slowly", seconds: 4, scale: "exhale" },
  { label: "Rest empty", seconds: 4, scale: "hold-empty" },
];

function getLast7Days(moods) {
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: "short" });
    const entries = moods.filter((m) => m.date === key);
    const avg = entries.length
      ? entries.reduce((sum, item) => sum + Number(item.value || 0), 0) / entries.length
      : null;
    days.push({ key, label, avg });
  }
  return days;
}

function WeeklyMoodGraph({ moods }) {
  const days = useMemo(() => getLast7Days(moods), [moods]);
  const width = 320;
  const height = 110;
  const padX = 24;
  const padY = 16;
  const stepX = (width - padX * 2) / 6;

  const points = days
    .map((d, idx) => {
      if (d.avg === null) return null;
      const x = padX + idx * stepX;
      const y = height - padY - ((d.avg - 1) / 4) * (height - padY * 2);
      return { x, y, ...d };
    })
    .filter(Boolean);

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="maya-mood-graph-wrap">
      <div className="maya-mood-graph-head">
        <span>Last 7 Days</span>
        <span>
          {points.length
            ? `Avg ${(points.reduce((s, p) => s + p.avg, 0) / points.length).toFixed(1)} / 5`
            : "Log a check-in to see your trend"}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="maya-mood-svg" role="img" aria-label="Weekly mood graph">
        {[1, 2, 3, 4, 5].map((level) => {
          const y = height - padY - ((level - 1) / 4) * (height - padY * 2);
          return <line key={level} x1={padX} y1={y} x2={width - padX} y2={y} className="maya-grid-line" />;
        })}
        {points.length > 1 && <polyline fill="none" points={polyline} className="maya-mood-line" />}
        {points.map((p) => (
          <g key={p.key}>
            <circle cx={p.x} cy={p.y} r="4.5" className="maya-mood-dot" />
            <title>{`${p.label}: ${p.avg.toFixed(1)}/5`}</title>
          </g>
        ))}
        {days.map((d, idx) => (
          <text key={d.key} x={padX + idx * stepX} y={height - 2} textAnchor="middle" className="maya-mood-xlabel">
            {d.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default function MayaWellnessDrawer({
  userId,
  initialTab = "breathe",
  onSendToMaya,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [tab, setTab] = useState(initialTab);
  const [wellness, setWellness] = useState(() => readMayaWellness(userId));

  // Box breathing state
  const [breathingActive, setBreathingActive] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseSec, setPhaseSec] = useState(4);
  const [cycles, setCycles] = useState(0);

  // 5-4-3-2-1 grounding state
  const [groundChecked, setGroundChecked] = useState({});

  // CBT thought record state
  const [thought, setThought] = useState("");
  const [beliefBefore, setBeliefBefore] = useState(75);
  const [pattern, setPattern] = useState(CBT_PATTERNS[0]);
  const [evidenceFor, setEvidenceFor] = useState("");
  const [evidenceAgainst, setEvidenceAgainst] = useState("");
  const [balancedThought, setBalancedThought] = useState("");
  const [beliefAfter, setBeliefAfter] = useState(40);

  // Mood state
  const [selectedMood, setSelectedMood] = useState(3);
  const [moodNote, setMoodNote] = useState("");

  // Worry container & gratitude state
  const [worryText, setWorryText] = useState("");
  const [worryControl, setWorryControl] = useState("later");
  const [gratitudeText, setGratitudeText] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (!breathingActive) return undefined;
    const id = setInterval(() => {
      setPhaseSec((prev) => {
        if (prev > 1) return prev - 1;
        setPhaseIdx((cur) => {
          const next = (cur + 1) % BOX_PHASES.length;
          if (next === 0) setCycles((c) => c + 1);
          return next;
        });
        return 4;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [breathingActive]);

  const updateWellness = (updater) => {
    setWellness((prev) => {
      const next = updater(prev);
      return writeMayaWellness(userId, next);
    });
  };

  const saveMood = (e) => {
    e.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    const entry = {
      id: Date.now(),
      date: today,
      value: selectedMood,
      note: moodNote.trim(),
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    updateWellness((prev) => ({ ...prev, moods: [entry, ...prev.moods].slice(0, 60) }));
    setMoodNote("");
  };

  const saveCbt = (sendToChat = false) => {
    if (!thought.trim()) return;
    const record = {
      id: Date.now(),
      thought: thought.trim(),
      beliefBefore,
      pattern,
      evidenceFor: evidenceFor.trim(),
      evidenceAgainst: evidenceAgainst.trim(),
      balancedThought: balancedThought.trim(),
      beliefAfter,
      date: new Date().toLocaleDateString(),
    };
    updateWellness((prev) => ({ ...prev, cbtLogs: [record, ...prev.cbtLogs].slice(0, 30) }));
    if (sendToChat && onSendToMaya) {
      const summary = [
        `Maya, maine ek CBT thought check kiya:`,
        `Thought: "${record.thought}" (${record.beliefBefore}% sach lag raha tha)`,
        record.evidenceAgainst ? `Iske khilaf saboot: ${record.evidenceAgainst}` : "",
        record.balancedThought ? `Balanced thought: ${record.balancedThought} (${record.beliefAfter}%)` : "",
      ].filter(Boolean).join("\n");
      onSendToMaya(summary);
      onClose();
      return;
    }
    setThought("");
    setEvidenceFor("");
    setEvidenceAgainst("");
    setBalancedThought("");
  };

  const saveGratitude = (e) => {
    e.preventDefault();
    if (!gratitudeText.trim()) return;
    const item = {
      id: Date.now(),
      text: gratitudeText.trim(),
      date: new Date().toLocaleDateString(),
    };
    updateWellness((prev) => ({ ...prev, gratitudes: [item, ...prev.gratitudes].slice(0, 40) }));
    setGratitudeText("");
  };

  const saveWorry = (e) => {
    e.preventDefault();
    if (!worryText.trim()) return;
    const item = {
      id: Date.now(),
      text: worryText.trim(),
      bucket: worryControl,
    };
    updateWellness((prev) => ({ ...prev, worries: [item, ...prev.worries].slice(0, 30) }));
    setWorryText("");
  };

  const currentPhase = BOX_PHASES[phaseIdx];

  return (
    <dialog
      ref={dialogRef}
      className="maya-drawer"
      aria-labelledby="maya-wellness-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="maya-drawer-head">
        <div>
          <span className="maya-drawer-eyebrow">MAYA WELLNESS SPACE</span>
          <h2 id="maya-wellness-title">Calm Tools & Self-Reflection</h2>
          <p className="maya-drawer-disclaimer">{MAYA_DISCLAIMER}</p>
        </div>
        <button type="button" className="maya-close-btn" onClick={onClose} aria-label="Close wellness tools">
          ×
        </button>
      </div>

      <div className="maya-tabs" role="tablist" aria-label="Wellness tools">
        {[
          ["breathe", "🫁 Breathe & Ground"],
          ["cbt", "🧠 Thought Check"],
          ["mood", "📊 Mood Tracker"],
          ["modules", "🌿 Sleep & Anxiety"],
          ["journal", "✨ Gratitude & Prompts"],
          ["help", "🤍 Helplines"],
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
        {tab === "breathe" && (
          <div className="maya-section-grid">
            <section className="maya-panel">
              <h3>Box Breathing (4–4–4–4)</h3>
              <p className="maya-muted">Nervous system ko shaant karne ke liye 4 second inhale, hold, exhale, rest.</p>
              <div className="maya-breath-stage">
                <div className={`maya-breath-circle ${breathingActive ? currentPhase.scale : "idle"}`}>
                  <span>{breathingActive ? currentPhase.label : "Ready"}</span>
                  <strong>{breathingActive ? `${phaseSec}s` : "4·4·4·4"}</strong>
                </div>
              </div>
              <div className="maya-row-actions">
                <button
                  type="button"
                  className="maya-primary-btn"
                  onClick={() => setBreathingActive((v) => !v)}
                >
                  {breathingActive ? "Pause" : "Start Breathing"}
                </button>
                <button
                  type="button"
                  className="maya-soft-btn"
                  onClick={() => {
                    setBreathingActive(false);
                    setPhaseIdx(0);
                    setPhaseSec(4);
                    setCycles(0);
                  }}
                >
                  Reset ({cycles} cycles)
                </button>
              </div>
            </section>

            <section className="maya-panel">
              <h3>5–4–3–2–1 Grounding</h3>
              <p className="maya-muted">Panic ya overthinking mein wapas present moment mein aane ke liye tap karein:</p>
              <div className="maya-checklist">
                {GROUNDING_STEPS.map((step) => {
                  const done = Boolean(groundChecked[step.count]);
                  return (
                    <label key={step.count} className={`maya-check-item ${done ? "done" : ""}`}>
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() =>
                          setGroundChecked((prev) => ({ ...prev, [step.count]: !prev[step.count] }))
                        }
                      />
                      <span>
                        <strong>{step.count} · {step.sense}:</strong> {step.prompt}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {tab === "cbt" && (
          <div className="maya-panel">
            <h3>CBT Thought Check — &ldquo;Ye thought kitna sach hai?&rdquo;</h3>
            <p className="maya-muted">Ek pareshan karne wale thought ko evidence ke saath test karein.</p>
            <div className="maya-form-stack">
              <label>
                <span>Kaunsa thought dimag mein chal raha hai?</span>
                <textarea
                  rows={2}
                  placeholder="e.g. Agar maine ek galti ki toh sab kharab ho jayega..."
                  value={thought}
                  onChange={(e) => setThought(e.target.value)}
                />
              </label>

              <div className="maya-two-col">
                <label>
                  <span>Ye thought abhi kitna sach lag raha hai? ({beliefBefore}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={beliefBefore}
                    onChange={(e) => setBeliefBefore(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>Possible thinking pattern</span>
                  <select value={pattern} onChange={(e) => setPattern(e.target.value)}>
                    {CBT_PATTERNS.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="maya-two-col">
                <label>
                  <span>Iske paksh mein facts (Evidence for)</span>
                  <textarea
                    rows={2}
                    placeholder="Sirf hard facts likhein, feelings nahi..."
                    value={evidenceFor}
                    onChange={(e) => setEvidenceFor(e.target.value)}
                  />
                </label>
                <label>
                  <span>Iske khilaf facts (Ye kitna sach hai?)</span>
                  <textarea
                    rows={2}
                    placeholder="Pehle kab kya theek hua? Dost ko kya kehte?"
                    value={evidenceAgainst}
                    onChange={(e) => setEvidenceAgainst(e.target.value)}
                  />
                </label>
              </div>

              <label>
                <span>Zyada balanced &amp; fair thought ({beliefAfter}% belief)</span>
                <textarea
                  rows={2}
                  placeholder="e.g. Ek galti mushkil hai, par poori life kharab nahi hoti..."
                  value={balancedThought}
                  onChange={(e) => setBalancedThought(e.target.value)}
                />
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={beliefAfter}
                  onChange={(e) => setBeliefAfter(Number(e.target.value))}
                />
              </label>

              <div className="maya-row-actions">
                <button type="button" className="maya-primary-btn" onClick={() => saveCbt(false)} disabled={!thought.trim()}>
                  Save Privately
                </button>
                {onSendToMaya && (
                  <button type="button" className="maya-soft-btn" onClick={() => saveCbt(true)} disabled={!thought.trim()}>
                    Save &amp; Discuss with Maya
                  </button>
                )}
              </div>
            </div>

            {wellness.cbtLogs.length > 0 && (
              <div className="maya-saved-list">
                <h4>Recent Thought Checks</h4>
                {wellness.cbtLogs.slice(0, 3).map((item) => (
                  <div key={item.id} className="maya-saved-item">
                    <strong>{item.thought}</strong>
                    <small>{item.pattern} · {item.beliefBefore}% → {item.beliefAfter}% · {item.date}</small>
                    {item.balancedThought && <p>{item.balancedThought}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "mood" && (
          <div className="maya-section-grid">
            <form className="maya-panel" onSubmit={saveMood}>
              <h3>Daily Mood Check-In</h3>
              <p className="maya-muted">Abhi kaisa lag raha hai? Koi judgment nahi, bas notice karein.</p>
              <div className="maya-mood-picker">
                {MOOD_LEVELS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    className={`maya-mood-chip ${selectedMood === m.value ? "active" : ""}`}
                    onClick={() => setSelectedMood(m.value)}
                  >
                    <span>{m.emoji}</span>
                    <small>{m.label}</small>
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                placeholder="Optional chhota note (e.g. thakan zyada thi, par walk achhi rahi)..."
                value={moodNote}
                onChange={(e) => setMoodNote(e.target.value)}
              />
              <button type="submit" className="maya-primary-btn">Log Today&apos;s Mood</button>
            </form>

            <section className="maya-panel">
              <h3>Weekly Mood Trend</h3>
              <WeeklyMoodGraph moods={wellness.moods} />
              {wellness.moods.length > 0 && (
                <div className="maya-saved-list">
                  {wellness.moods.slice(0, 4).map((m) => {
                    const meta = MOOD_LEVELS.find((item) => item.value === m.value) || MOOD_LEVELS[2];
                    return (
                      <div key={m.id} className="maya-saved-item">
                        <strong>{meta.emoji} {meta.label} ({m.value}/5)</strong>
                        <small>{m.date} · {m.createdAt}</small>
                        {m.note && <p>{m.note}</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "modules" && (
          <div className="maya-section-grid">
            {WELLNESS_MODULES.map((mod) => (
              <section key={mod.id} className="maya-panel">
                <span className="maya-pill-tag">{mod.tag}</span>
                <h3>{mod.title}</h3>
                <p className="maya-muted">{mod.subtitle}</p>
                <ol className="maya-step-list">
                  {mod.steps.map((s) => <li key={s}>{s}</li>)}
                </ol>
              </section>
            ))}

            <form className="maya-panel" onSubmit={saveWorry}>
              <span className="maya-pill-tag">Worry Container</span>
              <h3>Dimag se bahar rakhein</h3>
              <textarea
                rows={2}
                placeholder="Jo chinta ghum rahi hai yahan likh dein..."
                value={worryText}
                onChange={(e) => setWorryText(e.target.value)}
              />
              <div className="maya-row-actions">
                <select value={worryControl} onChange={(e) => setWorryControl(e.target.value)}>
                  <option value="control">In my control (1 step)</option>
                  <option value="later">Park for later</option>
                </select>
                <button type="submit" className="maya-primary-btn" disabled={!worryText.trim()}>Park Worry</button>
              </div>
              {wellness.worries.length > 0 && (
                <div className="maya-saved-list">
                  {wellness.worries.slice(0, 4).map((w) => (
                    <div key={w.id} className="maya-saved-item">
                      <strong>{w.text}</strong>
                      <small>{w.bucket === "control" ? "In control" : "Parked for later"}</small>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        )}

        {tab === "journal" && (
          <div className="maya-section-grid">
            <form className="maya-panel" onSubmit={saveGratitude}>
              <h3>Aaj ki ek achhi baat ✨</h3>
              <p className="maya-muted">Chahe kitni hi chhoti ho — ek achha pal, chai, ya kisi ki muskaan.</p>
              <textarea
                rows={2}
                placeholder="Aaj ek achhi baat yeh hui ki..."
                value={gratitudeText}
                onChange={(e) => setGratitudeText(e.target.value)}
              />
              <button type="submit" className="maya-primary-btn" disabled={!gratitudeText.trim()}>
                Save Gratitude
              </button>
              {wellness.gratitudes.length > 0 && (
                <div className="maya-saved-list">
                  {wellness.gratitudes.slice(0, 5).map((g) => (
                    <div key={g.id} className="maya-saved-item">
                      <strong>{g.text}</strong>
                      <small>{g.date}</small>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <section className="maya-panel">
              <h3>Guided Journaling Prompts</h3>
              <p className="maya-muted">Kisi bhi prompt par click karke Maya ke saath reflect karein:</p>
              <div className="maya-prompt-list">
                {GUIDED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="maya-prompt-btn"
                    onClick={() => {
                      if (onSendToMaya) {
                        onSendToMaya(p);
                        onClose();
                      }
                    }}
                  >
                    <span>{p}</span>
                    <small>Reflect with Maya →</small>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "help" && (
          <div className="maya-panel">
            <MayaCrisisCard onOpenBreathing={() => setTab("breathe")} />
          </div>
        )}
      </div>

      <footer className="maya-drawer-foot">
        <span>Your mood logs, CBT records &amp; gratitude stay private in this browser.</span>
        <button
          type="button"
          className="maya-text-danger"
          onClick={() => setWellness(clearMayaWellness(userId))}
        >
          Clear Wellness Data
        </button>
      </footer>
    </dialog>
  );
}
