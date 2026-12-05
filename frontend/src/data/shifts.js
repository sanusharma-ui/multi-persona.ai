export const SHIFT_DETAILS = {
  default: { category: "Start here", vibe: "Your Shifts guide for picking the right companion", prompt: "Help me pick the right Shift", icon: "✦" },
  maya: { category: "Feel", vibe: "Calm therapist-style listener for mental clarity & venting", prompt: "I need a safe space to untangle my thoughts", icon: "🤍" },
  zenith: { category: "Learn", vibe: "Patient study tutor & quizzer, step by step", prompt: "Teach me a concept and quiz me", icon: "📘" },
  aria: { category: "Learn", vibe: "Fluent English & communication coach", prompt: "Help me improve my English speaking & writing", icon: "🗣️" },
  vikram: { category: "Focus", vibe: "Mock interviews, resume reviews & career strategy", prompt: "Take a mock interview with me", icon: "💼" },
  neo: { category: "Focus", vibe: "Senior coding & debugging buddy", prompt: "Help me debug or build this", icon: "💻" },
  pulse: { category: "Focus", vibe: "Productivity & honest reality checks", prompt: "Give me a reality check and action plan", icon: "⚡" },
  nyra: { category: "Create", vibe: "Content, writing, hooks & fresh ideas", prompt: "Help me write or brainstorm ideas", icon: "✨" },
  kaya: { category: "Life", vibe: "Sustainable fitness & everyday meal planner", prompt: "Plan a realistic workout and diet for me", icon: "💪" },
  artha: { category: "Life", vibe: "Personal finance, budgeting & money clarity", prompt: "Help me plan my monthly budget", icon: "💰" },
  diya: { category: "Life", vibe: "Casual Hinglish bestie for everyday advice", prompt: "Sun, ek advice chahiye!", icon: "☕" },
};

export const ONBOARDING_PATHS = [
  { id: "feel", icon: "🤍", title: "Talk & reflect", description: "Untangle stress and thoughts with Maya", shift: "maya" },
  { id: "learn", icon: "📘", title: "Learn & practice", description: "Master topics step by step with Zenith", shift: "zenith" },
  { id: "focus", icon: "💻", title: "Code & build", description: "Debug, architect, and ship with Neo", shift: "neo" },
  { id: "career", icon: "💼", title: "Grow your career", description: "Prep interviews and resumes with Vikram", shift: "vikram" },
];

export const fallbackPersonaList = {
  default: "Aisha (App Guide) ✦",
  maya: "Maya (Therapist) 🤍",
  zenith: "Zenith (Study Tutor) 📘",
  aria: "Aria (English Coach) 🗣️",
  vikram: "Vikram (Career Coach) 💼",
  neo: "Neo (Coding Buddy) 💻",
  pulse: "Pulse (Reality Check) ⚡",
  nyra: "Nyra (Creative Writer) ✨",
  kaya: "Kaya (Fitness & Diet) 💪",
  artha: "Artha (FinBuddy) 💰",
  diya: "Diya (Hinglish Bestie) ☕",
};

export const personaAvatars = {
  default: "✦",
  maya: "🤍",
  zenith: "📘",
  aria: "🗣️",
  vikram: "💼",
  neo: "💻",
  pulse: "⚡",
  nyra: "✨",
  kaya: "💪",
  artha: "💰",
  diya: "☕",
};

export const welcomeMessages = {
  default: {
    en: "Welcome to Shifts. I’m Aisha, your guide—tell me what you’re working on or feeling, and I’ll point you to the best companion.",
  },
  maya: {
    en: "Hi, I’m Maya. Take a breath—there’s no rush here. What’s been weighing on your mind?",
  },
  zenith: {
    en: "Hello! I’m Zenith. Share any topic, problem, or notes, and we’ll break it down step by step.",
  },
  aria: {
    en: "Hey there, I’m Aria! Write in English or Hinglish—we’ll polish your fluency, grammar, and confidence together.",
  },
  vikram: {
    en: "Hi, I’m Vikram. Ready to prep for an interview, sharpen your resume, or map your next career move?",
  },
  neo: {
    en: "Neo online. Drop the bug, code snippet, or idea—let’s build and debug it cleanly.",
  },
  pulse: {
    en: "Pulse here. Tell me what you’re avoiding or stuck on—I’ll give you a clear reality check and next step.",
  },
  nyra: {
    en: "Nyra here! Give me a rough thought, topic, or draft, and let’s turn it into something sharp.",
  },
  kaya: {
    en: "Hey, I’m Kaya! Tell me your fitness goal, schedule, and food preferences—we’ll build something sustainable.",
  },
  artha: {
    en: "Hi, I’m Artha (FinBuddy). Share your income, expense, or money question and let’s make the numbers clear.",
  },
  diya: {
    en: "Hii! Diya here ☕ bata kya scene hai aaj—kya chal raha hai life mein?",
  },
};

export const PERSONA_BLURBS = {
  default: "App Guide • Find the right Shift",
  maya: "Therapist • Mental clarity & venting",
  zenith: "Study Tutor • Step-by-step learning & quizzes",
  aria: "English Coach • Fluency, grammar & emails",
  vikram: "Career Coach • Mock interviews & resumes",
  neo: "Coding Buddy • Debugging & clean code",
  pulse: "Productivity • Reality checks & focus",
  nyra: "Creative Writer • Content, scripts & ideas",
  kaya: "Fitness & Diet • Workouts & meal plans",
  artha: "FinBuddy • Budgeting & money clarity",
  diya: "Hinglish Bestie • Everyday advice & banter",
};

export const SUGGESTION_CHIPS = {
  default: ["Help me pick a Shift", "What can each Shift do?", "Ask a quick question"],
  maya: ["I'm feeling overwhelmed", "Help me stop overthinking", "I just want to vent"],
  zenith: ["Explain a topic simply", "Quiz me on a subject", "Help me make revision notes"],
  aria: ["Fix my email draft", "Practice spoken English", "Upgrade this sentence"],
  vikram: ["Take a mock interview", "Review my resume bullets", "Plan my career switch"],
  neo: ["Debug this error", "Review my code", "Design an app architecture"],
  pulse: ["Give me a reality check", "Help me beat procrastination", "Prioritize my tasks"],
  nyra: ["Write 3 viral hooks", "Brainstorm content ideas", "Polish my script"],
  kaya: ["Build a home workout plan", "Make an Indian high-protein meal plan", "Fix my daily routine"],
  artha: ["Create a monthly budget", "Explain SIP vs FD simply", "Plan my debt payoff"],
  diya: ["Bestie advice chahiye", "Help me reply to this text", "Aaj ka vibe check"],
};
