export const useMessages = () => (value: unknown) => String(value ?? "");
export const useLocale = () => (typeof document !== "undefined" ? document.documentElement.lang : "ar-SA") || "ar-SA";
const formatTag = (strings: TemplateStringsArray | Record<string, unknown> | string, ...values: unknown[]): unknown => {
  if (typeof strings === "string") return strings;
  if (!Array.isArray(strings)) return formatTag;
  return strings.reduce((acc, s, i) => acc + s + (i < values.length ? String(values[i] ?? "") : ""), "");
};
export const useGT = () => formatTag;
export const msg = formatTag;
