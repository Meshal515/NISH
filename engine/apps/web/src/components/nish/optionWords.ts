// Providers name their model options in English on the wire; NISH shows them in the reader's words.
import type { ProviderOptionDescriptor } from "@t3tools/contracts";

import { effortName } from "./effortNames";
import { isArabic } from "./text";

const ARABIC: Record<string, string> = {
  reasoning: "التفكير",
  "reasoning effort": "مستوى التفكير",
  effort: "الجهد",
  thinking: "التفكير",
  "thinking level": "مستوى التفكير",
  "context window": "نافذة السياق",
  "fast mode": "الوضع السريع",
  fast: "سريع",
  standard: "عادي",
  "service tier": "فئة الخدمة",
  agent: "الوكيل",
  default: "الافتراضي",
};

const inWords = (label: string): string => ARABIC[label.toLowerCase()] ?? effortName(label);

/** The descriptor with its label and its choices' labels in the reader's words; ids and values are kept. */
export function optionInReadersWords<T extends ProviderOptionDescriptor>(descriptor: T): T {
  if (!isArabic) return descriptor;
  const label = inWords(descriptor.label);
  if (descriptor.type !== "select") return { ...descriptor, label };
  return {
    ...descriptor,
    label,
    options: descriptor.options.map((option) => ({
      ...option,
      label: effortName(option.id, inWords(option.label)),
    })),
  };
}
