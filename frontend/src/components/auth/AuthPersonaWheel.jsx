import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  PERSONA_BLURBS,
  SHIFT_DETAILS,
  SUGGESTION_CHIPS,
  fallbackPersonaList,
  welcomeMessages,
} from "../../data/shifts";

const CHART_PERSONAS = [
  { key: "default", icon: "sparkles", role: "App Guide", area: "root" },
  { key: "maya", icon: "heart", role: "Therapist", area: "row1", desktopCol: 1, desktopRow: 1, noLogin: true },
  { key: "zenith", icon: "book-open", role: "Study Tutor", area: "row1", desktopCol: 2, desktopRow: 1 },
  { key: "aria", icon: "mic", role: "English Coach", area: "row1", desktopCol: 3, desktopRow: 1 },
  { key: "vikram", icon: "briefcase", role: "Career Coach", area: "row1", desktopCol: 5, desktopRow: 1 },
  { key: "neo", icon: "laptop", role: "Coding Buddy", area: "row1", desktopCol: 6, desktopRow: 1 },
  { key: "pulse", icon: "zap", role: "Reality Check", area: "row1", desktopCol: 7, desktopRow: 1 },
  { key: "nyra", icon: "wand", role: "Creative Writer", area: "row2", desktopCol: 2, desktopRow: 2 },
  { key: "kaya", icon: "dumbbell", role: "Fitness & Diet", area: "row2", desktopCol: 3, desktopRow: 2 },
  { key: "artha", icon: "wallet", role: "FinBuddy", area: "row2", desktopCol: 5, desktopRow: 2 },
  { key: "diya", icon: "coffee", role: "Hinglish Bestie", area: "row2", desktopCol: 6, desktopRow: 2 },
];

const ROOT_PERSONA = CHART_PERSONAS[0];
const BRANCH_PERSONAS = CHART_PERSONAS.slice(1);

function ShiftIcon({ name, size = 16 }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
  };

  switch (name) {
    case "dumbbell":
      return (
        <svg {...props}>
          <path d="M14.4 14.4 9.6 9.6" />
          <path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z" />
          <path d="m21.5 21.5-1.4-1.4" />
          <path d="M3.9 3.9 2.5 2.5" />
          <path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z" />
        </svg>
      );
    case "wallet":
      return (
        <svg {...props}>
          <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
          <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
        </svg>
      );
    case "coffee":
      return (
        <svg {...props}>
          <path d="M10 2v2" />
          <path d="M14 2v2" />
          <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
          <path d="M6 2v2" />
        </svg>
      );
    case "sparkles":
      return (
        <svg {...props}>
          <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
          <path d="M20 3v4" />
          <path d="M22 5h-4" />
        </svg>
      );
    case "heart":
      return (
        <svg {...props}>
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      );
    case "book-open":
      return (
        <svg {...props}>
          <path d="M12 7v14" />
          <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
        </svg>
      );
    case "mic":
      return (
        <svg {...props}>
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" x2="12" y1="19" y2="22" />
        </svg>
      );
    case "briefcase":
      return (
        <svg {...props}>
          <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          <rect width="20" height="14" x="2" y="6" rx="2" />
        </svg>
      );
    case "laptop":
      return (
        <svg {...props}>
          <path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16" />
        </svg>
      );
    case "zap":
      return (
        <svg {...props}>
          <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
        </svg>
      );
    case "wand":
      return (
        <svg {...props}>
          <path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72" />
          <path d="m14 7 3 3" />
          <path d="M5 6v4" />
          <path d="M19 14v4" />
          <path d="M10 2v2" />
          <path d="M7 8H3" />
          <path d="M21 16h-4" />
          <path d="M11 3H9" />
        </svg>
      );
    default:
      return null;
  }
}

function buildOrthogonalPath(x1, y1, busY, hubX, hubY) {
  const r = 8;
  const dx = hubX - x1;

  if (Math.abs(dx) < 2) {
    return `M ${x1} ${y1} L ${hubX} ${hubY}`;
  }

  const sign = dx > 0 ? 1 : -1;
  const turnR = Math.min(r, Math.abs(dx) / 2, Math.max(2, (busY - y1) / 2));
  const downSpan = Math.max(0, hubY - busY);
  const secondR = Math.min(turnR, downSpan / 2);

  return [
    `M ${x1} ${y1}`,
    `L ${x1} ${busY - turnR}`,
    `Q ${x1} ${busY} ${x1 + sign * turnR} ${busY}`,
    `L ${hubX - sign * secondR} ${busY}`,
    `Q ${hubX} ${busY} ${hubX} ${busY + secondR}`,
    `L ${hubX} ${hubY}`,
  ].join(" ");
}

function buildSpineBranchPath(edgeX, y, hubX, hubY) {
  const dx = hubX - edgeX;
  if (Math.abs(dx) < 2) {
    return `M ${edgeX} ${y} L ${hubX} ${hubY}`;
  }
  const sign = dx > 0 ? 1 : -1;
  const r = Math.min(7, Math.abs(dx) / 2, Math.max(2, (hubY - y) / 2));
  return [
    `M ${edgeX} ${y}`,
    `L ${hubX - sign * r} ${y}`,
    `Q ${hubX} ${y} ${hubX} ${y + r}`,
    `L ${hubX} ${hubY}`,
  ].join(" ");
}

export default function AuthPersonaWheel({
  enterRef,
  onEnterPortal,
  onEnterAnonymousMaya,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const [activeKey, setActiveKey] = useState(null);
  const [wires, setWires] = useState({ width: 0, height: 0, paths: [] });

  const canvasRef = useRef(null);
  const hubRef = useRef(null);
  const nodeRefs = useRef({});
  const dialogRef = useRef(null);

  const activeConfig = CHART_PERSONAS.find((item) => item.key === activeKey) || null;
  const activeDetails = activeKey ? SHIFT_DETAILS[activeKey] : null;
  const activeFullLabel = activeKey ? fallbackPersonaList[activeKey] : "";
  const activeName = activeFullLabel ? activeFullLabel.split(" (")[0] : "";
  const activeBlurb = activeKey ? PERSONA_BLURBS[activeKey] : "";
  const activeGreeting = activeKey ? welcomeMessages[activeKey]?.en : "";
  const activePrompts = activeKey ? SUGGESTION_CHIPS[activeKey] || [] : [];

  // Compute pixel-exact orthogonal chart wires whenever the layout resizes.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const computeWires = () => {
      const hub = hubRef.current;
      if (!hub) return;

      const cRect = canvas.getBoundingClientRect();
      const hRect = hub.getBoundingClientRect();
      if (!cRect.width || !cRect.height) return;

      const hubX = hRect.left - cRect.left + hRect.width / 2;
      const hubTop = hRect.top - cRect.top - 5;
      const isCompact = window.innerWidth <= 979;

      const row1Rects = CHART_PERSONAS.filter((p) => p.area === "row1")
        .map((p) => nodeRefs.current[p.key]?.getBoundingClientRect())
        .filter(Boolean);
      const row2Rects = CHART_PERSONAS.filter((p) => p.area === "row2")
        .map((p) => nodeRefs.current[p.key]?.getBoundingClientRect())
        .filter(Boolean);

      const row1Bottom = row1Rects.length
        ? Math.max(...row1Rects.map((r) => r.bottom - cRect.top))
        : 0;
      const row2Top = row2Rects.length
        ? Math.min(...row2Rects.map((r) => r.top - cRect.top))
        : hubTop;
      const row2Bottom = row2Rects.length
        ? Math.max(...row2Rects.map((r) => r.bottom - cRect.top))
        : 0;

      const busY1 = row1Bottom + Math.max(12, (row2Top - row1Bottom) * 0.5);
      const busY2 = row2Bottom + Math.max(14, (hubTop - row2Bottom) * 0.5);

      const paths = [];
      for (const item of CHART_PERSONAS) {
        const el = nodeRefs.current[item.key];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;

        const cx = r.left - cRect.left + r.width / 2;
        const cy = r.top - cRect.top + r.height / 2;
        const bottom = r.bottom - cRect.top;

        let d = "";
        if (item.area === "root") {
          d = `M ${cx} ${bottom} L ${hubX} ${hubTop}`;
        } else if (isCompact) {
          const isLeft = cx < hubX;
          const edgeX = isLeft ? r.right - cRect.left : r.left - cRect.left;
          d = buildSpineBranchPath(edgeX, cy, hubX, hubTop);
        } else if (item.area === "row1") {
          d = buildOrthogonalPath(cx, bottom, busY1, hubX, hubTop);
        } else {
          d = buildOrthogonalPath(cx, bottom, busY2, hubX, hubTop);
        }

        paths.push({ key: item.key, d });
      }

      const w = Math.round(cRect.width);
      const h = Math.round(cRect.height);
      setWires((prev) => {
        if (
          prev.width === w &&
          prev.height === h &&
          prev.paths.length === paths.length &&
          prev.paths.every((p, idx) => p.key === paths[idx].key && p.d === paths[idx].d)
        ) {
          return prev;
        }
        return { width: w, height: h, paths };
      });
    };

    computeWires();
    const observer = new ResizeObserver(computeWires);
    observer.observe(canvas);
    window.addEventListener("resize", computeWires);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", computeWires);
    };
  }, []);

  // Light-dismiss fallback for browsers lacking <dialog closedby="any">.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return undefined;

    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (event) => {
      pressedOutside = isOutside(event);
    };
    const handlePointerUp = (event) => {
      if (pressedOutside && isOutside(event)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  function openPersonaIntro(key) {
    setActiveKey(key);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  function closePersonaIntro() {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  }

  function handleDialogClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = "";
    }
    setActiveKey(null);
  }

  function handleProceedToLogin() {
    closePersonaIntro();
    onEnterPortal(activeKey);
  }

  function handleProceedAnonymous() {
    closePersonaIntro();
    onEnterAnonymousMaya?.();
  }

  const highlightedKey = activeKey || hoveredKey;

  const renderNodeCard = (item, index = 0) => {
    const shortName = (fallbackPersonaList[item.key] || item.key).split(" (")[0];
    const roleTitle = SHIFT_DETAILS[item.key]?.vibe || item.role;
    const isHighlighted = highlightedKey === item.key;
    const isRoot = item.area === "root";
    const mobileColClass = isRoot
      ? "chart-node-root"
      : index % 2 === 0
        ? "chart-node-left"
        : "chart-node-right";

    return (
      <button
        key={item.key}
        ref={(node) => { nodeRefs.current[item.key] = node; }}
        type="button"
        className={`chart-node ${mobileColClass} ${isHighlighted ? "is-selected" : ""}`}
        style={
          isRoot
            ? undefined
            : {
                "--d-col": item.desktopCol,
                "--d-row": item.desktopRow,
              }
        }
        onClick={() => openPersonaIntro(item.key)}
        onMouseEnter={() => setHoveredKey(item.key)}
        onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
        onFocus={() => setHoveredKey(item.key)}
        onBlur={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
        aria-label={`Preview ${shortName}: ${roleTitle}`}
        title={`${shortName} — ${item.role}`}
      >
        <span className="chart-node-icon" aria-hidden="true">
          <ShiftIcon name={item.icon} size={16} />
        </span>
        <span className="chart-node-text">
          <span className="chart-node-name">{shortName}</span>
          <span className="chart-node-role">{item.role}</span>
        </span>
      </button>
    );
  };

  const orderedWires = [...wires.paths].sort((a, b) => {
    if (a.key === highlightedKey) return 1;
    if (b.key === highlightedKey) return -1;
    return 0;
  });

  return (
    <div className="auth-chart-stage">
      <div
        ref={canvasRef}
        className="auth-chart-canvas"
        role="region"
        aria-label="Shifts architecture chart"
      >
        {wires.width > 0 && wires.height > 0 && (
          <svg
            className="chart-wires"
            viewBox={`0 0 ${wires.width} ${wires.height}`}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="chart-arrow-idle"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 1 2 L 8 5 L 1 8 z" fill="rgba(255, 255, 255, 0.28)" />
              </marker>
              <marker
                id="chart-arrow-active"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 1 2 L 8 5 L 1 8 z" fill="#818cf8" />
              </marker>
            </defs>
            {orderedWires.map((wire) => {
              const isActive = wire.key === highlightedKey;
              return (
                <path
                  key={wire.key}
                  d={wire.d}
                  className={`chart-wire-path ${isActive ? "is-active" : ""}`}
                  markerEnd={isActive ? "url(#chart-arrow-active)" : "url(#chart-arrow-idle)"}
                />
              );
            })}
          </svg>
        )}

        <div className="chart-root-row">
          {renderNodeCard(ROOT_PERSONA)}
        </div>

        <div className="chart-nodes-grid">
          {BRANCH_PERSONAS.map((item, idx) => renderNodeCard(item, idx))}
        </div>

        <div className="chart-hub-wrap">
          <div className="chart-hub-actions">
            <div className="chart-hub-target" ref={hubRef}>
              <button
                ref={enterRef}
                className="auth-enter-button chart-hub-primary"
                type="button"
                onClick={() => onEnterPortal(null)}
              >
                <span className="chart-hub-title">Enter Shift</span>
                <span className="chart-hub-sub" aria-hidden="true">Sign in →</span>
              </button>
            </div>

            {onEnterAnonymousMaya && (
              <button
                type="button"
                className="auth-anonymous-pill"
                onClick={onEnterAnonymousMaya}
              >
                <ShiftIcon name="heart" size={15} />
                <span>Talk to Maya privately (No login)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="persona-intro-dialog"
        closedby="any"
        aria-labelledby="persona-intro-title"
        onClose={handleDialogClose}
      >
        {activeKey && activeDetails && (
          <div className="persona-intro-card">
            <button
              type="button"
              className="persona-intro-close"
              onClick={closePersonaIntro}
              aria-label={`Close ${activeName} preview`}
            >
              ×
            </button>

            <div className="persona-intro-head">
              <span className="persona-intro-orb" aria-hidden="true">
                <ShiftIcon name={activeConfig?.icon || "sparkles"} size={20} />
              </span>
              <div className="persona-intro-meta">
                <div className="persona-intro-badges">
                  <span className="persona-intro-badge">{activeDetails.category}</span>
                  <span className={`persona-intro-access ${activeConfig?.noLogin ? "is-open" : ""}`}>
                    {activeConfig?.noLogin ? "No login needed" : "Login required"}
                  </span>
                </div>
                <h1 id="persona-intro-title" className="persona-intro-title">
                  {activeName}
                </h1>
                <p className="persona-intro-blurb">{activeBlurb}</p>
              </div>
            </div>

            <div className="persona-intro-body">
              <p className="persona-intro-vibe">{activeDetails.vibe}</p>
              {activeGreeting && (
                <blockquote className="persona-intro-quote">
                  “{activeGreeting}”
                </blockquote>
              )}

              {activePrompts.length > 0 && (
                <div className="persona-intro-prompts">
                  <span className="persona-intro-prompts-label">Popular starters</span>
                  <div className="persona-intro-chips">
                    {activePrompts.map((chip) => (
                      <span key={chip} className="persona-intro-chip">
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="persona-intro-footer">
              {activeConfig?.noLogin && onEnterAnonymousMaya ? (
                <>
                  <button
                    type="button"
                    className="persona-intro-cta"
                    onClick={handleProceedAnonymous}
                    autoFocus
                  >
                    Talk to Maya privately →
                  </button>
                  <button
                    type="button"
                    className="persona-intro-secondary"
                    onClick={handleProceedToLogin}
                  >
                    Enter Shift to chat
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="persona-intro-cta"
                  onClick={handleProceedToLogin}
                  autoFocus
                >
                  Enter Shift to chat →
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
