import { useEffect, useRef } from "react";
import AccountMenu from "../auth/AccountMenu";
import {
  ShiftsLogoMark,
  IconClose,
  IconPlus,
  IconHistory,
  IconTrash,
  IconSun,
  IconMoon,
  IconSettings,
  IconMessage,
  IconUsers,
} from "../common/BrandMarks";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function AppSidebar({
  open,
  isDesktop,
  onClose,
  hamburgerRef,
  isAssistant,
  isAnonymousMaya,
  onExitAnonymous,
  selectedPersona,
  onOpenMayaTools,
  onOpenAriaTools,
  ariaLevel,
  switchMode,
  onNewChat,
  historyChats,
  activeChatId,
  onSelectChat,
  onOpenHistory,
  onOpenGallery,
  clearChat,
  isDarkMode,
  themeMode,
  setThemeMode,
  setIsDarkMode,
  setIsSettingsOpen,
  onOpenMemory,
  localLlmEnabled,
  user,
  onBeforeSignOut,
}) {
  const drawerRef = useRef(null);
  const wasOpenMobile = useRef(false);

  const isMobileDrawer = !isDesktop && open;

  // Focus trap, Esc key, and focus return for mobile overlay drawer
  useEffect(() => {
    if (!isMobileDrawer) {
      if (wasOpenMobile.current) {
        wasOpenMobile.current = false;
        hamburgerRef?.current?.focus();
      }
      return;
    }

    wasOpenMobile.current = true;
    const panel = drawerRef.current;
    // Focus close button / first interactive control on open
    const focusTimer = requestAnimationFrame(() => {
      const firstFocusable = panel?.querySelector(FOCUSABLE_SELECTOR);
      firstFocusable?.focus();
    });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusables = [...panel.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
        (el) => el.offsetParent !== null,
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileDrawer, onClose, hamburgerRef]);

  const runAndMaybeClose = (fn) => {
    fn();
    if (!isDesktop) onClose();
  };

  const recentChats = [...(historyChats || [])]
    .sort((a, b) => (b.updated || 0) - (a.updated || 0))
    .slice(0, 12);

  const sidebarContent = (
    <div
      ref={drawerRef}
      id="app-sidebar"
      className={`sidebar-panel ${open ? "is-open" : "is-collapsed"} ${isDesktop ? "is-desktop" : "is-mobile"}`}
      role={!isDesktop ? "dialog" : undefined}
      aria-modal={!isDesktop && open ? "true" : undefined}
      aria-label={!isDesktop ? "Navigation menu" : undefined}
      aria-hidden={!open && !isDesktop ? "true" : undefined}
    >
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <ShiftsLogoMark size={17} />
          <span className="sidebar-brand-name">Shifts</span>
        </div>
        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onClose}
          aria-label={isDesktop ? "Collapse sidebar" : "Close navigation menu"}
        >
          <IconClose size={17} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Workspace">
        {!isAnonymousMaya && (
          <div className="sidebar-section">
            <button
              type="button"
              className="sidebar-new-chat-btn"
              onClick={() => runAndMaybeClose(onNewChat)}
            >
              <IconPlus size={16} />
              <span>New chat</span>
            </button>

            <button
              type="button"
              className="sidebar-nav-btn"
              onClick={() => runAndMaybeClose(switchMode)}
              aria-label={isAssistant ? "Switch to Personas mode" : "Switch to Chatbot mode"}
            >
              {isAssistant ? <IconUsers size={16} /> : <IconMessage size={16} />}
              <span>{isAssistant ? "Switch to Personas" : "Chatbot"}</span>
              <span className="sidebar-pill">{isAssistant ? "Chatbot" : "Personas"}</span>
            </button>

            {!isAssistant && (
              <button
                type="button"
                className="sidebar-nav-btn"
                onClick={() => runAndMaybeClose(onOpenGallery)}
                aria-haspopup="dialog"
              >
                <IconUsers size={16} />
                <span>All Shifts</span>
              </button>
            )}
          </div>
        )}

        {(selectedPersona === "maya" || selectedPersona === "aria") && (
          <div className="sidebar-section">
            <span className="sidebar-section-label">Toolkit</span>
            {selectedPersona === "maya" && onOpenMayaTools && (
              <button
                type="button"
                className="sidebar-nav-btn"
                onClick={() => runAndMaybeClose(() => onOpenMayaTools("breathe"))}
              >
                <span aria-hidden="true">🌿</span>
                <span>Maya Wellness Tools</span>
              </button>
            )}
            {selectedPersona === "aria" && onOpenAriaTools && (
              <button
                type="button"
                className="sidebar-nav-btn"
                onClick={() => runAndMaybeClose(() => onOpenAriaTools("level"))}
              >
                <span aria-hidden="true">🗣️</span>
                <span>{ariaLevel ? `Aria Coach · ${ariaLevel}` : "Aria English Coach"}</span>
              </button>
            )}
          </div>
        )}

        {!isAnonymousMaya && (
          <div className="sidebar-section sidebar-history-section">
            <div className="sidebar-section-header">
              <span className="sidebar-section-label">Recent chats</span>
              <button
                type="button"
                className="sidebar-text-action"
                onClick={() => runAndMaybeClose(onOpenHistory)}
                aria-haspopup="dialog"
                aria-label="Conversation History"
              >
                <IconHistory size={14} />
                <span>History</span>
              </button>
            </div>

            <ul className="sidebar-chat-list" aria-label="Recent conversations">
              {recentChats.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <li key={chat.id}>
                    <button
                      type="button"
                      className={`sidebar-chat-item ${isActive ? "active" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => runAndMaybeClose(() => onSelectChat(chat.id))}
                    >
                      <span className="sidebar-chat-title">{chat.title || "New conversation"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-utilities">
          <button
            type="button"
            className="sidebar-nav-btn"
            onClick={() => runAndMaybeClose(clearChat)}
            aria-label="Clear chat"
          >
            <IconTrash size={15} />
            <span>Clear current chat</span>
          </button>

          <button
            type="button"
            className="sidebar-nav-btn"
            onClick={() => {
              if (setThemeMode && themeMode === "system") {
                setThemeMode(isDarkMode ? "light" : "dark");
              } else {
                setIsDarkMode((prev) => !prev);
              }
            }}
            aria-label="Toggle dark mode"
          >
            {isDarkMode ? <IconSun size={15} /> : <IconMoon size={15} />}
            <span>{isDarkMode ? "Light theme" : "Dark theme"}</span>
            {themeMode === "system" && <span className="sidebar-pill">Auto</span>}
          </button>

          <button
            type="button"
            className="sidebar-nav-btn"
            onClick={() => runAndMaybeClose(() => setIsSettingsOpen(true))}
            aria-haspopup="dialog"
            aria-label="Local LLM Settings"
          >
            <IconSettings size={15} />
            <span>Local LLM Settings</span>
            {localLlmEnabled && <span className="sidebar-status-dot" aria-label="Active" />}
          </button>
          {!isAnonymousMaya && !isAssistant && <button type="button" className="sidebar-nav-btn" onClick={() => runAndMaybeClose(onOpenMemory)} aria-haspopup="dialog">
            <IconSettings size={15} /><span>Companion memory</span>
          </button>}

          <a
            href="mailto:sanusharma000aaa@gmail.com?subject=Shifts%20AI%20Feedback"
            className="sidebar-nav-link"
          >
            <IconMessage size={15} />
            <span>Send feedback</span>
          </a>
        </div>

        <div className="sidebar-profile">
          {isAnonymousMaya ? (
            <button
              type="button"
              className="sidebar-signin-btn"
              onClick={onExitAnonymous}
            >
              Sign in to Shifts
            </button>
          ) : (
            <AccountMenu user={user} onBeforeSignOut={onBeforeSignOut} />
          )}
        </div>
      </div>
    </div>
  );

  // Desktop: collapsible persistent panel (no backdrop)
  if (isDesktop) {
    return (
      <aside className={`sidebar-dock ${open ? "is-open" : "is-collapsed"}`} aria-hidden={!open}>
        {open && sidebarContent}
      </aside>
    );
  }

  // Mobile (<1024px): overlay drawer with backdrop
  if (!open) return null;

  return (
    <div
      className="sidebar-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {sidebarContent}
    </div>
  );
}
