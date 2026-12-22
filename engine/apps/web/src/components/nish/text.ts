// NISH carries its own Arabic and English: the app's catalogs have no Arabic.
/* oxlint-disable t3code/no-untranslated-copy */
import { useLocale } from "gt-react";

import { resolveWebLocaleSelection } from "../../i18n/locales";
import { nishCopy } from "./copy";

/** Copy for the language chosen in the app (not the phone's), for the surfaces that follow it live. */
export function useNishText() {
  return nishCopy(useLocale());
}

const english = {
  changePhoto: "Change your picture",
  account: "Account",
  model: "Model",
  time: "Time",
  took: "Took",
  input: "Input tokens",
  cached: "from cache",
  output: "Output tokens",
  reasoning: "reasoning",
  price: "Approximate API price",
  unavailable: "Not reported",
  priceNote: "At public API list prices. A subscription is not billed per reply.",
  partial: "The model reported only part of its usage.",
  subagents: "Sub-agents are not included.",
  details: "Reply details",
  chatDetailsAndTasks: "Chat details and tasks",
  sideChat: "Side chat",
  untitledChat: "New chat",
  activeBrowser: "Active browser",
  agents: "Agents",
  backgroundWork: "Running in the background",
  workingNow: "Working now",
  team: "Team",
  mainAgent: "Main agent",
  sideChats: "Side chats",
  commands: "Commands",
  internalViewOnly: "Internal",
  commandLog: "Log",
  stop: "Stop",
  resume: "Start again",
  command: "Command",
  waitingOn: "Waiting",
  running: "Running",
  teamEmpty: "No agents or commands yet.",
  noLogYet: "No output yet.",
  browser: "Browser",
  files: "Files",
  changes: "Changes",
  terminal: "Terminal",
  allPanels: "All panels and tools",
  avatars: "Show pictures in chat",
  avatarsHint: "Yours beside your messages, the model's logo above its replies.",
  yourPhoto: "Your picture",
  yourPhotoHint: "Stays on this device.",
  choose: "Choose",
  remove: "Remove",
  chat: "Chat",
  signInWaiting: "Approve in the browser. You'll come back here on your own.",
  signInOpen: "Open the sign-in page again",
  signInPaste: "Didn't come back? Paste the address",
  quickTitle: "Connect a service",
  quickHint: "Tap, approve in your browser, done.",
  quickHintGateway:
    "Tap, approve in your browser, done. This also turns on the MCP gateway (beta).",
  interactiveDraftUnavailable: "Your selections weren’t added. Open the composer and try again.",
  quickConnect: "Connect",
  quickToken: "Access token",
};

const arabic: typeof english = {
  changePhoto: "غيّر صورتك",
  account: "الحساب",
  model: "النموذج",
  time: "الوقت",
  took: "المدة",
  input: "توكنز الإدخال",
  cached: "من الكاش",
  output: "توكنز الإخراج",
  reasoning: "تفكير",
  price: "سعر API التقريبي",
  unavailable: "غير متوفر",
  priceNote: "بأسعار API المعلنة. اشتراكك لا يُحاسب على كل رد.",
  partial: "أرسل النموذج جزءاً من الاستهلاك فقط.",
  subagents: "لا يشمل الوكلاء الفرعيين.",
  details: "تفاصيل الرد",
  chatDetailsAndTasks: "تفاصيل المحادثة والمهام",
  sideChat: "محادثة جانبية",
  untitledChat: "محادثة جديدة",
  activeBrowser: "المتصفح النشط",
  agents: "الوكلاء",
  backgroundWork: "يعمل في الخلفية",
  workingNow: "يعمل الآن",
  team: "الفريق",
  mainAgent: "الوكيل الرئيسي",
  sideChats: "محادثات جانبية",
  commands: "الأوامر",
  internalViewOnly: "داخلي",
  commandLog: "السجل",
  stop: "إيقاف",
  resume: "تشغيل",
  command: "أمر",
  waitingOn: "بانتظاره",
  running: "يعمل",
  teamEmpty: "لا وكلاء ولا أوامر بعد.",
  noLogYet: "لا مخرجات بعد.",
  browser: "المتصفح",
  files: "الملفات",
  changes: "التغييرات",
  terminal: "الطرفية",
  allPanels: "جميع اللوحات والأدوات",
  avatars: "إظهار الصور في المحادثة",
  avatarsHint: "صورتك بجانب رسائلك، وشعار النموذج فوق ردوده.",
  yourPhoto: "صورتك",
  yourPhotoHint: "تبقى على جهازك فقط.",
  choose: "اختر",
  remove: "حذف",
  chat: "المحادثة",
  signInWaiting: "وافق في المتصفح وستعود تلقائياً.",
  signInOpen: "فتح صفحة الدخول مرة أخرى",
  signInPaste: "لم تعد؟ الصق العنوان",
  quickTitle: "ربط خدمة",
  quickHint: "اضغط ثم وافق في المتصفح.",
  quickHintGateway: "اضغط ثم وافق في المتصفح. ستُشغّل بوابة MCP (تجريبية).",
  interactiveDraftUnavailable: "ما أُضيفت اختياراتك؛ افتح مربع الرسالة وحاول مرة ثانية.",
  quickConnect: "ربط",
  quickToken: "رمز الوصول (Token)",
};

/** The app's language setting when one was picked, otherwise the phone's. */
function chosenLanguage(): string {
  if (typeof navigator === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem("t3code:client-settings:v1");
    const picked: unknown = saved ? JSON.parse(saved).language : null;
    // the engine starts on "en" until the choice has been handed to the phone once
    const followed = window.localStorage.getItem("nish:language-follows-phone");
    if (typeof picked === "string" && picked !== "system" && (picked !== "en" || followed)) {
      return picked;
    }
  } catch {
    // unreadable settings: the phone's language still works
  }
  // The Windows app pins the browser's language to en-US; the system's own list is the one the rest of the app reads.
  return resolveWebLocaleSelection(
    "system",
    navigator.languages ?? [navigator.language],
    globalThis.window?.desktopBridge?.getPreferredSystemLanguages?.(),
  ).catalogLocale;
}

export const isArabic = chosenLanguage().startsWith("ar");

/** The whole app mirrors for Arabic. */
export const nishDir = isArabic ? "rtl" : "ltr";

/** NISH's own words, in the phone's language. */
export const nishText = isArabic ? arabic : english;

/** A chat nobody named yet carries the engine's English placeholder. */
export const nishChatTitle = (title: string) =>
  title === "Side chat"
    ? nishText.sideChat
    : title === "New thread"
      ? nishText.untitledChat
      : title;

/** An Arabic count with its noun as grammar asks: one, two, three to ten, then the rest. */
export function arabicCount(
  count: number,
  [one, two, few, many]: readonly [one: string, two: string, few: string, many: string],
): string {
  if (count === 1) return one;
  if (count === 2) return two;
  const tens = count % 100;
  return `${count} ${tens >= 3 && tens <= 10 ? few : many}`;
}
