/* oxlint-disable t3code/no-untranslated-copy */
import { useState } from "react";

import { useSettingsScope } from "../settings/SettingsScopeContext";
import { ToolsSettingsPanel } from "../settings/ToolsSettingsPanel";
import { NishConnectedServices } from "./ConnectedServices";
import { NishSkillsHub } from "./SkillsHub";
import { isArabic, nishDir } from "./text";

const TABS = [
  { id: "connectors", label: isArabic ? "الموصلات" : "Connectors" },
  { id: "skills", label: isArabic ? "المهارات" : "Skills" },
] as const;

/** Connectors and skills, side by side. */
export function NishPluginsPage() {
  const { environment } = useSettingsScope();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("connectors");
  const [advanced, setAdvanced] = useState(false);

  return (
    <div dir={nishDir} className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" className="mx-4 mt-2 flex shrink-0 rounded-[14px] bg-[var(--nish-surface)] p-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`h-9 flex-1 rounded-[11px] text-[13px] outline-none transition-[background-color,color] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none ${
              tab === item.id ? "bg-[var(--nish-raised)] text-foreground" : "text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div key={tab} data-nish-enter className="flex min-h-0 flex-1 flex-col">
        {tab === "connectors" ? (
          environment && !advanced ? (
            <NishConnectedServices
              environmentId={environment.environmentId}
              signInFirst={null}
              onGitHub={() => setAdvanced(true)}
              onSignInFirstHandled={() => {}}
              onExplore={() => setTab("skills")}
              onAdvanced={() => setAdvanced(true)}
            />
          ) : (
            <ToolsSettingsPanel />
          )
        ) : (
          <NishSkillsHub environmentId={environment?.environmentId ?? null} />
        )}
      </div>
    </div>
  );
}

/** Skills management hub: browse, toggle, inspect, create, edit and remove user skills. */
export function NishSkillsList() {
  const { environment } = useSettingsScope();
  return <NishSkillsHub environmentId={environment?.environmentId ?? null} />;
}
