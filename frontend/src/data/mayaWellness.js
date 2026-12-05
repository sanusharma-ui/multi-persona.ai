export const INDIA_HELPLINES = [
  {
    name: "Tele-MANAS (Govt. of India)",
    number: "14416",
    alt: "1800-891-4416",
    hours: "24/7 Toll-Free (multiple languages)",
  },
  {
    name: "iCALL (TISS)",
    number: "+91 91529 87821",
    alt: null,
    hours: "Mon–Sat, 8:00 AM – 10:00 PM IST",
  },
  {
    name: "Vandrevala Foundation",
    number: "+91 9999 666 555",
    alt: "WhatsApp & Call",
    hours: "24/7 Free Crisis Support",
  },
  {
    name: "National Emergency (India)",
    number: "112",
    alt: null,
    hours: "24/7 Immediate Emergency",
  },
];

export const MAYA_DISCLAIMER =
  "Main AI hoon, licensed therapist nahi. Sirf emotional support aur self-reflection ke liye — medical diagnosis ya dawai ki salah nahi.";

export const MOOD_LEVELS = [
  { value: 1, label: "Heavy", emoji: "🌧️" },
  { value: 2, label: "Low", emoji: "☁️" },
  { value: 3, label: "Okay", emoji: "🌤️" },
  { value: 4, label: "Calm", emoji: "🌿" },
  { value: 5, label: "Good", emoji: "☀️" },
];

export const CBT_PATTERNS = [
  "All-or-nothing thinking",
  "Catastrophizing (worst-case)",
  "Self-blame / Guilt",
  "Mind reading (assuming others judge)",
  "Overgeneralizing",
];

export const GUIDED_PROMPTS = [
  "Aaj kis cheez ne sabse zyada mental energy li?",
  "Jo thought abhi pareshan kar raha hai, agar mera dost aisa sochta toh main use kya kehta?",
  "Abhi is waqt mere control mein sirf kaunsi ek chhoti cheez hai?",
  "Main khud par kis baat ke liye zyada sakht ho raha hoon?",
  "Aaj ke din mein ek cheez jo thodi bhi theek rahi, woh kya thi?",
];

export const GROUNDING_STEPS = [
  { count: 5, sense: "See", prompt: "Apne aas-paas 5 cheezein dekho (e.g. wall, light, cup)." },
  { count: 4, sense: "Touch", prompt: "4 cheezein feel karo (chair, kapda, hawa, pair zameen par)." },
  { count: 3, sense: "Hear", prompt: "3 aawazein suno (fan, traffic, apni saans)." },
  { count: 2, sense: "Smell", prompt: "2 smells notice karo (chai, hawa, soap)." },
  { count: 1, sense: "Taste", prompt: "1 taste ya paani ka ek ghoont notice karo." },
];

export const WELLNESS_MODULES = [
  {
    id: "sleep",
    title: "Sleep Wind-Down",
    tag: "Sleep",
    subtitle: "Dimag ko sone se pehle shaant karne ka 3-minute reset.",
    steps: [
      "Phone brightness low karein ya 10 min pehle side rakh dein.",
      "4-7-8 breath: 4 sec inhale, 7 sec hold, 8 sec slow exhale (3 rounds).",
      "Kal ke 2 zaroori kaam paper/notes par likh kar dimag se utaar dein.",
      "Jaw, shoulders aur aankhon ke paas ki tension dheeli chhodein.",
    ],
  },
  {
    id: "stress",
    title: "2-Min Stress Reset",
    tag: "Stress",
    subtitle: "Jab sab kuch ek saath sar par aa jaaye.",
    steps: [
      "Kandhe upar utha kar 3 sec hold karein, phir ek saath neeche gira dein.",
      "Ek lamba exhale karein — inhale se dugna lamba.",
      "Aaj ki poori list mein se sirf ONE tiny 10-minute task chunein.",
    ],
  },
  {
    id: "anxiety",
    title: "Anxiety Worry Filter",
    tag: "Anxiety",
    subtitle: "Overthinking ko 'control' aur 'park' mein baantein.",
    steps: [
      "Worry ko ek sentence mein likhein — dimag mein ghumne na dein.",
      "Poochein: Kya main agle 24 ghante mein is par koi action le sakta hoon?",
      "Agar haan -> 1 chhota step. Agar nahi -> ise 'park for later' mein daalein.",
    ],
  },
];

const EMPTY_WELLNESS = {
  moods: [],
  cbtLogs: [],
  gratitudes: [],
  worries: [],
};

export function readMayaWellness(userId = "anonymous-maya") {
  const key = `shifts-maya-wellness-v1:${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...EMPTY_WELLNESS };
    const parsed = JSON.parse(raw);
    return {
      moods: Array.isArray(parsed?.moods) ? parsed.moods : [],
      cbtLogs: Array.isArray(parsed?.cbtLogs) ? parsed.cbtLogs : [],
      gratitudes: Array.isArray(parsed?.gratitudes) ? parsed.gratitudes : [],
      worries: Array.isArray(parsed?.worries) ? parsed.worries : [],
    };
  } catch {
    return { ...EMPTY_WELLNESS };
  }
}

export function writeMayaWellness(userId = "anonymous-maya", nextData) {
  const key = `shifts-maya-wellness-v1:${userId}`;
  try {
    localStorage.setItem(key, JSON.stringify(nextData));
  } catch {
    // Ignore storage quota errors gracefully.
  }
  return nextData;
}

export function clearMayaWellness(userId = "anonymous-maya") {
  const key = `shifts-maya-wellness-v1:${userId}`;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
  return { ...EMPTY_WELLNESS };
}
