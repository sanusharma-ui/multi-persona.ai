import { useEffect, useState } from "react";
import { readPreference, writePreference } from "../../lib/preferences";

const SEEN_KEY = "shifts-install-prompt-seen";

function isStandaloneMode() {
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [iosHint, setIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isStandaloneMode()) return;
    if (readPreference(SEEN_KEY) === "true") return;

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setVisible(true);
    };

    const onAppInstalled = () => {
      writePreference(SEEN_KEY, "true");
      setDeferredPrompt(null);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    let iosTimer = null;
    if (isIosSafari()) {
      iosTimer = window.setTimeout(() => {
        setIosHint(true);
        setVisible(true);
      }, 1200);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      if (iosTimer) window.clearTimeout(iosTimer);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    writePreference(SEEN_KEY, "true");
    setVisible(false);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) {
      dismiss();
      return;
    }
    try {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } finally {
      writePreference(SEEN_KEY, "true");
      setDeferredPrompt(null);
      setVisible(false);
    }
  };

  return (
    <aside className="install-prompt" role="dialog" aria-label="Install Shifts app">
      <div className="install-prompt-top">
        <img
          src="/icons/icon-192.png"
          alt="Shifts app icon"
          className="install-prompt-icon"
          width="44"
          height="44"
        />
        <div className="install-prompt-text">
          <h3>Install Shifts App</h3>
          <p>
            {iosHint
              ? "Tap Share in Safari and choose \"Add to Home Screen\" for the full app experience."
              : "Add Shifts to your home screen for instant launch and a full-screen mobile experience."}
          </p>
        </div>
      </div>
      <div className="install-prompt-actions">
        <button type="button" className="install-prompt-btn" onClick={dismiss}>
          {iosHint ? "Got it" : "Not now"}
        </button>
        {!iosHint && (
          <button type="button" className="install-prompt-btn primary" onClick={handleInstall}>
            Install
          </button>
        )}
      </div>
    </aside>
  );
}
