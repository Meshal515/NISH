import { isArabic } from "./text";

const ARABIC: Record<string, string> = {
  minimal: "أدنى",
  low: "خفيف",
  medium: "متوسط",
  high: "عالٍ",
  xhigh: "عالٍ جداً",
  "extra high": "عالٍ جداً",
  max: "الأقصى",
};

/** An effort level in the reader's words, by its id or the provider's English label. */
export function effortName(idOrLabel: string, label = idOrLabel): string {
  return (isArabic ? ARABIC[idOrLabel.toLowerCase()] : undefined) ?? label;
}
