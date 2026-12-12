import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import useConversations from "./useConversations";
import useChatRequests from "./useChatRequests";
import { readPreference, writePreference } from "../lib/preferences";
import { fallbackPersonaList, personaAvatars } from "../data/shifts";
import { backendUrl } from "../lib/config";
import { ASSISTANT_INPUT_LIMIT } from "../lib/assistantContext";
import { readLocalLlmConfig, writeLocalLlmConfig } from "../lib/localLlmConfig";
import { readAriaState, writeAriaState } from "../data/ariaCoach";
import { speakText, stopSpeaking } from "../lib/speech";

export default function useChatController(userId, { isAnonymousMaya = false } = {}) {
  const [hasAgreed, setHasAgreed] = useState(
    () => isAnonymousMaya || readPreference("ai-agreement-accepted") === "true",
  );
  const history = useConversations(userId);
  const { messages } = history;
  const [historyOpen, setHistoryOpen] = useState(false);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const [composerError, setComposerError] = useState("");
  const [input, setInput] = useState("");
  const [imagePreview, setImagePreview] = useState(null);

  const [systemDark, setSystemDark] = useState(
    () => Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches),
  );
  const [themeMode, setThemeModeState] = useState(() => {
    const scheme = readPreference("color-scheme");
    if (scheme === "light" || scheme === "dark") return scheme;
    const legacy = readPreference("darkMode");
    if (legacy === "true") return "dark";
    if (legacy === "false") return "light";
    return "system";
  });
  const isDarkMode = themeMode === "system" ? systemDark : themeMode === "dark";

  const setThemeMode = useCallback((mode) => {
    const next = mode === "light" || mode === "dark" ? mode : "system";
    setThemeModeState(next);
    try {
      if (next === "system") {
        localStorage.removeItem("color-scheme");
        localStorage.removeItem("darkMode");
      } else {
        localStorage.setItem("color-scheme", next);
        localStorage.setItem("darkMode", String(next === "dark"));
      }
    } catch { /* Preferences remain available in React state for this visit. */ }
  }, []);

  const setIsDarkMode = useCallback((updater) => {
    const nextDark = typeof updater === "function" ? updater(isDarkMode) : Boolean(updater);
    setThemeMode(nextDark ? "dark" : "light");
  }, [isDarkMode, setThemeMode]);

  const isAssistant = !isAnonymousMaya && history.active.mode === "assistant";
  const selectedPersona = isAnonymousMaya ? "maya" : isAssistant ? "assistant" : history.active.persona;
  const setSelectedPersona = history.setPersona;
  const [personaList, setPersonaList] = useState({});

  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState(null);
  const [switchFlash, setSwitchFlash] = useState(null);
  const flashTimerRef = useRef(null);
  const [councilEnabled, setIsCouncilMode] = useState(false);
  const isCouncilMode = !isAssistant && !isAnonymousMaya && selectedPersona !== "maya" && councilEnabled;
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(
    () => !isAnonymousMaya && readPreference("shifts-onboarding-complete") !== "true",
  );

  const uploadVersion = useRef(0);

  const selectedLanguage = "en";

  const [localLlmConfig, setLocalLlmConfig] = useState(() => readLocalLlmConfig());
  const [ariaState, setAriaState] = useState(() => readAriaState(userId));
  const updateAriaState = useCallback((updater) => {
    setAriaState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      return writeAriaState(userId, next);
    });
  }, [userId]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState(() => readPreference("shifts-voice-mode") === "true");
  const lastSpokenIdRef = useRef(null);
  const saveLocalLlmConfig = useCallback((nextConfig) => {
    setLocalLlmConfig(writeLocalLlmConfig(nextConfig));
  }, []);
  const requests = useChatRequests({ history, backendUrl, userId, isAnonymousMaya, ariaState, language: selectedLanguage, localLlmConfig });
  const { loading } = requests;
  const isStreaming = messages.some((message) => message.isTyping);
  const currentPersonaName = isAssistant ? "Assistant" : personaList[selectedPersona] || fallbackPersonaList[selectedPersona] || fallbackPersonaList.default;
  const coldStart = loading && !isStreaming && messages.some((m) => m.pending) && messages.filter((m) => m.role === "user").length === 1;

  const PERSONAS = useMemo(() => {
    const source = Object.keys(personaList).length ? personaList : fallbackPersonaList;
    return Object.keys(source).map((key) => ({ key, label: source[key] }));
  }, [personaList]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(backendUrl + "/modes/list", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load Shifts");
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setPersonaList(data?.modes || fallbackPersonaList);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPersonaList(fallbackPersonaList);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const onSystemChange = (event) => setSystemDark(event.matches);
    media.addEventListener?.("change", onSystemChange);
    const onStorage = (event) => {
      if (event.key === "color-scheme") {
        setThemeModeState(event.newValue === "light" || event.newValue === "dark" ? event.newValue : "system");
      } else if (event.key === "darkMode" && !readPreference("color-scheme")) {
        setThemeModeState(event.newValue === "true" ? "dark" : event.newValue === "false" ? "light" : "system");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener?.("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDarkMode);
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.setAttribute("content", themeMode === "system" ? "light dark" : themeMode);
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", isDarkMode ? "#151413" : "#FAF9F6");
  }, [isDarkMode, themeMode]);

  useEffect(() => {
    if (!isAnonymousMaya && selectedPersona !== "assistant") writePreference("selectedPersona", selectedPersona);
  }, [isAnonymousMaya, selectedPersona]);

  useEffect(() => {
    writePreference("shifts-voice-mode", String(voiceMode));
    if (!voiceMode) {
      stopSpeaking();
    } else {
      const last = messages[messages.length - 1];
      lastSpokenIdRef.current = last?.id || null;
    }
  }, [voiceMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!voiceMode || loading || isStreaming) return;
    const last = messages[messages.length - 1];
    if (last && last.role === "assistant" && !last.pending && !last.isTyping && !last.failed && last.content && last.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = last.id;
      speakText(last.content);
    }
  }, [voiceMode, loading, isStreaming, messages]);

  const currentAvatar =
    isAssistant ? "✦" : personaAvatars[selectedPersona] || personaAvatars.default;

  const handleImageUpload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const version = ++uploadVersion.current;

    setImagePreview(null);
    if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setComposerError("Choose a JPEG, PNG, GIF or WebP image up to 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (uploadVersion.current !== version) return;

      setImagePreview(reader.result);
      setComposerError("");
    };
    reader.onerror = () => setComposerError("Could not read this image. Please choose it again.");
    reader.readAsDataURL(file);
  };

  const stopResponse = requests.stop;

  const changeConversation = (action) => {
    stopResponse();
    if (!history.flush()) return false;
    uploadVersion.current += 1;

    setImagePreview(null);
    setInput("");
    setComposerError("");
    action();
    setHistoryOpen(false);
    return true;
  };

  const clearChat = () => {
    if (window.confirm("Clear this conversation and start with fresh AI context? This cannot be undone.")) {
      changeConversation(history.clear);
    }
  };

  const triggerSwitchFlash = useCallback((personaKey) => {
    if (!personaKey || personaKey === "assistant") return;
    clearTimeout(flashTimerRef.current);
    setSwitchFlash({ key: personaKey, id: Date.now() });
    flashTimerRef.current = setTimeout(() => {
      setSwitchFlash(null);
    }, 1650);
  }, []);

  useEffect(() => () => clearTimeout(flashTimerRef.current), []);

  const switchMode = () => {
    if (isAnonymousMaya) return;
    if (isAssistant) {
      const targetPersona = readPreference("selectedPersona") || "default";
      changeConversation(() => history.resumeMode("personas", targetPersona));
      triggerSwitchFlash(targetPersona);
      return;
    }
    setPendingSwitch({ mode: "assistant", title: "Switch to Chatbot?" });
  };
  const selectConversation = (id) => {
    const target = history.chats.find((conversation) => conversation.id === id);
    if (!target || id === history.active.id) return;
    if (!isAssistant && target.mode === "assistant") {
      setPendingSwitch({ id, title: "Open this saved chat?" });
      return;
    }
    changeConversation(() => history.select(id));
    if (target.mode !== "assistant" && target.persona && target.persona !== selectedPersona) {
      triggerSwitchFlash(target.persona);
    }
  };

  const chooseShift = (key) => {
    if (isAnonymousMaya) return;
    if (!isAssistant && key === selectedPersona) return;
    if (isAssistant) {
      if (!changeConversation(() => history.resumeMode("personas", key))) return;
    } else {
      stopResponse();
      if (!history.flush()) return;
    }
    history.setPersona(key);
    setIsGalleryOpen(false);
    triggerSwitchFlash(key);
  };

  const cancelSwitch = () => setPendingSwitch(null);
  const confirmSwitch = () => {
    if (!pendingSwitch) return;
    changeConversation(() => pendingSwitch.id
      ? history.select(pendingSwitch.id)
      : history.resumeMode(pendingSwitch.mode));
    const targetChat = pendingSwitch.id
      ? history.chats.find((c) => c.id === pendingSwitch.id)
      : null;
    if (targetChat && targetChat.mode !== "assistant" && targetChat.persona) {
      triggerSwitchFlash(targetChat.persona);
    } else if (pendingSwitch.mode === "personas") {
      triggerSwitchFlash(readPreference("selectedPersona") || "default");
    }
    setPendingSwitch(null);
    setIsGalleryOpen(false);
  };

  const completeOnboarding = (shiftKey) => {
    if (shiftKey) {
      setSelectedPersona(shiftKey);
      triggerSwitchFlash(shiftKey);
    }
    writePreference("shifts-onboarding-complete", "true");
    setIsOnboardingOpen(false);
  };

  const sendMessage = (override, ariaModeOverride = null) => {
    const text = typeof override === "string" ? override.trim() : input.trim();
    if ((!text && !imagePreview) || loading) return;
    const localLlmEnabled = Boolean(localLlmConfig?.enabled && localLlmConfig?.baseUrl);
    const limit = isAssistant ? ASSISTANT_INPUT_LIMIT : 2000;
    if (!localLlmEnabled && text.length > limit) {
      setComposerError(`Keep your message within ${limit.toLocaleString("en-US")} characters.`);
      return;
    }
    const preferred = ["neo", "pulse", "nyra"].filter((key) => PERSONAS.some((p) => p.key === key));
    const members = isCouncilMode && !imagePreview
      ? (preferred.length === 3 ? preferred : PERSONAS.slice(0, 3).map((p) => p.key))
      : [selectedPersona];
    requests.send({ text, preview: imagePreview, members, ariaModeOverride });
    uploadVersion.current += 1;
    setInput("");

    setImagePreview(null);
    setComposerError("");
  };

  const regenerateLast = () => {
    const lastReply = [...messages].reverse().find((m) => m.role === "assistant" && m.request);
    if (lastReply) requests.send({ ...lastReply.request, retryId: lastReply.id });
  };

  const retryMessage = (message) => {
    // Preserve later conversation turns when retrying an older failed question.
    const index = messages.findIndex((entry) => entry.id === message.id);
    const hasLaterQuestion = messages.slice(index + 1).some((entry) => entry.role === "user");
    requests.send({ ...message.request, retryId: isAssistant && hasLaterQuestion ? null : message.id });
  };

  const handleAgree = () => {
    writePreference("ai-agreement-accepted", "true");
    setHasAgreed(true);
  };

  const onRemoveImage = () => {
    uploadVersion.current += 1;
    setImagePreview(null);
  };

  return {
    hasAgreed, handleAgree, isOnboardingOpen, completeOnboarding,
    history, messages, historyOpen, setHistoryOpen, closeHistory,
    composerError, setComposerError, input, setInput, imagePreview, onRemoveImage,
    isDarkMode, setIsDarkMode, themeMode, setThemeMode,
    selectedPersona, currentPersonaName, currentAvatar,
    personaList, PERSONAS, isGalleryOpen, setIsGalleryOpen, isCouncilMode, setIsCouncilMode,
    loading, isStreaming, coldStart, handleImageUpload, stopResponse,
    changeConversation, clearChat, chooseShift, sendMessage, regenerateLast,
    isAssistant, switchMode, selectConversation,
    pendingSwitch, cancelSwitch, confirmSwitch, switchFlash,
    localLlmConfig, saveLocalLlmConfig, ariaState, updateAriaState, isSettingsOpen, setIsSettingsOpen, backendUrl,
    voiceMode, setVoiceMode,
    retryMessage,
  };
}
