import { UserRoundIcon } from "lucide-react";
import { useRef } from "react";

import { choosePhoto, useNishPreferences } from "./preferences";
import { useNishText } from "./text";

/** The person's picture beside their message; tapping it picks another. */
export function UserAvatar({ lead }: { lead: boolean }) {
  const { t: nishText } = useNishText();
  const { showAvatars, photo } = useNishPreferences();
  const input = useRef<HTMLInputElement>(null);
  if (!showAvatars) return null;
  // Grouped follow-ups keep the space so their bubbles stay aligned.
  if (!lead) return <span aria-hidden data-nish="you-avatar" className="invisible" />;
  return (
    <>
      <button
        type="button"
        data-nish="you-avatar avatar"
        aria-label={nishText.changePhoto}
        onClick={() => input.current?.click()}
      >
        {photo ? <img src={photo} alt="" /> : <UserRoundIcon aria-hidden />}
      </button>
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
    </>
  );
}
