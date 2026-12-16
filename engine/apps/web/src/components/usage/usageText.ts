import { isArabic } from "../nish/text";
export const usageText = {
  soon: isArabic ? "التجديد وشيك" : "Reset due",
  noData: isArabic ? "لا تتوفّر بيانات" : "Not reported",
  account: isArabic ? "الحساب" : "Account",
  combine: isArabic ? "دمج الحسابات" : "Combine accounts",
  full: "Full Usage",
  periods: { 1: "آخر ٢٤ ساعة", 7: "٧ أيام", 30: "٣٠ يومًا", 90: "٩٠ يومًا" },
  limits: isArabic ? "الحدود" : "Limits",
  tokens: isArabic ? "التوكنز" : "Tokens",
  cost: isArabic ? "التكلفة التقديرية" : "Est. cost",
  estimate: isArabic ? "التكلفة التقديرية" : "Estimated cost",
  total: isArabic ? "إجمالي التوكنز" : "Total tokens",
  details: isArabic ? "تفاصيل الحسابات" : "Account details",
  explanation: isArabic
    ? "تُحسب النسب حسب سعة الاشتراكات المتاحة، أو بمتوسط متساوٍ عند غياب بيانات السعة. يظهر أقرب موعد للتجديد."
    : "Each limit includes reporting accounts only, weighted by known plan capacity or averaged equally. Refill times show the earliest account reset.",
  unavailable: isArabic ? "حدود الاشتراك غير متاحة" : "No limits reported",
  empty: isArabic
    ? "لم يرسل المزوّدون المحدّدون بيانات الحصص. اختر مزوّدًا آخر أو حدّث البيانات لاحقًا."
    : "The selected providers haven’t reported subscription limits. Choose another provider or refresh later.",
  day: isArabic ? "ي" : "d",
  hour: isArabic ? "س" : "h",
  minute: isArabic ? "د" : "m",
  used: isArabic ? "المُستخدَم" : "Used",
  left: isArabic ? "المتبقّي" : "Left",
  five: isArabic ? "٥ ساعات" : "5 hours",
  weekly: isArabic ? "أسبوعي" : "Weekly",
  accounts: isArabic ? "الحسابات" : "Accounts",
  refill: isArabic ? "أقرب تجديد بعد" : "Next refill in",
} as const;
