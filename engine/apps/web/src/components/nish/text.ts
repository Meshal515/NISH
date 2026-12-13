// NISH carries its own Arabic and English: the app's catalogs have no Arabic.
/* oxlint-disable t3code/no-untranslated-copy */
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
  avatars: "Show pictures in chat",
  avatarsHint: "Yours beside your messages, the model's logo above its replies.",
  yourPhoto: "Your picture",
  yourPhotoHint: "Stays on this device.",
  choose: "Choose",
  remove: "Remove",
  chat: "Chat",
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
  priceNote: "بأسعار API المعلنة. اشتراكك ما يتحاسب على كل رد.",
  partial: "النموذج أرسل جزء من الاستهلاك فقط.",
  subagents: "ما يشمل الوكلاء الفرعيين.",
  details: "تفاصيل الرد",
  avatars: "إظهار الصور في المحادثة",
  avatarsHint: "صورتك جنب رسايلك، وشعار النموذج فوق ردوده.",
  yourPhoto: "صورتك",
  yourPhotoHint: "تبقى على جهازك فقط.",
  choose: "اختر",
  remove: "حذف",
  chat: "المحادثة",
};

export const isArabic = typeof navigator !== "undefined" && navigator.language.startsWith("ar");

/** NISH's own words, in the phone's language. */
export const nishText = isArabic ? arabic : english;
