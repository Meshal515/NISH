/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ServerSettings, ServerSkillScope } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useMessages } from "gt-react";
import { CheckIcon, CopyIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react";
import { type ReactNode, useDeferredValue, useEffect, useRef, useState } from "react";

import { formatEnvironmentQueryError } from "../../state/query";
import { EMPTY_SERVER_PROVIDERS, primaryServerProvidersAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import {
  mergeProviderSkills,
  parseSkillFrontmatterPreview,
  SKILL_TEMPLATES,
  slugifySkillName,
  toggleDisabledSkillList,
  type MergedSkill,
  type SkillCategory,
  type SkillTemplate,
} from "./skillsHub.logic";
import { isArabic, nishDir } from "./text";

const L = isArabic
  ? {
      addSkill: "أضف مهارة",
      searchPlaceholder: (n: number) => `ابحث في ${n} مهارة`,
      searchLabel: "ابحث في المهارات",
      filters: {
        all: "الكل",
        active: "مفعّلة",
        paused: "متوقفة",
        user: "مخصّصة",
        system: "النظام",
      },
      scopes: {
        user: "مخصّصة",
        project: "مشروع",
        builtin: "النظام",
      },
      state: {
        on: "مفعّلة",
        off: "متوقفة",
      },
      empty: "لا توجد مهارات بعد.",
      emptyFilter: "لا توجد مهارات في هذا التصنيف.",
      emptySearch: "لا توجد مهارة بهذا الاسم.",
      createFirst: "أضف أول مهارة",
      detail: {
        status: "الحالة",
        source: "المصدر",
        agents: "الوكلاء",
        path: "المسار",
        enable: "تفعيل",
        disable: "إيقاف",
        instructions: "تعليمات SKILL.md",
        edit: "تعديل",
        save: "حفظ التعديلات",
        cancel: "إلغاء",
        delete: "حذف المهارة",
        deleteAsk: "أتحذف هذه المهارة نهائيًا؟",
        deleteConfirm: "نعم، احذفها",
        readonlyNote: "مهارة نظام أو مشروع؛ يمكنك إيقافها دون حذف ملفها.",
        loadingFile: "جارٍ قراءة الملف…",
        saved: "تم حفظ المهارة",
        deleted: (name: string) => `حُذفت ${name}`,
        toggledOn: (name: string) => `فُعّلت ${name}`,
        toggledOff: (name: string) => `أُوقفت ${name}`,
        copy: "نسخ المسار",
      },
      addSheet: {
        title: "مهارة جديدة",
        tabs: { templates: "قوالب", custom: "إنشاء", import: "استيراد" },
        add: "إضافة",
        added: "مضافة",
        slug: "المعرّف (إنجليزي)",
        slugPlaceholder: "my-skill",
        name: "الاسم",
        namePlaceholder: "مراجع الكود",
        description: "وصف مختصر",
        descriptionPlaceholder: "متى يستخدمها الوكيل؟",
        instructions: "التعليمات (Markdown)",
        instructionsPlaceholder: "# الهدف\n\nاكتب خطوات العمل هنا…",
        importHint: "الصق محتوى SKILL.md أو اختر ملف .md من جهازك.",
        pickFile: "اختر ملف .md",
        importPlaceholder: "---\nname: my-skill\ndescription: …\n---\n\n# Instructions",
        saveBtn: "إنشاء المهارة",
        slugRequired: "أدخل معرّفًا صالحًا بحروف إنجليزية صغيرة وأرقام وشرطة.",
        contentRequired: "أدخل تعليمات المهارة أولًا.",
        created: (name: string) => `أُضيفت ${name}`,
      },
      close: "إغلاق",
    }
  : {
      addSkill: "Add skill",
      searchPlaceholder: (n: number) => `Search ${n} skills`,
      searchLabel: "Search skills",
      filters: {
        all: "All",
        active: "Active",
        paused: "Off",
        user: "Custom",
        system: "Built-in",
      },
      scopes: {
        user: "Custom",
        project: "Project",
        builtin: "Built-in",
      },
      state: {
        on: "Active",
        off: "Off",
      },
      empty: "No skills yet.",
      emptyFilter: "No skills in this filter.",
      emptySearch: "No skill matches that search.",
      createFirst: "Add your first skill",
      detail: {
        status: "Status",
        source: "Source",
        agents: "Agents",
        path: "Path",
        enable: "Enable",
        disable: "Turn off",
        instructions: "SKILL.md instructions",
        edit: "Edit",
        save: "Save changes",
        cancel: "Cancel",
        delete: "Delete skill",
        deleteAsk: "Delete this skill permanently?",
        deleteConfirm: "Yes, delete",
        readonlyNote: "Built-in or project skill; turn it off instead of removing its file.",
        loadingFile: "Reading file…",
        saved: "Skill saved",
        deleted: (name: string) => `Deleted ${name}`,
        toggledOn: (name: string) => `Enabled ${name}`,
        toggledOff: (name: string) => `Turned off ${name}`,
        copy: "Copy path",
      },
      addSheet: {
        title: "New skill",
        tabs: { templates: "Templates", custom: "Create", import: "Import" },
        add: "Add",
        added: "Added",
        slug: "Identifier",
        slugPlaceholder: "my-skill",
        name: "Name",
        namePlaceholder: "Code Reviewer",
        description: "Short summary",
        descriptionPlaceholder: "When should the agent use this?",
        instructions: "Instructions (Markdown)",
        instructionsPlaceholder: "# Goal\n\nWrite clear rules here…",
        importHint: "Paste a SKILL.md document or pick a .md file from your device.",
        pickFile: "Choose .md file",
        importPlaceholder: "---\nname: my-skill\ndescription: …\n---\n\n# Instructions",
        saveBtn: "Create skill",
        slugRequired: "Enter a valid lowercase slug (letters, numbers, - or _).",
        contentRequired: "Enter skill instructions first.",
        created: (name: string) => `Added ${name}`,
      },
      close: "Close",
    };

type FilterKey = keyof typeof L.filters;
type AddMode = keyof typeof L.addSheet.tabs;

const CATEGORY_STYLE: Record<SkillCategory, { readonly bg: string; readonly fg: string; readonly icon: ReactNode }> = {
  design: {
    bg: "bg-[#F59E0B]/12 dark:bg-[#F59E0B]/16",
    fg: "text-[#B45309] dark:text-[#FBBF24]",
    icon: (
      <>
        <path d="M12 3l2.6 5.4L20.5 9.3l-4.2 4.1 1 5.9L12 16.5l-5.3 2.8 1-5.9-4.2-4.1 5.9-.9z" />
      </>
    ),
  },
  motion: {
    bg: "bg-[#8B5CF6]/12 dark:bg-[#A78BFA]/16",
    fg: "text-[#6D28D9] dark:text-[#C4B5FD]",
    icon: (
      <>
        <path d="M4 16c2.5-6.5 5.5-9.5 8-9.5s5.5 3 8 9.5" />
        <circle cx="12" cy="6.5" r="2" />
        <path d="M4 19h16" />
      </>
    ),
  },
  mobile: {
    bg: "bg-[#10B981]/12 dark:bg-[#34D399]/16",
    fg: "text-[#047857] dark:text-[#6EE7B7]",
    icon: (
      <>
        <rect x="7" y="3" width="10" height="18" rx="2.5" />
        <path d="M11 17.5h2" />
      </>
    ),
  },
  agents: {
    bg: "bg-[#0EA5E9]/12 dark:bg-[#38BDF8]/16",
    fg: "text-[#0369A1] dark:text-[#7DD3FC]",
    icon: (
      <>
        <circle cx="6" cy="12" r="2.5" />
        <circle cx="18" cy="6.5" r="2.5" />
        <circle cx="18" cy="17.5" r="2.5" />
        <path d="M8.5 11L15.5 7.5M8.5 13L15.5 16.5" />
      </>
    ),
  },
  code: {
    bg: "bg-[#6366F1]/12 dark:bg-[#818CF8]/16",
    fg: "text-[#4338CA] dark:text-[#A5B4FC]",
    icon: (
      <>
        <path d="M8.5 8L4 12l4.5 4M15.5 8L20 12l-4.5 4M13.5 5.5l-3 13" />
      </>
    ),
  },
  writing: {
    bg: "bg-[#EC4899]/12 dark:bg-[#F472B6]/16",
    fg: "text-[#BE185D] dark:text-[#F9A8D4]",
    icon: (
      <>
        <path d="M16.5 4.5l3 3L9 18l-4 1 1-4z" />
        <path d="M4 20.5h15" />
      </>
    ),
  },
};

export function SkillCategoryMark({
  category,
  size = "md",
}: {
  readonly category: SkillCategory;
  readonly size?: "md" | "lg";
}) {
  const tone = CATEGORY_STYLE[category];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center ${tone.bg} ${tone.fg} ${
        size === "lg" ? "size-[72px] rounded-[22px]" : "size-11 rounded-[14px]"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={size === "lg" ? "size-8" : "size-5"}
      >
        {tone.icon}
      </svg>
    </span>
  );
}

function SkillSheet(props: {
  readonly label: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Escape closes only the skill sheet
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      props.onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [props]);

  return (
    <div role="dialog" aria-modal aria-label={props.label} data-open="" className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        aria-label={L.close}
        tabIndex={-1}
        onClick={props.onClose}
        className="nish-sheet-scrim absolute inset-0 bg-black/45"
      />
      <div
        dir={nishDir}
        className="nish-sheet relative max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-[28px] bg-popover px-5 pt-2 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-popover-foreground"
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-9 rounded-full bg-foreground/15" />
        {props.children}
      </div>
    </div>
  );
}

function FactRow(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <span className="shrink-0 text-[13px] text-muted-foreground">{props.label}</span>
      <span className="min-w-0 text-end text-[14px] text-foreground">{props.children}</span>
    </div>
  );
}

const NO_ENV_SETTINGS = Atom.make<ServerSettings | null>(null);
const NO_ENV_PERMISSION = Atom.make(false);

export function NishSkillsHub(props: {
  readonly environmentId?: EnvironmentId | null;
  readonly query?: string;
  readonly openAddSignal?: number;
}) {
  const m = useMessages();
  const envId = props.environmentId ?? null;
  const fallbackProviders = useAtomValue(primaryServerProvidersAtom);
  const envProviders = useAtomValue(
    envId ? serverEnvironment.providersValueAtom(envId) : primaryServerProvidersAtom,
  );
  const providers = envProviders ?? fallbackProviders ?? EMPTY_SERVER_PROVIDERS;
  const settings = useAtomValue(envId ? serverEnvironment.settingsValueAtom(envId) : NO_ENV_SETTINGS);
  const canManage = useAtomValue(
    envId ? serverEnvironment.saveSkill.permissionAtom(envId) : NO_ENV_PERMISSION,
  );
  const saveSettings = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });

  const [localQuery, setLocalQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [selected, setSelected] = useState<MergedSkill | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const lastAddSignal = useRef(props.openAddSignal ?? 0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- header + opens the add skill sheet when on the Skills tab
  useEffect(() => {
    const next = props.openAddSignal ?? 0;
    if (next > lastAddSignal.current) {
      lastAddSignal.current = next;
      setAdding(true);
    }
  }, [props.openAddSignal]);

  const disabledSkills = settings?.disabledSkills ?? [];
  const allSkills = mergeProviderSkills(providers, disabledSkills);
  const effectiveQuery = props.query !== undefined ? props.query : localQuery;
  const deferredSearch = useDeferredValue(effectiveQuery).trim().toLocaleLowerCase();

  const counts = {
    all: allSkills.length,
    active: allSkills.filter((s) => s.enabled).length,
    paused: allSkills.filter((s) => !s.enabled).length,
    user: allSkills.filter((s) => s.scope === "user").length,
    system: allSkills.filter((s) => s.scope !== "user").length,
  };

  const filtered = allSkills.filter((skill) => {
    if (filter === "active" && !skill.enabled) return false;
    if (filter === "paused" && skill.enabled) return false;
    if (filter === "user" && skill.scope !== "user") return false;
    if (filter === "system" && skill.scope === "user") return false;
    if (!deferredSearch) return true;
    return `${skill.displayName} ${skill.name} ${skill.summary}`.toLocaleLowerCase().includes(deferredSearch);
  });

  const canWrite = envId !== null && canManage;

  const toggleSkill = async (skill: MergedSkill) => {
    if (!envId || !canWrite) return;
    const nextEnabled = !skill.enabled;
    const nextDisabled = toggleDisabledSkillList(disabledSkills, skill.name, nextEnabled);
    setBusyKey(`toggle:${skill.name}`);
    const result = await saveSettings({
      environmentId: envId,
      input: { patch: { disabledSkills: nextDisabled } },
    });
    setBusyKey(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: skill.displayName,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: nextEnabled ? L.detail.toggledOn(skill.displayName) : L.detail.toggledOff(skill.displayName),
    });
    if (selected?.name === skill.name) {
      setSelected({ ...skill, enabled: nextEnabled });
    }
  };

  const filterKeys: ReadonlyArray<FilterKey> = ["all", "active", "paused", "user", "system"];
  const installedSlugs = new Set(allSkills.map((s) => s.name.toLowerCase()));

  return (
    <div dir={nishDir} data-nish-skills className="flex min-h-0 flex-1 flex-col">
      {props.query === undefined ? (
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <label className="nish-store-search flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[14px] px-3">
            <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={localQuery}
              onChange={(event) => setLocalQuery(event.target.value)}
              placeholder={L.searchPlaceholder(allSkills.length)}
              aria-label={L.searchLabel}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {localQuery ? (
              <button
                type="button"
                aria-label={L.close}
                onClick={() => setLocalQuery("")}
                className="grid size-7 place-items-center rounded-full text-muted-foreground"
              >
                <XIcon className="size-3.5" />
              </button>
            ) : null}
          </label>
          {canWrite ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="nish-store-connect flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3.5 text-[13px] font-medium outline-none transition-[scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <PlusIcon aria-hidden className="size-4" />
              <span>{L.addSkill}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2">
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filterKeys.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none transition-[background-color,color,scale] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30 ${
                filter === key
                  ? "bg-foreground/12 font-medium text-foreground"
                  : "bg-[var(--nish-surface)] text-muted-foreground"
              }`}
            >
              <span>{L.filters[key]}</span>
              <span className="text-[11px] tabular-nums opacity-70">{counts[key]}</span>
            </button>
          ))}
        </div>
        {props.query !== undefined && canWrite ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="nish-store-connect flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-medium outline-none transition-[scale] duration-150 active:scale-95"
          >
            <PlusIcon aria-hidden className="size-3.5" />
            <span>{L.addSkill}</span>
          </button>
        ) : null}
      </div>

      {allSkills.length === 0 ? (
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <SkillCategoryMark category="design" size="lg" />
          <p className="text-[15px] text-muted-foreground">{L.empty}</p>
          {canWrite ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="nish-store-connect flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-medium outline-none transition-[scale] duration-150 active:scale-95"
            >
              <PlusIcon aria-hidden className="size-4" />
              {L.createFirst}
            </button>
          ) : null}
        </div>
      ) : filtered.length === 0 ? (
        <p className="px-6 py-14 text-center text-[14px] text-muted-foreground">
          {deferredSearch ? L.emptySearch : L.emptyFilter}
        </p>
      ) : (
        <ul className="flex flex-col px-4 pt-1 pb-6">
          {filtered.map((skill) => {
            const toggling = busyKey === `toggle:${skill.name}`;
            return (
              <li
                key={skill.name}
                className={`flex min-h-[68px] items-center gap-3 border-b border-foreground/[0.05] py-2.5 last:border-b-0 ${
                  skill.enabled ? "" : "opacity-65"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelected(skill)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start outline-none transition-[opacity,transform] duration-120 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-foreground/30"
                >
                  <SkillCategoryMark category={skill.category} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[15px] font-medium text-foreground">
                        <bdi>{skill.displayName}</bdi>
                      </span>
                      <span className="shrink-0 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {L.scopes[skill.scope]}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                      <span
                        aria-hidden
                        className={`size-1.5 shrink-0 rounded-full ${
                          skill.enabled ? "bg-[#7CCFA1]" : "bg-muted-foreground/45"
                        }`}
                      />
                      <span dir="auto" className="min-w-0 truncate text-start">
                        {skill.summary || (skill.enabled ? L.state.on : L.state.off)}
                      </span>
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={skill.enabled}
                  aria-label={`${skill.displayName}: ${skill.enabled ? L.detail.disable : L.detail.enable}`}
                  disabled={!canWrite || toggling}
                  onClick={() => void toggleSkill(skill)}
                  data-on={skill.enabled ? "" : undefined}
                  className="nish-toggle relative flex h-7 w-12 shrink-0 items-center rounded-full outline-none transition-colors duration-200 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-foreground/30"
                >
                  <span
                    aria-hidden
                    className="nish-toggle-thumb absolute size-[22px] rounded-full bg-background shadow-xs transition-[inset-inline-start] duration-200"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected ? (
        <SkillDetailSheet
          skill={selected}
          environmentId={envId}
          canWrite={canWrite}
          onToggle={() => void toggleSkill(selected)}
          toggling={busyKey === `toggle:${selected.name}`}
          onClose={() => setSelected(null)}
        />
      ) : null}

      {adding && envId ? (
        <AddSkillSheet
          environmentId={envId}
          installedSlugs={installedSlugs}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </div>
  );
}

function SkillDetailSheet(props: {
  readonly skill: MergedSkill;
  readonly environmentId: EnvironmentId | null;
  readonly canWrite: boolean;
  readonly onToggle: () => void;
  readonly toggling: boolean;
  readonly onClose: () => void;
}) {
  const m = useMessages();
  const readSkill = useAtomCommand(serverEnvironment.readSkill, { reportFailure: false });
  const saveSkill = useAtomCommand(serverEnvironment.saveSkill, { reportFailure: false });
  const deleteSkill = useAtomCommand(serverEnvironment.deleteSkill, { reportFailure: false });
  const { skill, environmentId } = props;
  const [content, setContent] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [editable, setEditable] = useState(skill.scope === "user");
  const [deletable, setDeletable] = useState(skill.scope === "user");
  const [resolvedScope, setResolvedScope] = useState<ServerSkillScope>(skill.scope);
  const [resolvedSlug, setResolvedSlug] = useState(slugifySkillName(skill.name) || skill.name);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads SKILL.md on sheet open
  useEffect(() => {
    if (!environmentId) return;
    let alive = true;
    setLoading(true);
    setReadError(null);
    void readSkill({ environmentId, input: { path: skill.path } }).then((result) => {
      if (!alive) return;
      setLoading(false);
      if (result._tag === "Success") {
        setContent(result.value.content);
        setDraft(result.value.content);
        setEditable(result.value.editable);
        setDeletable(result.value.deletable);
        setResolvedScope(result.value.scope);
        setResolvedSlug(result.value.slug);
      } else {
        setReadError(formatEnvironmentQueryError(result.cause, m));
      }
    });
    return () => {
      alive = false;
    };
  }, [environmentId, skill.path]);

  const handleSave = async () => {
    if (!environmentId || !draft.trim()) return;
    setSaving(true);
    const result = await saveSkill({
      environmentId,
      input: { slug: resolvedSlug, content: draft, overwrite: true },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: skill.displayName,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    setContent(draft);
    setEditing(false);
    toastManager.add({ type: "success", title: L.detail.saved });
  };

  const handleDelete = async () => {
    if (!environmentId) return;
    setDeleting(true);
    const result = await deleteSkill({
      environmentId,
      input: { path: skill.path },
    });
    setDeleting(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: skill.displayName,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    toastManager.add({ type: "success", title: L.detail.deleted(skill.displayName) });
    props.onClose();
  };

  return (
    <SkillSheet label={skill.displayName} onClose={props.onClose}>
      <div className="flex flex-col items-center pt-1 text-center">
        <SkillCategoryMark category={skill.category} size="lg" />
        <h2 className="mt-3 text-[21px] font-semibold text-foreground">
          <bdi>{skill.displayName}</bdi>
        </h2>
        <p dir="ltr" className="mt-0.5 font-mono text-[12px] text-muted-foreground">
          ${skill.name}
        </p>
        {skill.summary ? (
          <p className="mt-2 max-w-sm text-[13px] leading-5 text-muted-foreground">{skill.summary}</p>
        ) : null}
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={!props.canWrite || props.toggling}
          onClick={props.onToggle}
          className={`grid h-12 flex-1 place-items-center rounded-2xl text-[15px] font-medium outline-none transition-[scale,opacity] duration-150 active:scale-[0.98] disabled:opacity-45 ${
            skill.enabled
              ? "bg-foreground/[0.08] text-foreground ring-1 ring-inset ring-foreground/[0.08]"
              : "nish-store-connect"
          }`}
        >
          {props.toggling ? <Spinner className="size-4" /> : skill.enabled ? L.detail.disable : L.detail.enable}
        </button>
        {editable && props.canWrite && content !== null ? (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="grid h-12 shrink-0 place-items-center rounded-2xl bg-foreground/[0.08] px-5 text-[14px] font-medium text-foreground ring-1 ring-inset ring-foreground/[0.08] outline-none transition-[scale] duration-150 active:scale-[0.97]"
          >
            {editing ? L.detail.cancel : L.detail.edit}
          </button>
        ) : null}
      </div>

      <div className="mt-4 divide-y divide-foreground/[0.06]">
        <FactRow label={L.detail.status}>
          <span className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${skill.enabled ? "bg-[#7CCFA1]" : "bg-muted-foreground/45"}`} />
            {skill.enabled ? L.state.on : L.state.off}
          </span>
        </FactRow>
        <FactRow label={L.detail.source}>{L.scopes[resolvedScope]}</FactRow>
        <FactRow label={L.detail.agents}>
          <span className="flex flex-wrap justify-end gap-1">
            {skill.providers.map((provider) => (
              <span
                key={provider}
                dir="ltr"
                className="rounded-md bg-foreground/[0.06] px-2 py-0.5 text-[12px] text-foreground"
              >
                {provider}
              </span>
            ))}
          </span>
        </FactRow>
        <FactRow label={L.detail.path}>
          <button
            type="button"
            aria-label={L.detail.copy}
            onClick={() => {
              void navigator.clipboard?.writeText(skill.path).then(() => setCopied(true));
            }}
            className="flex max-w-[220px] items-center gap-1.5 text-start"
          >
            <span dir="ltr" className="truncate font-mono text-[12px]">
              {skill.path}
            </span>
            {copied ? (
              <CheckIcon className="size-3.5 shrink-0 text-[#7CCFA1]" />
            ) : (
              <CopyIcon className="size-3.5 shrink-0 text-muted-foreground" />
            )}
          </button>
        </FactRow>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[13px] font-medium text-muted-foreground">{L.detail.instructions}</span>
        </div>
        {loading ? (
          <div className="flex h-24 items-center justify-center gap-2 rounded-2xl bg-[var(--nish-surface)] text-[13px] text-muted-foreground">
            <Spinner className="size-4" />
            {L.detail.loadingFile}
          </div>
        ) : editing ? (
          <div className="flex flex-col gap-2.5">
            <textarea
              dir="auto"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={10}
              spellCheck={false}
              className="nish-store-search min-h-48 w-full rounded-2xl p-3.5 font-mono text-[13px] leading-5 outline-none"
            />
            <button
              type="button"
              disabled={saving || !draft.trim()}
              onClick={() => void handleSave()}
              className="nish-store-connect grid h-11 w-full place-items-center rounded-2xl text-[14px] font-medium transition-[scale] duration-150 active:scale-[0.98] disabled:opacity-40"
            >
              {saving ? <Spinner className="size-4" /> : L.detail.save}
            </button>
          </div>
        ) : readError !== null ? (
          <p role="alert" className="rounded-2xl bg-destructive/10 p-3.5 text-[13px] text-destructive">
            {readError}
          </p>
        ) : content !== null ? (
          <pre
            dir="auto"
            className="max-h-56 overflow-y-auto overscroll-contain rounded-2xl bg-[var(--nish-surface)] p-3.5 font-mono text-[12px] leading-5 whitespace-pre-wrap text-foreground/90 select-text"
          >
            {content}
          </pre>
        ) : null}
      </div>

      {deletable && props.canWrite ? (
        <div className="mt-4 border-t border-foreground/[0.06] pt-3">
          {askingDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 text-[13px] text-muted-foreground">{L.detail.deleteAsk}</span>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="flex h-10 items-center justify-center rounded-full bg-destructive/15 px-4 text-[13px] font-medium text-destructive active:scale-95 disabled:opacity-50"
              >
                {deleting ? <Spinner className="size-4" /> : L.detail.deleteConfirm}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setAskingDelete(false)}
                className="h-10 rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium text-foreground active:scale-95"
              >
                {L.detail.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAskingDelete(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-destructive/10 text-[14px] font-medium text-destructive outline-none transition-[scale] duration-150 active:scale-[0.98]"
            >
              <Trash2Icon aria-hidden className="size-4" />
              {L.detail.delete}
            </button>
          )}
        </div>
      ) : (
        <p className="mt-4 text-[12px] leading-5 text-muted-foreground">{L.detail.readonlyNote}</p>
      )}
    </SkillSheet>
  );
}

function AddSkillSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly installedSlugs: ReadonlySet<string>;
  readonly onClose: () => void;
}) {
  const m = useMessages();
  const saveSkill = useAtomCommand(serverEnvironment.saveSkill, { reportFailure: false });
  const [mode, setMode] = useState<AddMode>("templates");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [importText, setImportText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const installTemplate = async (template: SkillTemplate) => {
    setBusy(template.slug);
    const result = await saveSkill({
      environmentId: props.environmentId,
      input: {
        slug: template.slug,
        name: isArabic ? template.arTitle : template.enTitle,
        description: isArabic ? template.arSummary : template.enSummary,
        content: template.content,
        overwrite: false,
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: isArabic ? template.arTitle : template.enTitle,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: L.addSheet.created(isArabic ? template.arTitle : template.enTitle),
    });
    props.onClose();
  };

  const createCustom = async () => {
    const cleanSlug = slugifySkillName(slug || name);
    if (!cleanSlug) {
      toastManager.add({ type: "error", title: L.addSheet.title, description: L.addSheet.slugRequired });
      return;
    }
    if (!instructions.trim()) {
      toastManager.add({ type: "error", title: L.addSheet.title, description: L.addSheet.contentRequired });
      return;
    }
    setBusy("custom");
    const result = await saveSkill({
      environmentId: props.environmentId,
      input: {
        slug: cleanSlug,
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        content: instructions,
        overwrite: false,
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: cleanSlug,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    toastManager.add({ type: "success", title: L.addSheet.created(name.trim() || cleanSlug) });
    props.onClose();
  };

  const importSkill = async () => {
    const raw = importText.trim();
    if (!raw) {
      toastManager.add({ type: "error", title: L.addSheet.title, description: L.addSheet.contentRequired });
      return;
    }
    const parsed = parseSkillFrontmatterPreview(raw);
    const cleanSlug = slugifySkillName(slug || parsed.slug || parsed.name);
    if (!cleanSlug) {
      toastManager.add({ type: "error", title: L.addSheet.title, description: L.addSheet.slugRequired });
      return;
    }
    setBusy("import");
    const result = await saveSkill({
      environmentId: props.environmentId,
      input: {
        slug: cleanSlug,
        ...(parsed.name ? { name: parsed.name } : {}),
        ...(parsed.description ? { description: parsed.description } : {}),
        content: raw,
        overwrite: false,
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: cleanSlug,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    toastManager.add({ type: "success", title: L.addSheet.created(parsed.name || cleanSlug) });
    props.onClose();
  };

  const onFilePick = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    const parsed = parseSkillFrontmatterPreview(text);
    if (!slug) {
      setSlug(parsed.slug || slugifySkillName(file.name.replace(/\.md$/i, "")));
    }
  };

  const modes: ReadonlyArray<AddMode> = ["templates", "custom", "import"];

  return (
    <SkillSheet label={L.addSheet.title} onClose={props.onClose}>
      <h2 className="text-[19px] font-semibold text-foreground">{L.addSheet.title}</h2>
      <div role="tablist" className="mt-3 flex rounded-[14px] bg-[var(--nish-surface)] p-1">
        {modes.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={`h-9 flex-1 rounded-[11px] text-[13px] font-medium outline-none transition-[background-color,color] duration-150 ${
              mode === key ? "bg-[var(--nish-raised)] text-foreground" : "text-muted-foreground"
            }`}
          >
            {L.addSheet.tabs[key]}
          </button>
        ))}
      </div>

      {mode === "templates" ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {SKILL_TEMPLATES.map((template) => {
            const exists = props.installedSlugs.has(template.slug);
            return (
              <li
                key={template.slug}
                className="flex min-h-16 items-center gap-3 rounded-2xl bg-[var(--nish-surface)] px-3 py-2.5"
              >
                <SkillCategoryMark category={template.category} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-foreground">
                    {isArabic ? template.arTitle : template.enTitle}
                  </span>
                  <span className="block truncate text-[12px] text-muted-foreground">
                    {isArabic ? template.arSummary : template.enSummary}
                  </span>
                </span>
                {exists ? (
                  <span className="flex h-8 shrink-0 items-center gap-1 text-[12px] text-muted-foreground">
                    <CheckIcon className="size-3.5" />
                    {L.addSheet.added}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void installTemplate(template)}
                    className="nish-store-connect grid h-8 shrink-0 place-items-center rounded-full px-3.5 text-[12px] font-medium transition-[scale] duration-150 active:scale-95 disabled:opacity-45"
                  >
                    {busy === template.slug ? <Spinner className="size-3.5" /> : L.addSheet.add}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {mode === "custom" ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void createCustom();
          }}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted-foreground">{L.addSheet.name}</span>
              <input
                dir="auto"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (!slugTouched) setSlug(slugifySkillName(event.target.value));
                }}
                placeholder={L.addSheet.namePlaceholder}
                className="nish-store-search h-11 rounded-xl px-3 text-[15px] outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted-foreground">{L.addSheet.slug}</span>
              <input
                dir="ltr"
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(event.target.value);
                }}
                placeholder={L.addSheet.slugPlaceholder}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="nish-store-search h-11 rounded-xl px-3 font-mono text-[14px] outline-none"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted-foreground">{L.addSheet.description}</span>
            <input
              dir="auto"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={L.addSheet.descriptionPlaceholder}
              className="nish-store-search h-11 rounded-xl px-3 text-[15px] outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted-foreground">{L.addSheet.instructions}</span>
            <textarea
              dir="auto"
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder={L.addSheet.instructionsPlaceholder}
              rows={6}
              className="nish-store-search min-h-32 rounded-2xl p-3.5 text-[14px] leading-5 outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={busy !== null || !instructions.trim()}
            className="nish-store-connect grid h-12 place-items-center rounded-2xl text-[15px] font-medium transition-[scale] duration-150 active:scale-[0.98] disabled:opacity-40"
          >
            {busy === "custom" ? <Spinner className="size-4" /> : L.addSheet.saveBtn}
          </button>
        </form>
      ) : null}

      {mode === "import" ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void importSkill();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] text-muted-foreground">{L.addSheet.importHint}</p>
            <label className="shrink-0 cursor-pointer rounded-full bg-[var(--nish-raised)] px-3.5 py-2 text-[12px] font-medium text-foreground active:scale-95">
              {L.addSheet.pickFile}
              <input
                type="file"
                accept=".md,.txt,text/markdown"
                className="sr-only"
                onChange={(event) => void onFilePick(event.target.files?.[0])}
              />
            </label>
          </div>
          <input
            dir="ltr"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder={L.addSheet.slugPlaceholder}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="nish-store-search h-11 rounded-xl px-3 font-mono text-[14px] outline-none"
          />
          <textarea
            dir="auto"
            value={importText}
            onChange={(event) => {
              setImportText(event.target.value);
              const parsed = parseSkillFrontmatterPreview(event.target.value);
              if (parsed.slug && !slug) setSlug(parsed.slug);
            }}
            placeholder={L.addSheet.importPlaceholder}
            rows={7}
            spellCheck={false}
            className="nish-store-search min-h-36 rounded-2xl p-3.5 font-mono text-[12px] leading-5 outline-none"
          />
          <button
            type="submit"
            disabled={busy !== null || !importText.trim()}
            className="nish-store-connect grid h-12 place-items-center rounded-2xl text-[15px] font-medium transition-[scale] duration-150 active:scale-[0.98] disabled:opacity-40"
          >
            {busy === "import" ? <Spinner className="size-4" /> : L.addSheet.saveBtn}
          </button>
        </form>
      ) : null}
    </SkillSheet>
  );
}
