/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import type { ServerProviderSkill } from "@t3tools/contracts";
import { SearchIcon } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { primaryServerProvidersAtom } from "../../state/server";
import { ToolsSettingsPanel } from "../settings/ToolsSettingsPanel";
import { ServiceLogo } from "./ServiceLogo";
import { isArabic, nishDir } from "./text";

const TABS = [
  { id: "connectors", label: isArabic ? "الموصلات" : "Connectors" },
  { id: "skills", label: isArabic ? "المهارات" : "Skills" },
] as const;

/** Connectors and skills, side by side (Figma 13). */
export function NishPluginsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("connectors");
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
        {tab === "connectors" ? <ToolsSettingsPanel /> : <Skills />}
      </div>
    </div>
  );
}

/** The skills the signed-in agents report; nothing here is invented or installable yet. */
export function NishSkillsList() {
  return <Skills />;
}

function Skills() {
  const providers = useAtomValue(primaryServerProvidersAtom);
  const skills = new Map<string, ServerProviderSkill>();
  for (const provider of providers) {
    for (const skill of provider.skills ?? []) {
      if (skill.enabled && !skills.has(skill.name)) skills.set(skill.name, skill);
    }
  }
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query).trim().toLocaleLowerCase();
  const all = [...skills.values()].sort((a, b) => a.name.localeCompare(b.name));
  const list = search
    ? all.filter((skill) =>
        `${skill.displayName ?? ""} ${skill.name} ${skill.shortDescription ?? skill.description ?? ""}`
          .toLocaleLowerCase()
          .includes(search),
      )
    : all;
  if (all.length === 0) {
    return (
      <p className="px-6 py-16 text-center text-sm text-muted-foreground">
        {isArabic
          ? "لا تظهر مهارات حتى تسجّل دخول وكيل."
          : "No skills yet. Sign in to an agent to see them."}
      </p>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <div className="px-4 pt-3 pb-1">
      <label className="nish-store-search flex h-11 items-center gap-2 rounded-[14px] px-3">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={isArabic ? `ابحث في ${all.length} مهارة` : `Search ${all.length} skills`}
          aria-label={isArabic ? "ابحث في المهارات" : "Search skills"}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
        />
      </label>
    </div>
    <ul className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
      {list.map((skill) => {
        const name = skill.displayName ?? skill.name;
        const about = skill.shortDescription ?? skill.description;
        return (
          <li key={skill.name} className="flex min-h-16 items-center gap-3 py-2">
            <ServiceLogo name={name} />
            <span className="min-w-0 flex-1">
              <span dir="auto" className="block truncate text-start text-[15px] font-medium">
                {name}
              </span>
              {about ? (
                <span dir="auto" className="line-clamp-2 text-start text-xs text-muted-foreground">
                  {about}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
      {list.length === 0 ? (
        <li className="py-10 text-center text-sm text-muted-foreground">
          {isArabic ? "ما لقينا مهارة بهذا الاسم." : "No skill by that name."}
        </li>
      ) : null}
    </ul>
    </div>
  );
}
