import { HTML_RENDER_DEFAULT_FONTS, htmlRenderTheme } from "@t3tools/shared/htmlRender";
import { useAtomMount } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";

import { appearanceFontStack } from "../appearanceFonts";
import { nishDir } from "../components/nish/text";
import { useServerConfigs } from "../state/entities";
import { previewEnvironment } from "../state/preview";
import {
  getStandardThemeColors,
  getThemeColorsForMode,
  getThemeDefinition,
  resolveThemeHalf,
  subscribeToCustomThemes,
  themeColorToHex,
  type ThemeAppearance,
} from "../themePalette";
import { useClientSettings } from "./useSettings";
import { useTheme } from "./useTheme";

const NISH_STANDARD_TOKENS: Record<
  ThemeAppearance,
  {
    readonly bg: string;
    readonly surface: string;
    readonly ink: string;
    readonly muted: string;
    readonly border: string;
  }
> = {
  light: {
    bg: "#faf8f2",
    surface: "#f0ece1",
    ink: "#12110e",
    muted: "#6a655b",
    border: "#d8d3c6",
  },
  dark: {
    bg: "#080808",
    surface: "#151515",
    ink: "#f5f3ed",
    muted: "#999999",
    border: "#2e2e2e",
  },
};

export function useHtmlRenderTheme() {
  const { theme, resolvedTheme, themeHalves } = useTheme();
  // Custom and published palettes can be edited in place, under an unchanged preference.
  const definition = useSyncExternalStore(
    subscribeToCustomThemes,
    () => getThemeDefinition(resolveThemeHalf(theme, themeHalves, resolvedTheme)),
    () => null,
  );
  const colors =
    definition === null
      ? getStandardThemeColors(resolvedTheme)
      : (getThemeColorsForMode(definition, resolvedTheme) ?? definition.colors);
  const sans = useClientSettings((settings) => settings.fontFamilySans);
  const mono = useClientSettings((settings) => settings.fontFamilyCode);
  const hexColors = Object.fromEntries(
    Object.entries(colors).map(([role, color]) => [role, themeColorToHex(color) ?? color]),
  ) as typeof colors;
  const baseTheme = htmlRenderTheme(hexColors, resolvedTheme, {
    sans: appearanceFontStack(sans, HTML_RENDER_DEFAULT_FONTS.sans),
    mono: appearanceFontStack(mono, HTML_RENDER_DEFAULT_FONTS.mono),
  });
  const nish =
    definition === null
      ? NISH_STANDARD_TOKENS[resolvedTheme]
      : {
          bg: hexColors.canvas,
          surface: hexColors.surface,
          ink: hexColors.text,
          muted: hexColors.mutedForeground,
          border: hexColors.border,
        };
  return {
    ...baseTheme,
    variables: {
      ...baseTheme.variables,
      "--nish-bg": nish.bg,
      "--nish-surface": nish.surface,
      "--nish-ink": nish.ink,
      "--nish-muted": nish.muted,
      "--nish-border": nish.border,
      "--nish-dir": nishDir,
    },
  };
}

export function useThreadHtmlPreviewTheme(threadRef: ScopedThreadRef) {
  const theme = useHtmlRenderTheme();
  const config = useServerConfigs().get(threadRef.environmentId);
  useAtomMount(
    previewEnvironment.htmlPreviewTheme(
      config?.environment.capabilities.htmlPreviewTheme === true ? threadRef : null,
      theme,
    ),
  );
}
