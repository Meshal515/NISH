import { useRef } from "react";

import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { useTheme } from "../../hooks/useTheme";
import { cn } from "../../lib/utils";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { NishIcon } from "./icons";
import { choosePhoto, NISH_TONES, setNishPreferences, useNishPreferences, type NishTone } from "./preferences";
import { isArabic } from "./text";
import { useNishText } from "./text";

const TONE_NAMES: Record<NishTone, readonly [string, string]> = {
  ink: ["حبر", "Ink"],
  night: ["ليل", "Night"],
  forest: ["غابة", "Forest"],
  clay: ["طين", "Clay"],
  lilac: ["ليلك", "Lilac"],
  sand: ["رمل", "Sand"],
};
const MODES = [
  ["system", "حسب الجهاز", "Device"],
  ["dark", "داكن", "Dark"],
  ["light", "عاجي", "Ivory"],
] as const;

/** NISH's own look: light or dark, and one of six shades, shown on a piece of a real chat. */
export function NishLook() {
  const { appearanceMode, setAppearanceMode, setTheme, theme } = useTheme();
  const { tone } = useNishPreferences();
  // A theme from the library replaces NISH's shades until one is picked again.
  const ownLook = theme === "system" || theme === "light" || theme === "dark";
  return (
    <section data-nish-look="" className="space-y-6">
      <div aria-hidden className="nish-look-scene">
        <p className="nish-look-you">{isArabic ? "صمّم لي صفحة لمواقيت الصلاة" : "Build me a prayer times page"}</p>
        <p className="nish-look-who">
          <span /> Claude <b>{isArabic ? "الحساب الأول" : "First account"}</b>
        </p>
        <p className="nish-look-reply">{isArabic ? "جاهزة. عدّلت ملفين وشغّلت الاختبارات." : "Done. Two files changed, tests pass."}</p>
        <div className="nish-look-field">
          <span>{isArabic ? "اكتب لـ NISH" : "Write to NISH"}</span>
          <i>
            <NishIcon name="send" className="size-4" />
          </i>
        </div>
      </div>
      <ToggleGroup
        aria-label={isArabic ? "الوضع" : "Mode"}
        value={[appearanceMode]}
        onValueChange={(next) => {
          const mode = next[0];
          if (mode === "system" || mode === "light" || mode === "dark") setAppearanceMode(mode);
        }}
        className="w-full"
      >
        {MODES.map(([value, ar, en]) => (
          <Toggle key={value} value={value} className="flex-1">
            {isArabic ? ar : en}
          </Toggle>
        ))}
      </ToggleGroup>
      <div role="radiogroup" aria-label={isArabic ? "اللون" : "Shade"} className="grid grid-cols-6 gap-1">
        {NISH_TONES.map((value) => {
          const chosen = ownLook && tone === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => {
                if (!ownLook) setTheme(appearanceMode);
                setNishPreferences({ tone: value });
              }}
              className="group flex min-w-0 flex-col items-center gap-2 rounded-2xl py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <span data-nish-tone-dot={value} className={cn("nish-tone-dot", chosen && "nish-tone-chosen")} />
              <span className={chosen ? "text-foreground" : "text-muted-foreground"}>
                {TONE_NAMES[value][isArabic ? 0 : 1]}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function NishAppearanceSettings() {
  const { t: nishText } = useNishText();
  const { showAvatars, photo } = useNishPreferences();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <SettingsSection id="nish-chat" title={nishText.chat}>
      <SettingsRow
        title={nishText.avatars}
        description={nishText.avatarsHint}
        control={
          <Switch
            checked={showAvatars}
            onCheckedChange={(checked) => setNishPreferences({ showAvatars: Boolean(checked) })}
            aria-label={nishText.avatars}
          />
        }
      />
      <SettingsRow
        title={nishText.yourPhoto}
        description={nishText.yourPhotoHint}
        control={
          <div className="flex items-center gap-2">
            {photo ? <img src={photo} alt="" className="size-8 rounded-full" /> : null}
            <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
              {nishText.choose}
            </Button>
            {photo ? (
              <Button size="sm" variant="ghost" onClick={() => setNishPreferences({ photo: null })}>
                {nishText.remove}
              </Button>
            ) : null}
            <input
              ref={input}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void choosePhoto(file).catch(() => undefined);
              }}
            />
          </div>
        }
      />
    </SettingsSection>
    </>
  );
}
