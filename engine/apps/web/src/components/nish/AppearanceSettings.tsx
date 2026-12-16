import { useRef } from "react";

import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { choosePhoto, setNishPreferences, useNishPreferences } from "./preferences";
import { NishSidebarSettings } from "./SidebarSettings";
import { useNishText } from "./text";

export function NishAppearanceSettings() {
  const { t: nishText } = useNishText();
  const { showAvatars, photo } = useNishPreferences();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <NishSidebarSettings />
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
