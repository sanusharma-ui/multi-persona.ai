export const CEFR_LEVELS = {
  A1: {
    code: "A1",
    label: "Beginner",
    desc: "Short, simple sentences & friendly Hinglish help.",
  },
  A2: {
    code: "A2",
    label: "Elementary",
    desc: "Clear everyday English & basic tenses.",
  },
  B1: {
    code: "B1",
    label: "Intermediate",
    desc: "Natural daily conversation & common phrasal verbs.",
  },
  B2: {
    code: "B2",
    label: "Upper-Intermediate",
    desc: "Confident work/social English & sharper phrasing.",
  },
  C1: {
    code: "C1",
    label: "Advanced",
    desc: "Nuanced vocabulary, idioms & precision feedback.",
  },
};

export const ARIA_LEVEL_TEST = [
  {
    id: 1,
    level: "A1",
    question: "Choose the correct sentence:",
    options: [
      "I am going to market yesterday.",
      "I went to the market yesterday.",
      "I go to market yesterday.",
    ],
    answer: 1,
  },
  {
    id: 2,
    level: "A2",
    question: "She ___ in Pune since 2022.",
    options: ["lives", "is living", "has been living"],
    answer: 2,
  },
  {
    id: 3,
    level: "B1",
    question: "I'm sorry I'm late — I got ___ in heavy traffic.",
    options: ["stuck", "sticked", "blocked inside"],
    answer: 0,
  },
  {
    id: 4,
    level: "B2",
    question: "If I ___ earlier, I wouldn't have missed the train.",
    options: ["left", "had left", "would leave"],
    answer: 1,
  },
  {
    id: 5,
    level: "C1",
    question: "Which sounds most natural in a polite work email?",
    options: [
      "Give me the file fast.",
      "I would appreciate it if you could share the file by EOD.",
      "Kindly do the needful for sending file.",
    ],
    answer: 1,
  },
];

export function scoreToCefr(score) {
  if (score <= 1) return "A1";
  if (score === 2) return "A2";
  if (score === 3) return "B1";
  if (score === 4) return "B2";
  return "C1";
}

export const DAILY_WORDS = [
  {
    word: "Consistent",
    phonetic: "/kənˈsɪs.tənt/",
    level: "A2–B1",
    meaningEn: "Doing something steadily in the same good way over time.",
    meaningHi: "Is word ka matlab hai 'lagataar bina ruke ek tarah se kaam karna'.",
    examples: [
      "Practicing English for 10 minutes daily keeps you consistent.",
      "Her work quality has been very consistent this month.",
    ],
  },
  {
    word: "Overwhelmed",
    phonetic: "/ˌoʊ.vərˈwelmd/",
    level: "B1",
    meaningEn: "Feeling like there is too much to handle at once.",
    meaningHi: "Is word ka matlab hai 'bohot zyada pressure ya kaam ki wajah se ghabra jaana'.",
    examples: [
      "I felt overwhelmed when three deadlines landed on the same day.",
      "Take a breath if you're feeling overwhelmed with study notes.",
    ],
  },
  {
    word: "Articulate",
    phonetic: "/ɑːrˈtɪk.jə.lət/",
    level: "B2",
    meaningEn: "Able to express thoughts clearly and effectively.",
    meaningHi: "Is word ka matlab hai 'apni baat ko saaf aur confident tareeke se bol paana'.",
    examples: [
      "He is very articulate during client presentations.",
      "It took me a moment to articulate what I really meant.",
    ],
  },
  {
    word: "Procrastinate",
    phonetic: "/prəˈkræs.tɪ.neɪt/",
    level: "B1–B2",
    meaningEn: "To delay doing something important until later.",
    meaningHi: "Is word ka matlab hai 'zaroori kaam ko baad ke liye taalte rehna'.",
    examples: [
      "I tend to procrastinate when a task feels too big.",
      "Stop procrastinating and finish the first two lines.",
    ],
  },
  {
    word: "Nuance",
    phonetic: "/ˈnuː.ɑːns/",
    level: "C1",
    meaningEn: "A subtle difference in meaning, tone, or expression.",
    meaningHi: "Is word ka matlab hai 'kisi baat ya tone ka chhota sa bareek farq'.",
    examples: [
      "Understanding cultural nuance makes your English sound natural.",
      "There's an important nuance between 'sorry' and 'my apologies'.",
    ],
  },
  {
    word: "Approachable",
    phonetic: "/əˈproʊ.tʃə.bəl/",
    level: "B1–B2",
    meaningEn: "Friendly and easy to talk to.",
    meaningHi: "Is word ka matlab hai 'milansaar, jisse baat karne mein hichak na ho'.",
    examples: [
      "Our new team lead is super approachable and helpful.",
      "Smiling makes you seem much more approachable.",
    ],
  },
  {
    word: "Resilient",
    phonetic: "/rɪˈzɪl.jənt/",
    level: "B2–C1",
    meaningEn: "Able to recover quickly from setbacks or difficulty.",
    meaningHi: "Is word ka matlab hai 'mushkil ke baad jaldi sambhal kar wapas khade ho jaana'.",
    examples: [
      "Small startups have to be resilient when plans change.",
      "She stayed resilient despite losing her first match.",
    ],
  },
];

export function getDailyWord(offset = 0) {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - start) / 86400000);
  const idx = Math.abs(dayOfYear + offset) % DAILY_WORDS.length;
  return DAILY_WORDS[idx];
}

export const HINGLISH_BRIDGE_IDEAS = [
  {
    hinglish: "Main kal se start karne wala tha, par ho nahi paya.",
    prompt: "Hinglish bridge: Mujhe yeh English mein natural bolna sikhayo — 'Main kal se start karne wala tha, par ho nahi paya.'",
  },
  {
    hinglish: "Mujhe boss se politely 2 din ki chhutti maangni hai.",
    prompt: "Hinglish bridge: Mujhe office ke liye politely 2 din ki leave maangne ka natural English message batao.",
  },
  {
    hinglish: "Main is baat se bilkul agree nahi karta, par rude nahi lagna.",
    prompt: "Hinglish bridge: Bina rude lage kisi se politely disagree kaise karein English mein?",
  },
];

export const FREE_TALK_TOPICS = [
  {
    title: "Aaj ka din kaisa gaya?",
    desc: "Casual daily chat — main beech mein nahi tokungi, end mein corrections dungi.",
    prompt: "Let's do free conversation practice! Ask me about how my day went, and save any grammar corrections for the end.",
  },
  {
    title: "Job / College Intro",
    desc: "Introduce yourself naturally & smoothly.",
    prompt: "Let's practice free conversation: pretend we just met at a tech meetup and ask me to introduce myself. Give corrections at the end.",
  },
  {
    title: "Coffee Shop / Travel",
    desc: "Real-life small talk & ordering confidence.",
    prompt: "Let's roleplay a friendly coffee shop conversation in English. Keep it flowing naturally and give corrections at the end.",
  },
];

const DEFAULT_ARIA_STATE = {
  level: null,
  mode: "free_talk",
  testScore: null,
  completedWords: [],
};

export function readAriaState(userId = "default") {
  const key = `shifts-aria-coach-v1:${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_ARIA_STATE };
    const parsed = JSON.parse(raw);
    return {
      level: CEFR_LEVELS[parsed?.level] ? parsed.level : null,
      mode: ["free_talk", "hinglish_bridge", "daily_word"].includes(parsed?.mode) ? parsed.mode : "free_talk",
      testScore: typeof parsed?.testScore === "number" ? parsed.testScore : null,
      completedWords: Array.isArray(parsed?.completedWords) ? parsed.completedWords : [],
    };
  } catch {
    return { ...DEFAULT_ARIA_STATE };
  }
}

export function writeAriaState(userId = "default", nextState) {
  const key = `shifts-aria-coach-v1:${userId}`;
  try {
    localStorage.setItem(key, JSON.stringify(nextState));
  } catch {
    // Ignore storage errors gracefully.
  }
  return nextState;
}
