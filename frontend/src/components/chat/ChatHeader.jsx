import {
  ShiftAvatar,
  ShiftsLogoMark,
  IconMenu,
  IconPlus,
  IconChevronDown,
} from "../common/BrandMarks";

export default function ChatHeader({
  sidebarOpen,
  onToggleSidebar,
  hamburgerRef,
  isAssistant,
  isAnonymousMaya = false,
  selectedPersona,
  onOpenMayaTools,
  onOpenAriaTools,
  ariaLevel,
  currentAvatar,
  currentPersonaName,
  setIsGalleryOpen,
  onNewChat,
}) {
  const shortPersonaName = currentPersonaName ? currentPersonaName.split(" ")[0] : "Shift";

  return (
    <header className="header">
      <div className="header-content">
        {/* Left: Hamburger + Shifts wordmark + current Shift switcher */}
        <div className="header-left">
          <button
            ref={hamburgerRef}
            type="button"
            className="header-menu-btn"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
          >
            <IconMenu size={18} />
          </button>

          <div className="brand-wrap">
            <ShiftsLogoMark size={16} />
            <span className="header-title">Shifts</span>
          </div>

          <span className="header-divider" aria-hidden="true" />

          {isAnonymousMaya ? (
            <div className="persona-hud-static" title="Private Anonymous Maya Session">
              <span className="hud-avatar" aria-hidden="true">
                <ShiftAvatar personaKey="maya" fallbackEmoji="🤍" size="sm" />
              </span>
              <span className="hud-name">Maya · Anonymous</span>
            </div>
          ) : !isAssistant ? (
            <button
              type="button"
              className="shift-trigger persona-hud-trigger"
              onClick={() => setIsGalleryOpen(true)}
              aria-haspopup="dialog"
              aria-label={`Current Shift: ${shortPersonaName}. Switch Shift`}
            >
              <span className="hud-avatar" aria-hidden="true">
                <ShiftAvatar
                  personaKey={selectedPersona}
                  fallbackEmoji={currentAvatar}
                  size="sm"
                />
              </span>
              <span className="hud-name current-persona-name">{shortPersonaName}</span>
              <IconChevronDown size={13} />
            </button>
          ) : (
            <div className="persona-hud-static" title="Assistant Mode">
              <span className="hud-avatar" aria-hidden="true">
                <ShiftAvatar isAssistant size="sm" />
              </span>
              <span className="hud-name">Assistant</span>
            </div>
          )}
        </div>

        {/* Right: 1–2 essential actions only */}
        <div className="header-right">
          {selectedPersona === "maya" && onOpenMayaTools && (
            <button
              type="button"
              className="header-action-btn"
              onClick={() => onOpenMayaTools("breathe")}
              aria-label="Open Maya Wellness Tools"
            >
              <span aria-hidden="true">🌿</span>
              <span className="header-action-label">Wellness</span>
            </button>
          )}

          {selectedPersona === "aria" && onOpenAriaTools && (
            <button
              type="button"
              className="header-action-btn"
              onClick={() => onOpenAriaTools("level")}
              aria-label="Open Aria English Coach"
            >
              <span aria-hidden="true">🗣️</span>
              <span className="header-action-label">
                {ariaLevel ? `Coach · ${ariaLevel}` : "Coach"}
              </span>
            </button>
          )}

          {!isAnonymousMaya && (
            <button
              type="button"
              className="header-new-chat-btn"
              onClick={onNewChat}
              aria-label="New chat"
              title="New chat"
            >
              <IconPlus size={16} />
              <span className="header-action-label">New chat</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
