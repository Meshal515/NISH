import { useLocale } from "gt-react";
import { nishCopy } from "./copy";

export function useNishText() {
  return nishCopy(useLocale());
}
