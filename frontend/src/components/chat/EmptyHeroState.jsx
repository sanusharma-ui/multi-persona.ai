import { useMemo } from "react";
import {
  welcomeMessages,
  personaAvatars,
  PERSONA_BLURBS,
  SUGGESTION_CHIPS,
} from "../../data/shifts";
import { ShiftAvatar, IconChevronRight } from "../common/BrandMarks";

// Concise, warm suggestion items: title + one short line (no icons/arrows)
const CURATED_SUGGESTIONS = {
  assistant: [
    { title: "Debug or refactor", summary: "Trace an error or simplify a messy function.", prompt: "Help me debug and optimize this snippet of code." },
    { title: "Explain intuitively", summary: "Break down a complex idea with clear analogies.", prompt: "Explain a difficult concept simply with a relatable analogy." },
    { title: "Refine a draft", summary: "Make an email or message concise and clear.", prompt: "Help me write a clear, concise, and persuasive message." },
    { title: "Structure a plan", summary: "Turn a rough idea into concrete next steps.", prompt: "Turn my raw idea into a practical, phased execution roadmap." },
  ],
  maya: [
    { title: "Untangle thoughts", summary: "Sort through what feels heavy right now.", prompt: "I'm feeling mentally overwhelmed today. Help me sort through what I'm feeling." },
    { title: "Just vent", summary: "A quiet space to talk without judgment.", prompt: "I just need to vent about something stressing me out without judgment." },
    { title: "Calm the loop", summary: "Step out of overthinking, one breath at a time.", prompt: "I keep overthinking a situation. Help me ground myself step by step." },
    { title: "Evening check-in", summary: "Reflect on the day and let go of noise.", prompt: "Help me reflect on my day and let go of what I can't control." },
  ],
  zenith: [
    { title: "Explain simply", summary: "Learn a tough topic from first principles.", prompt: "Teach me a tough topic from scratch using simple analogies." },
    { title: "Quiz me", summary: "Test recall with five progressive questions.", prompt: "Quiz me with 5 progressive questions on a topic of my choice." },
    { title: "Revision notes", summary: "Distill long chapters into crisp summaries.", prompt: "Help me turn this syllabus or topic into crisp revision notes." },
    { title: "Solve step by step", summary: "Walk through a problem without skipping logic.", prompt: "Walk me through this problem step by step so I understand the logic." },
  ],
  aria: [
    { title: "Practice speaking", summary: "Natural English conversation with gentle feedback.", prompt: "Let's have a natural English conversation and gently correct my mistakes." },
    { title: "Polish an email", summary: "Rewrite a draft to sound confident and clear.", prompt: "Rewrite this message/email to sound confident, polite, and natural." },
    { title: "Hinglish to English", summary: "Express everyday Hinglish thoughts fluently.", prompt: "Help me express this Hinglish thought in fluent, everyday English." },
    { title: "Grammar check", summary: "Fix phrasing and see why it reads better.", prompt: "Check my grammar and show me a cleaner way to phrase this." },
  ],
  vikram: [
    { title: "Mock interview", summary: "Practice real questions for your target role.", prompt: "Take a realistic mock interview with me for my target role." },
    { title: "Sharpen resume", summary: "Rewrite bullet points with measurable impact.", prompt: "Review my resume points and rewrite them with stronger impact." },
    { title: "Career roadmap", summary: "Map a practical 90-day transition plan.", prompt: "Help me build a practical 90-day roadmap for my next career move." },
    { title: "Offer negotiation", summary: "Prepare a calm, confident compensation pitch.", prompt: "Help me prepare a confident response for salary negotiation." },
  ],
  neo: [
    { title: "Hunt down a bug", summary: "Isolate the root cause and fix it cleanly.", prompt: "I'm hitting a weird bug or error. Let's trace it and fix it." },
    { title: "System architecture", summary: "Design clean modules and data flow.", prompt: "Let's architect a clean, scalable folder structure and flow for my app." },
    { title: "Speed & performance", summary: "Spot bottlenecks in queries or rendering.", prompt: "What are practical ways to speed up my code and queries?" },
    { title: "Choose a stack", summary: "Compare tools with honest trade-offs.", prompt: "Help me compare tech stacks for building my new project." },
  ],
  pulse: [
    { title: "Reality check", summary: "Spot blind spots and weak assumptions early.", prompt: "Give me an honest reality check on this plan and point out weak spots." },
    { title: "Beat procrastination", summary: "Shrink a daunting task into 15 minutes.", prompt: "I keep delaying an important task. Help me break it into a 15-minute start." },
    { title: "Cut the noise", summary: "Pick the few things that matter today.", prompt: "Here is everything on my plate—help me pick what actually matters today." },
    { title: "Tough decision", summary: "Lay out real trade-offs without excuses.", prompt: "Strip the excuses from this decision and lay out the real trade-offs." },
  ],
  nyra: [
    { title: "Fresh hooks", summary: "Three distinct openings without clichés.", prompt: "Write 3 fresh, non-generic hooks for my topic or video." },
    { title: "Draft & tighten", summary: "Shape rough notes into a crisp script.", prompt: "Help me turn this rough idea into a tight, engaging script." },
    { title: "Name & concept", summary: "Explore three clear creative directions.", prompt: "Brainstorm 3 distinct creative directions or names for my project." },
    { title: "Add voice", summary: "Turn flat prose into something memorable.", prompt: "Make this flat draft sound sharper, clearer, and more memorable." },
  ],
  kaya: [
    { title: "Weekly split", summary: "A workout routine that fits your schedule.", prompt: "Build a realistic weekly workout plan based on my schedule." },
    { title: "Everyday meals", summary: "Budget-friendly Indian high-protein ideas.", prompt: "Create a budget-friendly Indian high-protein meal plan I can stick to." },
    { title: "Balance a plate", summary: "Simple upgrades to your usual meals.", prompt: "Help me evaluate my usual meals and suggest simple upgrades." },
    { title: "Steady habits", summary: "Stay consistent with sleep and movement.", prompt: "Help me design a sustainable fitness & sleep routine without burnout." },
  ],
  artha: [
    { title: "Monthly budget", summary: "Split income across needs, wants, and savings.", prompt: "Help me split my monthly income across needs, wants, and savings." },
    { title: "SIP & compounding", summary: "Understand long-term returns with real numbers.", prompt: "Explain SIPs, index funds, and compounding simply with numbers." },
    { title: "Emergency fund", summary: "Size your safety net and plan the build.", prompt: "Calculate how much emergency fund I need and how to build it." },
    { title: "EMI & payoff", summary: "Compare debt payoff paths step by step.", prompt: "Help me compare debt payoff strategies step by step." },
  ],
  diya: [
    { title: "Kya scene hai?", summary: "Quick vibe check aur seedhi baat.", prompt: "Hii Diya! Aaj ka scene kya hai—ek quick vibe check chahiye." },
    { title: "Reply advice", summary: "Text aaya hai—soch samajh ke reply likho.", prompt: "Sun, yeh message aaya hai—bata kya reply karu?" },
    { title: "Everyday dilemma", summary: "Honest Hinglish bestie perspective.", prompt: "I need honest, practical Hinglish bestie advice on a tricky situation." },
    { title: "Reset the mood", summary: "A grounded pep talk without fake hype.", prompt: "Need an instant mood lifter and a realistic pep talk right now!" },
  ],
  default: [
    { title: "Meet the Shifts", summary: "See what each companion is built for.", prompt: "Introduce me to all the Shifts and what each one helps with." },
    { title: "Find my match", summary: "Two quick questions to pick the right Shift.", prompt: "Ask me two quick questions to match me with the right Shift right now." },
    { title: "Think something through", summary: "Talk out a decision, task, or half-formed idea.", prompt: "Help me think through a task I'm working on today." },
    { title: "Feel less scattered", summary: "Get pointed to calm focus or clarity.", prompt: "I want to be more productive and less stressed—which Shift should I talk to?" },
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
  return "Late evening";
}

function renderHeadline(isAssistant, personaKey) {
  if (isAssistant) {
    return (
      <>
        What shall we <span className="hero-accent-underline">build</span> today<span className="hero-accent-dot">.</span>
      </>
    );
  }
  switch (personaKey) {
    case "maya":
      return (
        <>
          Take a breath. What’s on your <span className="hero-accent-underline">mind</span>?
        </>
      );
    case "zenith":
      return (
        <>
          Learn deeply, one <span className="hero-accent-underline">step</span> at a time.
        </>
      );
    case "aria":
      return (
        <>
          Speak with clarity, write with <span className="hero-accent-underline">ease</span>.
        </>
      );
    case "vikram":
      return (
        <>
          Sharpen your edge for the <span className="hero-accent-underline">next move</span>.
        </>
      );
    case "neo":
      return (
        <>
          Ready to build something <span className="hero-accent-underline">solid</span>?
        </>
      );
    case "pulse":
      return (
        <>
          Cut the noise. Pick what <span className="hero-accent-underline">matters</span>.
        </>
      );
    case "nyra":
      return (
        <>
          Turn rough sparks into <span className="hero-accent-underline">sharp</span> ideas.
        </>
      );
    case "kaya":
      return (
        <>
          Steady habits, realistic <span className="hero-accent-underline">routines</span>.
        </>
      );
    case "artha":
      return (
        <>
          Clear numbers, calmer <span className="hero-accent-underline">choices</span>.
        </>
      );
    case "diya":
      return (
        <>
          Batao, aaj kya <span className="hero-accent-underline">scene</span> hai?
        </>
      );
    default:
      return (
        <>
          Aaj kaisa <span className="hero-accent-underline">mood</span> hai<span className="hero-accent-dot">?</span>
        </>
      );
  }
}

export default function EmptyHeroState({
  isAssistant,
  isAnonymousMaya = false,
  selectedPersona,
  currentAvatar,
  currentPersonaName,
  onExplore,
  chooseShift,
  onOpenMayaTools,
  onOpenAriaTools,
  ariaState,
  sendMessage,
}) {
  const greeting = useMemo(() => getTimeGreeting(), []);
  const shortName = currentPersonaName ? currentPersonaName.split(" ")[0] : "Aisha";

  const cards = useMemo(() => {
    if (isAssistant) return CURATED_SUGGESTIONS.assistant;
    if (CURATED_SUGGESTIONS[selectedPersona]) return CURATED_SUGGESTIONS[selectedPersona];

    const suggestions = SUGGESTION_CHIPS[selectedPersona] || SUGGESTION_CHIPS.default || [];
    return suggestions.slice(0, 4).map((text) => ({
      title: text,
      summary: "Start a conversation with this prompt.",
      prompt: text,
    }));
  }, [isAssistant, selectedPersona]);

  const personaSubtitle = isAssistant
    ? "A quiet workspace for questions, code, and clear thinking."
    : welcomeMessages[selectedPersona]?.en || welcomeMessages.default.en;

  const roleLabel = isAssistant
    ? "Assistant"
    : (PERSONA_BLURBS[selectedPersona]?.split("•")[0]?.trim() || shortName);

  return (
    <div className="hero-state empty-state">
      {/* Custom Monogram / Shift Mark */}
      <div className="hero-mark" aria-hidden="true">
        <ShiftAvatar
          personaKey={selectedPersona}
          isAssistant={isAssistant}
          fallbackEmoji={currentAvatar}
          size="lg"
        />
      </div>

      {/* Quiet Eyebrow */}
      <p className="hero-eyebrow">
        <span>{greeting}</span>
        <span className="hero-eyebrow-sep" aria-hidden="true">·</span>
        <span>{isAssistant ? "Assistant" : `${shortName}, ${roleLabel}`}</span>
      </p>

      {/* Warm Editorial Display Heading */}
      <h1 className="hero-title empty-title">
        {renderHeadline(isAssistant, selectedPersona)}
      </h1>

      {/* Calm Subtitle */}
      <p className="hero-subtitle empty-subtitle">
        {personaSubtitle}
      </p>

      {/* Lightweight 2x2 Outlined Suggestion Grid */}
      <div className="bento-grid suggestion-chips" role="group" aria-label="Suggested prompts">
        {cards.map((card, idx) => (
          <button
            key={idx}
            type="button"
            className="bento-card suggestion-chip"
            onClick={() => sendMessage(card.prompt)}
          >
            <strong className="bento-title">{card.title}</strong>
            <span className="bento-prompt-preview">{card.summary}</span>
          </button>
        ))}
      </div>

      {/* Maya Calm Toolkit */}
      {selectedPersona === "maya" && onOpenMayaTools && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">Calm toolkit · Private in browser</span>
          </div>
          <div className="quick-shifts-row">
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("breathe")}>
              <span>Box Breathing &amp; 5-4-3-2-1</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("cbt")}>
              <span>CBT Thought Check</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("mood")}>
              <span>Mood Tracker</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("modules")}>
              <span>Sleep &amp; Anxiety</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenMayaTools("journal")}>
              <span>Gratitude</span>
            </button>
          </div>
        </div>
      )}

      {/* Aria English Toolkit */}
      {selectedPersona === "aria" && onOpenAriaTools && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">
              Aria toolkit · {ariaState?.level ? `Level ${ariaState.level}` : "A1–C1 adaptive"}
            </span>
          </div>
          <div className="quick-shifts-row">
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("level")}>
              <span>{ariaState?.level ? `Level: ${ariaState.level}` : "Level Test (A1–C1)"}</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("word")}>
              <span>Daily Word</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("bridge")}>
              <span>Hinglish Bridge</span>
            </button>
            <button type="button" className="quick-shift-pill" onClick={() => onOpenAriaTools("talk")}>
              <span>Free Conversation</span>
            </button>
          </div>
        </div>
      )}

      {/* Quiet Shift Switcher */}
      {!isAssistant && !isAnonymousMaya && (
        <div className="hero-quick-shifts">
          <div className="quick-shifts-header">
            <span className="quick-shifts-label">Switch Shift</span>
            <button type="button" className="meet-shifts-link" onClick={onExplore}>
              <span>Browse all ({FEATURED_SHIFTS.length})</span>
              <IconChevronRight size={14} />
            </button>
          </div>
          <div className="quick-shifts-row" role="region" aria-label="Switch Shift">
            {FEATURED_SHIFTS.map((shift) => {
              const isCurrent = shift.key === selectedPersona;
              return (
                <button
                  key={shift.key}
                  type="button"
                  className={`quick-shift-pill ${isCurrent ? "active" : ""}`}
                  onClick={() => chooseShift && chooseShift(shift.key)}
                  aria-pressed={isCurrent}
                  title={`${shift.name} — ${shift.role}`}
                >
                  <span className="quick-shift-avatar" aria-hidden="true">
                    <ShiftAvatar
                      personaKey={shift.key}
                      fallbackEmoji={personaAvatars[shift.key]}
                      size="sm"
                    />
                  </span>
                  <span className="quick-shift-name">{shift.name}</span>
                  {isCurrent && <span className="quick-shift-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
