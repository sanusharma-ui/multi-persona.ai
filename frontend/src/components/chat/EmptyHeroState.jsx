import { useMemo } from "react";
import {
  welcomeMessages,
  personaAvatars,
  fallbackPersonaList,
  PERSONA_BLURBS,
  SUGGESTION_CHIPS,
} from "../../data/shifts";

// Curated Bento prompts for rich persona immersion
const CURATED_BENTO_DATA = {
  assistant: [
    { icon: "⚡", category: "Code & Logic", title: "Debug or Refactor", prompt: "Help me debug and optimize this snippet of code." },
    { icon: "💡", category: "Understanding", title: "Explain Intuitively", prompt: "Explain a difficult concept simply with a relatable analogy." },
    { icon: "✍️", category: "Writing", title: "Refine & Polish", prompt: "Help me write a clear, concise, and persuasive message." },
    { icon: "🎯", category: "Strategy", title: "Structured Plan", prompt: "Turn my raw idea into a practical, phased execution roadmap." },
  ],
  maya: [
    { icon: "🤍", category: "Clarity", title: "Untangle Thoughts", prompt: "I'm feeling mentally overwhelmed today. Help me sort through what I'm feeling." },
    { icon: "🫧", category: "Venting", title: "Safe Space", prompt: "I just need to vent about something stressing me out without judgment." },
    { icon: "🧠", category: "Overthinking", title: "Calm the Loop", prompt: "I keep overthinking a situation. Help me ground myself step by step." },
    { icon: "🌙", category: "Reset", title: "Evening Check-in", prompt: "Help me reflect on my day and let go of what I can't control." },
  ],
  zenith: [
    { icon: "📘", category: "Feynman", title: "Explain Simply", prompt: "Teach me a tough topic from scratch using simple analogies." },
    { icon: "📝", category: "Quizzer", title: "Test My Knowledge", prompt: "Quiz me with 5 progressive questions on a topic of my choice." },
    { icon: "🗂️", category: "Revision", title: "Exam Notes", prompt: "Help me turn this syllabus or topic into crisp revision notes." },
    { icon: "🔍", category: "Doubts", title: "Solve Step by Step", prompt: "Walk me through this problem step by step so I understand the logic." },
  ],
  aria: [
    { icon: "🗣️", category: "Speaking", title: "Practice English", prompt: "Let's have a natural English conversation and gently correct my mistakes." },
    { icon: "✉️", category: "Emails", title: "Polish My Draft", prompt: "Rewrite this message/email to sound confident, polite, and natural." },
    { icon: "✨", category: "Fluency", title: "Hinglish to English", prompt: "Help me express this Hinglish thought in fluent, everyday English." },
    { icon: "📖", category: "Grammar", title: "Fix & Explain", prompt: "Check my grammar and show me a cleaner way to phrase this." },
  ],
  vikram: [
    { icon: "💼", category: "Interview", title: "Mock Interview", prompt: "Take a realistic mock interview with me for my target role." },
    { icon: "📄", category: "Resume", title: "Sharpen Bullets", prompt: "Review my resume points and rewrite them with stronger impact." },
    { icon: "🧭", category: "Roadmap", title: "Career Switch", prompt: "Help me build a practical 90-day roadmap for my next career move." },
    { icon: "🤝", category: "Offer", title: "Salary & Pitch", prompt: "Help me prepare a confident response for salary negotiation." },
  ],
  neo: [
    { icon: "🛠️", category: "Fast Debug", title: "Hunt Down a Bug", prompt: "I'm hitting a weird bug or error. Let's trace it and fix it." },
    { icon: "🏗️", category: "Architecture", title: "System Design", prompt: "Let's architect a clean, scalable folder structure and flow for my app." },
    { icon: "⚡", category: "Optimization", title: "Speed & Performance", prompt: "What are practical ways to speed up my code and queries?" },
    { icon: "✨", category: "Tech Stack", title: "Pick Right Tools", prompt: "Help me compare tech stacks for building my new project." },
  ],
  pulse: [
    { icon: "⚡", category: "Clarity", title: "Reality Check", prompt: "Give me an honest reality check on this plan and point out weak spots." },
    { icon: "🎯", category: "Focus", title: "Beat Procrastination", prompt: "I keep delaying an important task. Help me break it into a 15-minute start." },
    { icon: "📋", category: "Priorities", title: "Cut the Noise", prompt: "Here is everything on my plate—help me pick what actually matters today." },
    { icon: "⚖️", category: "Decisions", title: "Tough Choice", prompt: "Strip the excuses from this decision and lay out the real trade-offs." },
  ],
  nyra: [
    { icon: "🪝", category: "Hooks", title: "Scroll-Stoppers", prompt: "Write 3 fresh, non-generic hooks for my topic or video." },
    { icon: "🎬", category: "Scripts", title: "Draft & Polish", prompt: "Help me turn this rough idea into a tight, engaging script." },
    { icon: "💡", category: "Naming", title: "Brand & Concepts", prompt: "Brainstorm 3 distinct creative directions or names for my project." },
    { icon: "✍️", category: "Rewrite", title: "Add Voice", prompt: "Make this flat draft sound sharper, clearer, and more memorable." },
  ],
  kaya: [
    { icon: "💪", category: "Workouts", title: "Home or Gym Split", prompt: "Build a realistic weekly workout plan based on my schedule." },
    { icon: "🥗", category: "Nutrition", title: "Everyday Meal Plan", prompt: "Create a budget-friendly Indian high-protein meal plan I can stick to." },
    { icon: "📸", category: "Meal Check", title: "Balance My Plate", prompt: "Help me evaluate my usual meals and suggest simple upgrades." },
    { icon: "🔁", category: "Habits", title: "Stay Consistent", prompt: "Help me design a sustainable fitness & sleep routine without burnout." },
  ],
  artha: [
    { icon: "💰", category: "Budgeting", title: "Monthly Plan", prompt: "Help me split my monthly income across needs, wants, and savings." },
    { icon: "📈", category: "Literacy", title: "SIP & Compounding", prompt: "Explain SIPs, index funds, and compounding simply with numbers." },
    { icon: "🛡️", category: "Safety Net", title: "Emergency Fund", prompt: "Calculate how much emergency fund I need and how to build it." },
    { icon: "🧮", category: "Debt", title: "EMI & Payoff", prompt: "Help me compare debt payoff strategies step by step." },
  ],
  diya: [
    { icon: "☕", category: "Vibe Check", title: "Kya Scene Hai?", prompt: "Hii Diya! Aaj ka scene kya hai—ek quick vibe check chahiye." },
    { icon: "💬", category: "Texts", title: "Reply Advice", prompt: "Sun, yeh message aaya hai—bata kya reply karu?" },
    { icon: "🎁", category: "Life", title: "Everyday Dilemma", prompt: "I need honest, practical Hinglish bestie advice on a tricky situation." },
    { icon: "✨", category: "Mood Boost", title: "Hype Me Up", prompt: "Need an instant mood lifter and a realistic pep talk right now!" },
  ],
  default: [
    { icon: "✦", category: "Directory", title: "Meet The Shifts", prompt: "Introduce me to all the Shifts and what each one helps with." },
    { icon: "🧭", category: "Match", title: "Find My Match", prompt: "Ask me two quick questions to match me with the right Shift right now." },
    { icon: "⚡", category: "Quick Help", title: "General Question", prompt: "Help me think through a task I'm working on today." },
    { icon: "✨", category: "Explore", title: "Recommend One", prompt: "I want to be more productive and less stressed—which Shift should I talk to?" },
  ],
};

const FEATURED_SHIFTS = [
  { key: "default", name: "Aisha", role: "App Guide" },
  { key: "maya", name: "Maya", role: "Therapist" },
  { key: "zenith", name: "Zenith", role: "Study Tutor" },
  { key: "aria", name: "Aria", role: "English Coach" },
  { key: "vikram", name: "Vikram", role: "Career Coach" },
  { key: "neo", name: "Neo", role: "Coding Buddy" },
  { key: "pulse", name: "Pulse", role: "Reality Check" },
  { key: "nyra", name: "Nyra", role: "Creative Writer" },
  { key: "kaya", name: "Kaya", role: "Fitness & Diet" },
  { key: "artha", name: "Artha", role: "FinBuddy" },
  { key: "diya", name: "Diya", role: "Hinglish Bestie" },
];

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Late night thoughts";
}

function getHeroHeadline(isAssistant, personaKey) {
  if (isAssistant) {
    return {
      main: "What shall we",
      accent: "build or solve today?",
    };
  }
  switch (personaKey) {
    case "maya":
      return { main: "Take a breath.", accent: "What’s on your mind?" };
    case "zenith":
      return { main: "Learn deeply,", accent: "one step at a time." };
    case "aria":
      return { main: "Speak with clarity.", accent: "Write with confidence." };
    case "vikram":
      return { main: "Sharpen your edge.", accent: "Own your next move." };
    case "neo":
      return { main: "Ready to build", accent: "something solid?" };
    case "pulse":
      return { main: "Cut the noise.", accent: "Pick what matters." };
    case "nyra":
      return { main: "Turn rough sparks", accent: "into sharp ideas." };
    case "kaya":
      return { main: "Stronger habits,", accent: "realistic routines." };
    case "artha":
      return { main: "Clear numbers.", accent: "Smarter money choices." };
    case "diya":
      return { main: "Hii bestie,", accent: "kya scene hai aaj?" };
    default:
      return { main: "The right companion", accent: "for every moment." };
  }
}

export default function EmptyHeroState({
  isAssistant,
  isAnonymousMaya = false,
  selectedPersona,
  currentAvatar,
  currentPersonaName,
  personaList,
  onExplore,
  chooseShift,
  onOpenMayaTools,
  onOpenAriaTools,
  ariaState,
  sendMessage,
}) {
  const greeting = useMemo(() => getTimeGreeting(), []);
  const headline = useMemo(
    () => getHeroHeadline(isAssistant, selectedPersona, currentPersonaName),
    [isAssistant, selectedPersona, currentPersonaName]
  );

  const bentoCards = useMemo(() => {
    if (isAssistant) return CURATED_BENTO_DATA.assistant;
    if (CURATED_BENTO_DATA[selectedPersona]) return CURATED_BENTO_DATA[selectedPersona];

    // Fallback using existing SUGGESTION_CHIPS or default
    const suggestions = SUGGESTION_CHIPS[selectedPersona] || SUGGESTION_CHIPS.default || [];
    const icons = ["⚡", "💡", "🎯", "✨"];
    const categories = ["EXPLORE", "PERSPECTIVE", "INSIGHT", "ACTION"];
    return suggestions.slice(0, 4).map((text, idx) => ({
      icon: icons[idx % icons.length],
      category: categories[idx % categories.length],
      title: text,
      prompt: text,
    }));
  }, [isAssistant, selectedPersona]);

  const personaSubtitle = isAssistant
    ? "A focused cognitive canvas. Ask questions, work through code, or brainstorm ideas."
    : welcomeMessages[selectedPersona]?.en || welcomeMessages.default.en;

  const blurb = isAssistant
    ? "Cognitive Assistant"
    : PERSONA_BLURBS[selectedPersona] || "Shifts Companion";

  return (
    <div className="hero-state empty-state">
      {/* 1. Pulsing Persona Aura Core */}
      <div className="hero-aura-wrapper">
        <div className="hero-aura-glow" aria-hidden="true" />
        <div className="hero-aura-ring" aria-hidden="true" />
        <div className="hero-avatar-box">
          <span className="hero-avatar-emoji">{currentAvatar}</span>
        </div>
        <div className="hero-status-beacon" title="Active Shift" />
      </div>

      {/* 2. Glassmorphic Eyebrow Capsule */}
      <div className="hero-eyebrow-capsule">
        <span className="hero-sparkle">✦</span>
        <span className="hero-eyebrow-text">{greeting} · {blurb}</span>
      </div>

      {/* 3. Hero Dynamic Title with Shimmer Accent */}
      <h1 className="hero-title empty-title">
        {headline.main}{" "}
        <span className="hero-gradient-text">{headline.accent}</span>
      </h1>

      {/* 4. Persona Quote / Subtitle */}
      <p className="hero-subtitle empty-subtitle">
        {personaSubtitle}
      </p>

      {/* 5. Modern Bento Action Grid */}
      <div className="bento-grid suggestion-chips">
        {bentoCards.map((card, idx) => (
          <button
            key={idx}
            className="bento-card suggestion-chip"
            onClick={() => sendMessage(card.prompt)}
          >
            <div className="bento-card-top">
              <div className="bento-icon-pill">{card.icon}</div>
              <span className="bento-category">{card.category}</span>
              <span className="bento-arrow" aria-hidden="true">↗</span>
            </div>
            <strong className="bento-title">{card.title}</strong>
            <p className="bento-prompt-preview">{card.prompt}</p>
          </button>
        ))}
      </div>

      {/* 6. Maya Quick Wellness Bar OR Quick Shift Switcher Strip */}
      {selectedPersona === "maya" && onOpenMayaTools && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">Calm Toolkit · Private in your browser</span>
          </div>
          <div className="quick-shifts-row">
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("breathe")}>
              <span>🫁</span><span>Box Breathing &amp; 5-4-3-2-1</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("cbt")}>
              <span>🧠</span><span>CBT Thought Check</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("mood")}>
              <span>📊</span><span>Mood Tracker</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("modules")}>
              <span>🌿</span><span>Sleep &amp; Anxiety</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("journal")}>
              <span>✨</span><span>Gratitude</span>
            </button>
          </div>
        </div>
      )}

      {selectedPersona === "aria" && onOpenAriaTools && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">
              Aria English Toolkit · {ariaState?.level ? `Level ${ariaState.level}` : "A1–C1 Adaptive"}
            </span>
          </div>
          <div className="quick-shifts-row">
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("level")}>
              <span>🎯</span><span>{ariaState?.level ? `Level: ${ariaState.level}` : "Take Level Test (A1–C1)"}</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("word")}>
              <span>✨</span><span>Daily Word Challenge</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("bridge")}>
              <span>🌉</span><span>Hinglish Bridge</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("talk")}>
              <span>💬</span><span>Free Conversation</span>
            </button>
          </div>
        </div>
      )}

      {!isAssistant && !isAnonymousMaya && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">Switch to another Shift</span>
            <button className="meet-shifts-link" onClick={onExplore}>
              Meet all Shifts (11) <span>→</span>
            </button>
          </div>
          <div className="quick-shifts-row">
            {FEATURED_SHIFTS.map((shift) => {
              const isCurrent = shift.key === selectedPersona;
              return (
                <button
                  key={shift.key}
                  className={`quick-shift-pill ${isCurrent ? "active" : ""}`}
                  onClick={() => chooseShift && chooseShift(shift.key)}
                  title={`${shift.name} (${shift.role})`}
                >
                  <span className="quick-shift-avatar">{personaAvatars[shift.key] || "✦"}</span>
                  <span className="quick-shift-name">{shift.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
