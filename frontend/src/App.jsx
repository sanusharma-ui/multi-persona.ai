import { useCallback, useEffect, useRef, useState } from "react";
import useChatController from "./hooks/useChatController";
import { personaAvatars } from "./data/shifts";
import AgreementPopup from "./components/onboarding/AgreementPopup";
import WelcomeOnboarding from "./components/onboarding/WelcomeOnboarding";
import ShiftGallery from "./components/shifts/ShiftGallery";
import ConversationHistory from "./components/history/ConversationHistory";
import ChatHeader from "./components/chat/ChatHeader";
import ChatMessages from "./components/chat/ChatMessages";
import ChatComposer from "./components/chat/ChatComposer";
import SwitchConfirmation from "./components/chat/SwitchConfirmation";
import LocalLlmSettingsModal from "./components/chat/LocalLlmSettingsModal";
import MemorySettingsModal from "./components/chat/MemorySettingsModal";
import MayaWellnessDrawer from "./components/maya/MayaWellnessDrawer";
import AriaCoachDrawer from "./components/aria/AriaCoachDrawer";
import PersonaSwitchFlash from "./components/chat/PersonaSwitchFlash";
import AppSidebar from "./components/layout/AppSidebar";
import InstallPrompt from "./components/layout/InstallPrompt";
import useAuth from "./hooks/useAuth";
import AuthScreen from "./components/auth/AuthScreen";

export default function App() {
  const auth = useAuth();
  const [anonymousMaya, setAnonymousMaya] = useState(false);

  if (auth.loading) return <div className="auth-loading" role="status"><div className="auth-loading-orbit" aria-hidden="true"><span /></div><p>Getting your space ready…</p></div>;
  if (!auth.session || auth.recovery) {
    if (anonymousMaya && !auth.recovery) {
      return (
        <>
          <ChatApp
            key="anonymous-maya"
            user={{ id: "anonymous-maya", isAnonymousMaya: true, email: "" }}
            onExitAnonymous={() => setAnonymousMaya(false)}
          />
          <InstallPrompt />
        </>
      );
    }
    return <><AuthScreen auth={auth} onEnterAnonymousMaya={() => setAnonymousMaya(true)} /><InstallPrompt /></>;
  }
  return <><ChatApp key={auth.session.user.id} user={auth.session.user} /><InstallPrompt /></>;
}

function ChatApp({ user, onExitAnonymous }) {
  const isAnonymousMaya = Boolean(user?.isAnonymousMaya);
  const chat = useChatController(user.id, { isAnonymousMaya });
  const { setIsGalleryOpen } = chat;
  const closeGallery = useCallback(() => setIsGalleryOpen(false), [setIsGalleryOpen]);
  const [mayaToolsOpen, setMayaToolsOpen] = useState(false);
  const [mayaToolsTab, setMayaToolsTab] = useState("breathe");
  const [ariaToolsOpen, setAriaToolsOpen] = useState(false);
  const [ariaToolsTab, setAriaToolsTab] = useState("level");
  const [memoryOpen, setMemoryOpen] = useState(false);

  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia?.("(min-width: 1024px)")?.matches ?? true,
  );
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.matchMedia?.("(min-width: 1024px)")?.matches ?? false,
  );
  const hamburgerRef = useRef(null);
  const workspaceRef = useRef(null);

  useEffect(() => {
    const media = window.matchMedia?.("(min-width: 1024px)");
    if (!media) return;
    const handleChange = (event) => {
      setIsDesktop(event.matches);
      if (!event.matches) setSidebarOpen(false);
    };
    media.addEventListener?.("change", handleChange);
    return () => media.removeEventListener?.("change", handleChange);
  }, []);

  // Lock background interaction & scroll when mobile drawer is open
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;
    el.inert = !isDesktop && sidebarOpen;
    return () => {
      el.inert = false;
    };
  }, [isDesktop, sidebarOpen]);

  const openMayaTools = (tab = "breathe") => {
    setMayaToolsTab(tab);
    setMayaToolsOpen(true);
  };

  const openAriaTools = (tab = "level") => {
    setAriaToolsTab(tab);
    setAriaToolsOpen(true);
  };

  const handleNewChat = () => {
    if (isAnonymousMaya) return;
    chat.changeConversation(() => chat.history.create());
  };

  if (!chat.hasAgreed) return <AgreementPopup onAgree={chat.handleAgree} />;
  if (chat.isOnboardingOpen) return (
    <WelcomeOnboarding shifts={chat.PERSONAS} avatars={personaAvatars}
      onChoose={chat.completeOnboarding} onExplore={() => chat.completeOnboarding()} />
  );

  return (
    <div className={`app ${chat.isDarkMode ? "dark" : ""} persona-${chat.selectedPersona}`}>
      <AppSidebar
        open={sidebarOpen}
        isDesktop={isDesktop}
        onClose={() => setSidebarOpen(false)}
        hamburgerRef={hamburgerRef}
        isAssistant={chat.isAssistant}
        isAnonymousMaya={isAnonymousMaya}
        onExitAnonymous={onExitAnonymous}
        selectedPersona={chat.selectedPersona}
        onOpenMayaTools={openMayaTools}
        onOpenAriaTools={openAriaTools}
        ariaLevel={chat.ariaState?.level}
        switchMode={chat.switchMode}
        onNewChat={handleNewChat}
        historyChats={chat.history.chats}
        activeChatId={chat.history.active?.id}
        onSelectChat={chat.selectConversation}
        onOpenHistory={() => chat.setHistoryOpen(true)}
        onOpenGallery={() => chat.setIsGalleryOpen(true)}
        clearChat={chat.clearChat}
        isDarkMode={chat.isDarkMode}
        themeMode={chat.themeMode}
        setThemeMode={chat.setThemeMode}
        setIsDarkMode={chat.setIsDarkMode}
        setIsSettingsOpen={chat.setIsSettingsOpen}
        onOpenMemory={() => setMemoryOpen(true)}
        localLlmEnabled={Boolean(chat.localLlmConfig?.enabled && chat.localLlmConfig?.baseUrl)}
        user={user}
        onBeforeSignOut={chat.stopResponse}
      />

      <div ref={workspaceRef} className="workspace-column">
        <ChatHeader
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          hamburgerRef={hamburgerRef}
          isAssistant={chat.isAssistant}
          isAnonymousMaya={isAnonymousMaya}
          selectedPersona={chat.selectedPersona}
          onOpenMayaTools={openMayaTools}
          onOpenAriaTools={openAriaTools}
          ariaLevel={chat.ariaState?.level}
          currentAvatar={chat.currentAvatar}
          currentPersonaName={chat.currentPersonaName}
          setIsGalleryOpen={chat.setIsGalleryOpen}
          onNewChat={handleNewChat}
        />

        <PersonaSwitchFlash flash={chat.switchFlash} personaList={chat.personaList} />

        <ChatMessages
          isAssistant={chat.isAssistant}
          isAnonymousMaya={isAnonymousMaya}
          messages={chat.messages}
          conversationId={chat.history.active.context}
          selectedPersona={chat.selectedPersona}
          currentAvatar={chat.currentAvatar}
          currentPersonaName={chat.currentPersonaName}
          personaList={chat.personaList}
          coldStart={chat.coldStart}
          loading={chat.loading}
          onExplore={() => chat.setIsGalleryOpen(true)}
          chooseShift={chat.chooseShift}
          onOpenMayaTools={openMayaTools}
          onOpenAriaTools={openAriaTools}
          ariaState={chat.ariaState}
          sendMessage={chat.sendMessage}
          retryMessage={chat.retryMessage}
        />

        <ChatComposer
          isAssistant={chat.isAssistant}
          isAnonymousMaya={isAnonymousMaya}
          selectedPersona={chat.selectedPersona}
          composerError={chat.composerError}
          setComposerError={chat.setComposerError}
          storageError={chat.history.storageError}
          isCouncilMode={chat.isCouncilMode}
          setIsCouncilMode={chat.setIsCouncilMode}
          voiceMode={chat.voiceMode}
          setVoiceMode={chat.setVoiceMode}
          userId={user.id}
          backendUrl={chat.backendUrl}
          loading={chat.loading}
          isStreaming={chat.isStreaming}
          regenerateLast={chat.regenerateLast}
          canRegenerate={chat.messages.some((message) => message.request)}
          stopResponse={chat.stopResponse}
          imagePreview={chat.imagePreview}
          onRemoveImage={chat.onRemoveImage}
          handleImageUpload={chat.handleImageUpload}
          input={chat.input}
          setInput={chat.setInput}
          sendMessage={chat.sendMessage}
          currentPersonaName={chat.currentPersonaName}
        />
      </div>

      {!isAnonymousMaya && chat.historyOpen && (
        <ConversationHistory
          history={chat.history}
          onSelect={chat.selectConversation}
          onClose={chat.closeHistory}
          onAction={chat.changeConversation}
        />
      )}
      {!isAnonymousMaya && chat.isGalleryOpen && (
        <ShiftGallery
          preferences={chat.history.preferences}
          onPreferences={chat.history.setPreferences}
          shifts={chat.PERSONAS}
          selectedShift={chat.selectedPersona}
          avatars={personaAvatars}
          onSelect={chat.chooseShift}
          onClose={closeGallery}
        />
      )}
      {chat.pendingSwitch && (
        <SwitchConfirmation
          change={chat.pendingSwitch}
          hasDraft={Boolean(chat.input.trim() || chat.imagePreview)}
          loading={chat.loading || chat.isStreaming}
          onCancel={chat.cancelSwitch}
          onConfirm={chat.confirmSwitch}
        />
      )}
      {chat.isSettingsOpen && (
        <LocalLlmSettingsModal
          config={chat.localLlmConfig}
          backendUrl={chat.backendUrl}
          userId={user.id}
          onSave={chat.saveLocalLlmConfig}
          onClose={() => chat.setIsSettingsOpen(false)}
        />
      )}
      {memoryOpen && !isAnonymousMaya && !chat.isAssistant && <MemorySettingsModal
        backendUrl={chat.backendUrl} userId={user.id} conversationId={chat.history.active.context}
        persona={chat.selectedPersona} onClose={() => setMemoryOpen(false)}
      />}
      {mayaToolsOpen && (
        <MayaWellnessDrawer
          userId={user.id}
          initialTab={mayaToolsTab}
          onSendToMaya={(promptText) => chat.sendMessage(promptText)}
          onClose={() => setMayaToolsOpen(false)}
        />
      )}
      {ariaToolsOpen && (
        <AriaCoachDrawer
          ariaState={chat.ariaState}
          onUpdateAriaState={chat.updateAriaState}
          initialTab={ariaToolsTab}
          onSendToAria={(promptText, mode) => chat.sendMessage(promptText, mode)}
          onClose={() => setAriaToolsOpen(false)}
        />
      )}
    </div>
  );
}
