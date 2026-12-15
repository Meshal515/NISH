export const useMessages = () => (value: unknown) => String(value ?? "");
export const useLocale = () => (typeof document !== "undefined" ? document.documentElement.lang : "ar-SA") || "ar-SA";
