import { DirectionProvider } from "@base-ui/react/direction-provider";
import { followPhoneLanguage } from "../components/nish/webSettings";
import { GTProvider } from "gt-react";
import { useSyncExternalStore, type ReactNode, useEffect } from "react";

import { getFormattingLocale, getI18nSnapshot, subscribeI18n } from "./runtime";

export function useFormattingLocale(): string | undefined {
  return useSyncExternalStore(subscribeI18n, getFormattingLocale);
}

export function I18nProvider({ children }: { readonly children: ReactNode }) {
  const { locale } = useSyncExternalStore(subscribeI18n, getI18nSnapshot);
  // GT loads each catalog itself; the runtime has it cached before it names the locale here.
  useEffect(() => void followPhoneLanguage(), []);
  return (
    // popups, sliders and arrow keys follow the reading direction
    <DirectionProvider direction={locale.startsWith("ar") ? "rtl" : "ltr"}>
      <GTProvider locale={locale}>{children}</GTProvider>
    </DirectionProvider>
  );
}
