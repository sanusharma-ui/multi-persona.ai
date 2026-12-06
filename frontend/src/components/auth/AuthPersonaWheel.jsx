import { useEffect, useRef, useState } from "react";
import {
  PERSONA_BLURBS,
  SHIFT_DETAILS,
  SUGGESTION_CHIPS,
  fallbackPersonaList,
  welcomeMessages,
} from "../../data/shifts";

const WHEEL_PERSONAS = [
  { key: "default", icon: "sparkles" },
  { key: "maya", icon: "heart", noLogin: true },
  { key: "zenith", icon: "book-open" },
  { key: "aria", icon: "mic" },
  { key: "vikram", icon: "briefcase" },
  { key: "neo", icon: "laptop" },
  { key: "pulse", icon: "zap" },
  { key: "nyra", icon: "wand" },
  { key: "kaya", icon: "dumbbell" },
  { key: "artha", icon: "wallet" },
  { key: "diya", icon: "coffee" },
];

function ShiftIcon({ name, size = 18 }) {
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
    case "pause":
      return (
        <svg {...props}>
          <rect x="14" y="4" width="4" height="16" rx="1" />
          <rect x="6" y="4" width="4" height="16" rx="1" />
        </svg>
      );
    case "play":
      return (
        <svg {...props}>
          <polygon points="6 3 20 12 6 21 6 3" />
        </svg>
      );
    default:
      return null;
  }
}

export default function AuthPersonaWheel({
  enterRef,
  onEnterPortal,
  onEnterAnonymousMaya,
}) {
  const [orbitPaused, setOrbitPaused] = useState(false);
  const [activeKey, setActiveKey] = useState(null);
  const dialogRef = useRef(null);

  const activeConfig = WHEEL_PERSONAS.find((item) => item.key === activeKey) || null;
  const activeDetails = activeKey ? SHIFT_DETAILS[activeKey] : null;
  const activeFullLabel = activeKey ? fallbackPersonaList[activeKey] : "";
  const activeName = activeFullLabel ? activeFullLabel.split(" (")[0] : "";
  const activeBlurb = activeKey ? PERSONA_BLURBS[activeKey] : "";
  const activeGreeting = activeKey ? welcomeMessages[activeKey]?.en : "";
  const activePrompts = activeKey ? SUGGESTION_CHIPS[activeKey] || [] : [];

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

  const isOrbitFrozen = orbitPaused || Boolean(activeKey);

  return (
    <div className="auth-wheel-stage">
      <div
        className={`auth-wheel ${isOrbitFrozen ? "is-paused" : ""}`}
        role="region"
        aria-label="Shifts persona wheel"
      >
        <div className="wheel-orbit-ring" aria-hidden="true" />

        <div className="wheel-orbit-track">
          {WHEEL_PERSONAS.map((item, index) => {
            const angle = (360 / WHEEL_PERSONAS.length) * index;
            const shortName = (fallbackPersonaList[item.key] || item.key).split(" (")[0];
            const roleTitle = SHIFT_DETAILS[item.key]?.vibe || "";

            return (
              <div
                key={item.key}
                className="wheel-node-slot"
                style={{ "--node-angle": `${angle}deg` }}
              >
                <button
                  type="button"
                  className={`wheel-node-btn ${activeKey === item.key ? "is-selected" : ""}`}
                  onClick={() => openPersonaIntro(item.key)}
                  aria-label={`Preview ${shortName}: ${roleTitle}`}
                  title={shortName}
                >
                  <span className="wheel-node-orb" aria-hidden="true">
                    <ShiftIcon name={item.icon} size={18} />
                  </span>
                  <span className="wheel-node-label">{shortName}</span>
                </button>
              </div>
            );
          })}
        </div>

        <button
          className="auth-enter-button wheel-center-core"
          type="button"
          ref={enterRef}
          onClick={() => onEnterPortal(null)}
        >
          <span className="wheel-core-title">Enter Shift</span>
          <span className="wheel-core-sub" aria-hidden="true">Sign in →</span>
        </button>
      </div>

      <div className="auth-wheel-actions">
        <button
          type="button"
          className="wheel-motion-toggle"
          onClick={() => setOrbitPaused((prev) => !prev)}
        >
          <ShiftIcon name={orbitPaused ? "play" : "pause"} size={14} />
          <span>{orbitPaused ? "Resume orbit" : "Pause orbit"}</span>
        </button>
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
