/* oxlint-disable t3code/no-untranslated-copy */
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { PHONE_ACTIVE_AGENTS } from "@t3tools/contracts/settings";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { useThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { SettingsRow } from "../settings/settingsLayout";
import { useScopedSettings, useUpdateScopedSettings } from "../settings/useScopedSettings";
import { Button } from "../ui/button";
import { isRunning } from "./data";
import { isArabic } from "./text";

const MOST = 8;
const onPhone = () => "NishNative" in window;

/** What the engine applies for a setting of 0 (activeAgentLimit in serverRuntimeStartup.ts). */
const effective = (setting: number, phone: boolean) =>
  setting > 0 ? setting : phone ? PHONE_ACTIVE_AGENTS : 0;

/** The price of that many agents on a phone, said more firmly with every one above two. */
function warning(count: number): { readonly level: 0 | 1 | 2 | 3; readonly text: string } {
  if (count <= 2)
    return {
      level: 0,
      text: isArabic
        ? "وكيل أو وكيلان هو الأنسب للجوال. الثالث ينتظر دوره ويبدأ وحده."
        : "One or two suit a phone. A third waits its turn and starts by itself.",
    };
  if (count === 3)
    return {
      level: 1,
      text: isArabic
        ? "ثلاثة وكلاء معًا يبطئون الجوال ويسخّنونه، وقد ينقطع محرك NISH أثناء العمل."
        : "Three at once slow and heat the phone, and NISH's engine may stop while they work.",
    };
  if (count === 4)
    return {
      level: 2,
      text: isArabic
        ? "مع أربعة يوقف أندرويد المحرك غالبًا، فتنقطع المحادثات كلها. هذا العدد يناسب كمبيوتر أو سيرفر."
        : "With four Android will often stop the engine and every chat with it. This many suit a computer or a server.",
    };
  return {
    level: 3,
    text: isArabic
      ? `${count} وكلاء على الجوال: انقطاع متكرر، وحرارة عالية تستنزف البطارية وتقصّر عمرها وقد تضر الجهاز. شغّل هذا العدد على كمبيوتر أو سيرفر فقط.`
      : `${count} agents on a phone: repeated stops, and heat that drains and ages the battery and may harm the device. Run this many on a computer or a server only.`,
  };
}

/** How many agents work at once. Going above two on a phone asks again at every step. */
export function AgentLimitSettingsRow() {
  const setting = useScopedSettings().maxActiveAgents;
  const update = useUpdateScopedSettings();
  const phone = onPhone();
  const current = effective(setting, phone);
  const [asked, setAsked] = useState<number | null>(null);
  const set = (count: number) => {
    setAsked(null);
    update({ maxActiveAgents: count });
  };
  const shown = warning(asked ?? current);
  const unlimited = current === 0;
  return (
    <SettingsRow
      serverScoped
      settingKeys={["maxActiveAgents"]}
      title={isArabic ? "الوكلاء في الوقت نفسه" : "Agents at the same time"}
      control={
        <div className="flex items-center gap-1" role="group">
          <Button
            size="icon"
            variant="ghost"
            aria-label={isArabic ? "أقل" : "Fewer"}
            disabled={current === 1}
            onClick={() => set(unlimited ? MOST : current - 1)}
          >
            <MinusIcon />
          </Button>
          <output className="min-w-7 text-center text-base font-semibold tabular-nums">
            {unlimited ? "∞" : current}
          </output>
          <Button
            size="icon"
            variant="ghost"
            aria-label={isArabic ? "أكثر" : "More"}
            disabled={unlimited || current >= MOST}
            onClick={() =>
              phone && current + 1 > PHONE_ACTIVE_AGENTS ? setAsked(current + 1) : set(current + 1)
            }
          >
            <PlusIcon />
          </Button>
        </div>
      }
    >
      {phone || !unlimited ? (
        <div
          role={asked === null ? undefined : "alert"}
          className={cn(
            "mb-3 rounded-2xl text-[13px] leading-6",
            shown.level === 0 ? "text-muted-foreground" : "bg-[var(--nish-fill)] p-3.5",
            shown.level === 3 && "bg-destructive/12 text-destructive-foreground",
          )}
        >
          <p className={cn(shown.level === 2 && "font-medium")}>{shown.text}</p>
          {asked === null ? null : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setAsked(null)}>
                {isArabic ? `أبقها ${current}` : `Keep ${current}`}
              </Button>
              <Button
                variant={shown.level === 3 ? "destructive-outline" : "outline"}
                onClick={() => set(asked)}
              >
                {isArabic ? `أفهم، اجعلها ${asked}` : `I understand, make it ${asked}`}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </SettingsRow>
  );
}

/** Said instead of "starting" while a turn waits because the machine already runs its share of agents. */
export function useAgentWait(
  environmentId: EnvironmentId | undefined,
  threadId: ThreadId | undefined,
  setting: number | undefined,
): string | null {
  const shells = useThreadShells();
  const primary = usePrimaryEnvironmentId();
  const limit = effective(setting ?? 0, onPhone() && environmentId === primary);
  if (limit === 0) return null;
  const busy = shells.filter(
    (shell) =>
      shell.environmentId === environmentId && shell.id !== threadId && isRunning(shell),
  ).length;
  if (busy < limit) return null;
  if (!isArabic) return `Waiting its turn: ${busy} agents are working`;
  return busy === 1
    ? "ينتظر دوره: وكيل يعمل الآن"
    : busy === 2
      ? "ينتظر دوره: وكيلان يعملان الآن"
      : `ينتظر دوره: ${busy} وكلاء يعملون الآن`;
}
