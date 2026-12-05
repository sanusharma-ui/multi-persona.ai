import { useState } from "react";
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
import MayaWellnessDrawer from "./components/maya/MayaWellnessDrawer";
import AriaCoachDrawer from "./components/aria/AriaCoachDrawer";
import PersonaSwitchFlash from "./components/chat/PersonaSwitchFlash";
import FeedbackLink from "./components/layout/FeedbackLink";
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
  const [mayaToolsOpen, setMayaToolsOpen] = useState(false);
  const [mayaToolsTab, setMayaToolsTab] = useState("breathe");
  const [ariaToolsOpen, setAriaToolsOpen] = useState(false);
  const [ariaToolsTab, setAriaToolsTab] = useState("level");

  const openMayaTools = (tab = "breathe") => {
    setMayaToolsTab(tab);
    setMayaToolsOpen(true);
  };

  const openAriaTools = (tab = "level") => {
    setAriaToolsTab(tab);
    setAriaToolsOpen(true);
  };

  if (!chat.hasAgreed) return <AgreementPopup onAgree={chat.handleAgree} />;
  if (chat.isOnboardingOpen) return (
    <WelcomeOnboarding shifts={chat.PERSONAS} avatars={personaAvatars}
      onChoose={chat.completeOnboarding} onExplore={() => chat.completeOnboarding()} />
  );

  return (
    <div className={`app ${chat.isDarkMode ? "dark" : ""} persona-${chat.selectedPersona}`}>
      <ChatHeader isAssistant={chat.isAssistant} switchMode={chat.switchMode} currentAvatar={chat.currentAvatar} currentPersonaName={chat.currentPersonaName}
        user={user} isAnonymousMaya={isAnonymousMaya} onExitAnonymous={onExitAnonymous}
        selectedPersona={chat.selectedPersona} onOpenMayaTools={openMayaTools}
        onOpenAriaTools={openAriaTools} ariaLevel={chat.ariaState?.level}
        onBeforeSignOut={chat.stopResponse}
        setHistoryOpen={chat.setHistoryOpen} setIsGalleryOpen={chat.setIsGalleryOpen}
        clearChat={chat.clearChat} isDarkMode={chat.isDarkMode} setIsDarkMode={chat.setIsDarkMode}
        setIsSettingsOpen={chat.setIsSettingsOpen}
        localLlmEnabled={Boolean(chat.localLlmConfig?.enabled && chat.localLlmConfig?.baseUrl)} />
      <PersonaSwitchFlash flash={chat.switchFlash} personaList={chat.personaList} />
      {!isAnonymousMaya && chat.historyOpen && <ConversationHistory history={chat.history} onSelect={chat.selectConversation} onClose={chat.closeHistory} onAction={chat.changeConversation} />}
      {!isAnonymousMaya && chat.isGalleryOpen && <ShiftGallery shifts={chat.PERSONAS} selectedShift={chat.selectedPersona}
        avatars={personaAvatars} onSelect={chat.chooseShift} onClose={() => chat.setIsGalleryOpen(false)} />}
      <ChatMessages isAssistant={chat.isAssistant} isAnonymousMaya={isAnonymousMaya} messages={chat.messages} conversationId={chat.history.active.context}
        selectedPersona={chat.selectedPersona} currentAvatar={chat.currentAvatar}
        currentPersonaName={chat.currentPersonaName} personaList={chat.personaList}
        coldStart={chat.coldStart} loading={chat.loading} onExplore={() => chat.setIsGalleryOpen(true)}
        chooseShift={chat.chooseShift} onOpenMayaTools={openMayaTools}
        onOpenAriaTools={openAriaTools} ariaState={chat.ariaState}
        sendMessage={chat.sendMessage} retryMessage={chat.retryMessage} />
      <ChatComposer isAssistant={chat.isAssistant} isAnonymousMaya={isAnonymousMaya} selectedPersona={chat.selectedPersona}
        composerError={chat.composerError} setComposerError={chat.setComposerError} storageError={chat.history.storageError}
        isCouncilMode={chat.isCouncilMode} setIsCouncilMode={chat.setIsCouncilMode}
        voiceMode={chat.voiceMode} setVoiceMode={chat.setVoiceMode}
        userId={user.id} backendUrl={chat.backendUrl}
        loading={chat.loading} isStreaming={chat.isStreaming} regenerateLast={chat.regenerateLast}
        canRegenerate={chat.messages.some((message) => message.request)} stopResponse={chat.stopResponse}
        imagePreview={chat.imagePreview} onRemoveImage={chat.onRemoveImage} handleImageUpload={chat.handleImageUpload}
        input={chat.input} setInput={chat.setInput} sendMessage={chat.sendMessage} currentPersonaName={chat.currentPersonaName} />
      <FeedbackLink />
      {chat.pendingSwitch && <SwitchConfirmation change={chat.pendingSwitch}
        hasDraft={Boolean(chat.input.trim() || chat.imagePreview)} loading={chat.loading || chat.isStreaming}
        onCancel={chat.cancelSwitch} onConfirm={chat.confirmSwitch} />}
      {chat.isSettingsOpen && (
        <LocalLlmSettingsModal
          config={chat.localLlmConfig}
          backendUrl={chat.backendUrl}
          userId={user.id}
          onSave={chat.saveLocalLlmConfig}
          onClose={() => chat.setIsSettingsOpen(false)}
        />
      )}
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
