import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./phone.css";

const params = new URLSearchParams(location.search);
const mode = params.get("mode") ?? "extensions"; // extensions | skills | activity | sheets | artifacts | drawer | sidebar-settings
document.documentElement.lang = params.get("lang") ?? "ar-SA";
document.documentElement.dir = document.documentElement.lang.startsWith("ar") ? "rtl" : "ltr";
if (params.get("theme") === "light") document.documentElement.classList.remove("dark");

const skillContents: Record<string, string> = {
  "/root/.claude/skills/impeccable/SKILL.md": `---\nname: impeccable\ndescription: Award-winning frontend craft, critique, polish, and tactile micro-interactions.\n---\n\n# Impeccable\n\n- Check contrast, spacing, optical alignment, and states.\n- Verify every screen at mobile 360px and desktop 1280px.`,
  "/root/.claude/skills/android-app/SKILL.md": `---\nname: android-app\ndescription: Build, sign, install and test Android APKs directly on the phone.\n---\n\n# Android App\n\nCompile, package, install_apk, and walk through screens on real hardware.`,
  "/root/.claude/skills/animate/SKILL.md": `---\nname: animate\ndescription: Purposeful motion design with calibrated curves, spring physics, and interruptibility.\n---\n\n# Animate\n\nKeep UI motion under 250ms ease-out and respect prefers-reduced-motion.`,
  "/root/.claude/skills/mobile-native/SKILL.md": `---\nname: mobile-native\ndescription: Make web views feel truly native on mobile with dvh, safe areas, and touch feedback.\n---\n\n# Mobile Native\n\nEliminate tap highlight flashes, sticky hover, and input zoom.`,
  "/root/.nish/data/projects/nish/.agents/skills/nish-product-design-authority/SKILL.md": `---\nname: nish-product-design-authority\ndescription: Design and verify NISH phone experiences across Android shell and WebView.\n---\n\n# NISH Product Design Authority`,
  "/root/.nish/antigravity-acp/builtin/skills/run-workflow/SKILL.md": `---\nname: run-workflow\ndescription: Orchestrate parallel multi-agent Python workflows cleanly.\n---\n\n# Run Workflow`,
};

let rerenderRoot: (() => void) | null = null;
(window as unknown as { __lab: object }).__lab = {
  settings: {
    mcpGatewayEnabled: true,
    mcpServers: {},
    disabledSkills: ["run-workflow"],
  },
  providers: [
    {
      driver: "claudeAgent",
      displayName: "Claude",
      skills: [
        { name: "impeccable", displayName: "Impeccable Design", description: "Award-winning frontend craft, critique, polish, and tactile micro-interactions.", path: "/root/.claude/skills/impeccable/SKILL.md", enabled: true },
        { name: "animate", displayName: "Motion & Animate", description: "Purposeful motion design with calibrated curves and interruptibility.", path: "/root/.claude/skills/animate/SKILL.md", enabled: true },
        { name: "android-app", displayName: "Android APK Builder", description: "Build, sign, install and verify Android APKs directly on your phone.", path: "/root/.claude/skills/android-app/SKILL.md", enabled: true },
        { name: "mobile-native", displayName: "Mobile Native Feel", description: "Eliminate web tells on phones: safe areas, touch-action, dvh, and tap feedback.", path: "/root/.claude/skills/mobile-native/SKILL.md", enabled: true },
      ],
    },
    {
      driver: "antigravity",
      displayName: "Antigravity",
      skills: [
        { name: "impeccable", displayName: "Impeccable Design", description: "Award-winning frontend craft.", path: "/root/.claude/skills/impeccable/SKILL.md", enabled: true },
        { name: "nish-product-design-authority", displayName: "NISH Design Authority", description: "Protected product rules and Quiet Geometry tokens for NISH.", path: "/root/.nish/data/projects/nish/.agents/skills/nish-product-design-authority/SKILL.md", enabled: true },
        { name: "run-workflow", displayName: "Workflow Orchestrator", description: "Fan out multi-agent Python pipelines with aggregation.", path: "/root/.nish/antigravity-acp/builtin/skills/run-workflow/SKILL.md", enabled: true },
      ],
    },
  ],
  skillContents,
  servers: { enabled: true, servers: [] },
  onMutate: () => rerenderRoot?.(),
};

const { NishExtensionsPage, NishExtensionsActions } = await import("../src/components/nish/Extensions");
const { NishSkillsHub } = await import("../src/components/nish/SkillsHub");
const { NishActivityIcon, NishWorkingMark, FileTypeBadge, FileDiffCounts, formatCompactActivityPath } = await import(
  "../src/components/nish/ActivityIcon"
);
const { NishIcon, NishLogo } = await import("../src/components/nish/icons");
const { initNishPhoneEnv } = await import("../src/components/nish/phoneEnv");
initNishPhoneEnv();
const { NishFileArtifactCard } = await import("../src/components/nish/FileArtifactCard");
const { NishInteractiveBlock } = await import("../src/components/nish/InteractiveBlock");
const { NishFileRowCard, NishFilesModeBar } = await import("../src/components/nish/NishFilesHub");
const { NishDiffJumpStrip, NishDiffOptionsButton } = await import(
  "../src/components/nish/NishDiffChrome"
);
const {
  classifyNishFileKind,
  matchesNishFileFilter,
  toggleNishPinnedFile,
  useNishPinnedFiles,
} = await import("../src/components/nish/fileLibraryStore");
const { NishThreadStatusBadge, nishThreadStatusRailClass } = await import(
  "../src/components/nish/ThreadStatusBadge"
);
const { setNishPreferences, useNishPreferences } = await import("../src/components/nish/preferences");
const { ModalOverlayLayerContext } = await import("../src/components/ui/portal-container");
const { Spinner } = await import("../src/components/ui/spinner");
const { MiddleTruncate } = await import("../src/components/ui/middle-truncate");
const {
  Combobox,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} = await import("../src/components/ui/combobox");
const { Popover, PopoverPopup, PopoverTrigger } = await import("../src/components/ui/popover");
const { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } = await import("../src/components/ui/menu");
const { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } = await import("../src/components/ui/select");
const { Switch } = await import("../src/components/ui/switch");
const { Button } = await import("../src/components/ui/button");
const { observeVisibleAnimation } = await import("../src/lib/visibleAnimation");
const {
  CheckIcon,
  EllipsisIcon,
  FolderTreeIcon,
  GitBranchIcon,
  GitCompareArrowsIcon,
  Globe2Icon,
  Maximize2Icon,
  CopyIcon,
  DownloadIcon,
  FolderIcon,
  PanelTopCloseIcon,
  PanelTopOpenIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
  XIcon,
} = await import("lucide-react");

// 1. Live Activity + Long-chat continuous SVG motion + RTL avatar
function ActivityShowcase() {
  const [cleanupTested, setCleanupTested] = useState(false);
  const rows = [
    { icon: "brain" as const, verb: "يفكّر", cmd: "تحليل بنية السايدبار وحالة المحادثات الطويلة", live: true, thinkingLine: true },
    { icon: "eye" as const, verb: "قرأ", file: "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/Drawer.tsx", live: true, note: "row.active=true (بعد انتهاء read_file السريع)" },
    { icon: "square-pen" as const, verb: "يعدّل", file: "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/ThreadStatusBadge.tsx", live: true, add: 86, del: 4 },
    { icon: "square-pen" as const, verb: "أنشأ", file: "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/SidebarSettings.tsx", live: false, add: 142, del: 0 },
    { icon: "eye" as const, verb: "قرأ", file: "/root/.nish/data/userdata/providers/antigravity/7be9b928/config/skills/impeccable/SKILL.md", live: false },
    { icon: "square-pen" as const, verb: "عدّل", file: "/root/.nish/data/projects/nish/engine/nish/brand/nish.css", live: false, add: 48, del: 6 },
    { icon: "terminal" as const, verb: "يشغّل", cmd: "vp test run ThreadStatusBadge.test.ts", live: true },
    { icon: "search" as const, verb: "يبحث في", cmd: "Drawer · SidebarThreadRow · Popover", live: true },
    { icon: "globe" as const, verb: "يتصفّح", cmd: "github.com/Meshal515/NISH", live: true },
    { icon: "hammer" as const, verb: "ينفّذ", cmd: "mcp:github.list_runs", live: true },
    { icon: "bot" as const, verb: "وكيل", cmd: "فحص التعديلات والشاشات", live: true },
    { icon: "list-todo" as const, verb: "مهام", cmd: "5 / 7 مكتملة", live: true },
  ];
  return (
    <div dir={document.documentElement.dir} className="mx-auto flex min-h-dvh max-w-md flex-col bg-background px-4 pt-4 pb-8 text-foreground">
      <div className="mb-4 flex items-center justify-between border-b border-border/60 pb-3">
        <h1 className="text-[16px] font-semibold">سجل النشاط المباشر</h1>
        <span className="rounded-full bg-[var(--nish-surface)] px-2.5 py-1 text-[11px] text-muted-foreground">مباشر · SVG ملون</span>
      </div>

      {/* Real RTL user row + avatar placement verification */}
      <div data-nish="you-row" className="mb-4 flex flex-col items-end gap-1">
        <button type="button" data-nish="you-avatar avatar" aria-label="تغيير الصورة">
          <span className="text-[11px] font-semibold">م</span>
        </button>
        <div
          data-user-message-bubble=""
          className="bg-message max-w-[80%] rounded-[20px] px-4 py-3 text-[14px] leading-relaxed ring-1 ring-inset ring-border"
        >
          اضبط السايدبار الطويل والـ SVGs تبقى تتحرك بسلاسة حتى بين الأدوات السريعة.
        </div>
      </div>

      {/* visibleAnimation cleanup guard element */}
      <div
        data-cleanup-probe=""
        ref={cleanupTested ? undefined : observeVisibleAnimation}
        className="sr-only"
      >
        probe
      </div>
      <button
        type="button"
        data-toggle-cleanup=""
        onClick={() => setCleanupTested((v) => !v)}
        className="sr-only"
      >
        toggle cleanup
      </button>

      {/* WorkingTimelineRow with genuine geometric animated NishWorkingMark + Spinner */}
      <div className="border-b border-border/60 py-2.5">
        <div className="flex items-center justify-between gap-2.5 text-[14px] text-muted-foreground tabular-nums">
          <span className="flex items-center gap-2.5">
            <NishWorkingMark size="md" />
            <span className="font-medium text-foreground/90">
              يعمل منذ <bdi>55 ث</bdi>
            </span>
          </span>
          <Spinner size="sm" />
        </div>
      </div>

      {/* Live + settled colored activity rows with NISH signature angled semantic shimmer */}
      <div className="mt-2.5 flex flex-col gap-2">
        {rows.map((r, i) => (
          <div
            key={i}
            data-nish-activity-row={r.icon}
            className={`relative flex min-h-8 items-center gap-2.5 overflow-hidden rounded-xl px-2 py-1 text-[13.5px] ${
              r.live ? "bg-[var(--nish-surface)]/75" : ""
            }`}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              <NishActivityIcon name={r.icon} className="size-[18px]" moving={r.live} />
            </span>
            <span className="relative flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
              <span className={r.live ? "shrink-0 font-medium text-foreground" : "shrink-0 text-muted-foreground"}>
                {r.verb}
              </span>
              {r.file ? (
                <>
                  <FileTypeBadge path={r.file} />
                  <bdi dir="ltr" className="min-w-0 truncate text-foreground/90">
                    {formatCompactActivityPath(r.file, "/root/.nish/data/projects/nish")}
                  </bdi>
                  {"add" in r && r.add !== undefined ? (
                    <FileDiffCounts additions={r.add} deletions={r.del ?? 0} />
                  ) : null}
                </>
              ) : (
                <bdi dir="auto" className="min-w-0 truncate text-muted-foreground">
                  {r.cmd}
                </bdi>
              )}
              {r.live ? (
                <span aria-hidden className="live-activity-focus pointer-events-none absolute inset-y-0 select-none">
                  <span className="live-activity-focus-counter block">
                    <span className="live-activity-focus-aligned block">
                      <span className="nish-shimmer-text font-medium">{r.verb}</span>
                    </span>
                  </span>
                </span>
              ) : null}
            </span>
            {r.live ? <NishWorkingMark size="sm" className="opacity-80" /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

// 2. Mobile Bottom Sheets Showcase: BranchPicker Combobox + Usage Codex Popover + Chat Menu
const BRANCHES = [
  { name: "design/nish-canvas", current: true, remote: false },
  { name: "redesign", current: false, remote: false },
  { name: "main", current: false, remote: false },
  { name: "nish/design/nish-canvas", current: false, remote: true },
  { name: "origin/feature/sidebar-status-svg", current: false, remote: true },
  { name: "origin/main", current: false, remote: true },
];

function SheetsShowcase() {
  const [branch, setBranch] = useState("design/nish-canvas");
  const [branchQuery, setBranchQuery] = useState("");
  const filteredBranches = BRANCHES.filter((b) =>
    b.name.toLowerCase().includes(branchQuery.trim().toLowerCase()),
  );

  return (
    <div dir={document.documentElement.dir} className="mx-auto flex min-h-dvh max-w-md flex-col bg-background px-4 pt-5 pb-10 text-foreground">
      <header className="mb-5 flex items-center justify-between border-b border-border/60 pb-3">
        <div>
          <h1 className="text-[18px] font-semibold">أوراق الجوال الموحّدة</h1>
          <p className="text-xs text-muted-foreground">الفروع · تفاصيل الاستهلاك · القوائم</p>
        </div>
        <span className="rounded-full bg-[var(--nish-surface)] px-2.5 py-1 text-[11px] text-muted-foreground">
          Bottom Sheets
        </span>
      </header>

      <div className="flex flex-col gap-3">
        {/* Real BranchPicker Combobox with MiddleTruncate */}
        <div className="rounded-[20px] border border-border/75 bg-[var(--nish-surface)] p-4">
          <p className="mb-2 text-xs text-muted-foreground">مُنتقي الفروع (اتجاه LTR صحيح + ورقة سفلية)</p>
          <Combobox
            items={filteredBranches}
            value={BRANCHES.find((b) => b.name === branch) ?? BRANCHES[0]}
            onValueChange={(next) => {
              if (next) setBranch(next.name);
            }}
            inputValue={branchQuery}
            onInputValueChange={setBranchQuery}
            itemToStringLabel={(item) => item.name}
          >
            <ComboboxTrigger
              render={
                <Button
                  data-open-branch-sheet=""
                  variant="outline"
                  className="h-11 w-full justify-between rounded-xl px-3.5"
                />
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                <GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
                <MiddleTruncate value={branch} className="font-mono text-[13.5px]" />
              </span>
              <span className="text-xs text-muted-foreground">تغيير</span>
            </ComboboxTrigger>
            <ComboboxPopup>
              <ComboboxSearchInput placeholder="ابحث في الفروع..." />
              <ComboboxList>
                {(item) => (
                  <ComboboxItem key={item.name} value={item}>
                    <div className="flex w-full min-w-0 items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
                        <MiddleTruncate value={item.name} className="font-mono text-[13.5px]" />
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        {item.current ? (
                          <span className="rounded-full bg-[#4ADE80]/15 px-2 py-0.5 text-[11px] font-medium text-[#15803D] dark:text-[#6EE7A0]">
                            الحالي
                          </span>
                        ) : item.remote ? (
                          <span>بعيد</span>
                        ) : null}
                        {item.name === branch ? <CheckIcon className="size-4 text-foreground" /> : null}
                      </span>
                    </div>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
        </div>

        {/* Real Usage Quota Detail Popover (fixed Arabic + BiDi + full-width bottom sheet) */}
        <div className="rounded-[20px] border border-border/75 bg-[var(--nish-surface)] p-4">
          <p className="mb-2 text-xs text-muted-foreground">تفاصيل استهلاك Codex (بلا قصّ + اتجاه عربي صحيح)</p>
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  data-open-usage-sheet=""
                  variant="outline"
                  className="h-12 w-full justify-between rounded-xl px-3.5"
                />
              }
            >
              <span className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-full border-2 border-[#60BFFF] text-xs font-semibold tabular-nums">
                  1
                </span>
                <span className="text-start">
                  <span className="block text-sm font-semibold">Codex</span>
                  <span className="block text-[11px] text-muted-foreground">↻ 42 د</span>
                </span>
              </span>
              <span className="text-end text-xs tabular-nums">
                <span className="block font-semibold">100% المُستخدَم</span>
                <span className="block text-muted-foreground">0% المتبقّي</span>
              </span>
            </PopoverTrigger>
            <PopoverPopup side="top" sideOffset={6}>
              <div
                dir="rtl"
                data-usage-popover-body=""
                className="flex w-full flex-col gap-3 text-[13px] sm:w-76 sm:gap-2.5 sm:text-xs"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                    <span className="grid size-6 place-items-center rounded-full bg-[#60BFFF]/15 font-mono text-[10px] font-bold text-[#0284C7] dark:text-[#60BFFF]">
                      CO
                    </span>
                    <span className="truncate">Codex</span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">m***@example.com</span>
                </div>
                <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">الخطة</span>
                    <span className="min-w-0 text-end font-medium text-foreground">
                      <bdi dir="auto">ChatGPT Plus Subscription</bdi>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">تم تسجيل الدخول</span>
                    <span className="min-w-0 text-end font-medium text-foreground">
                      <bdi dir="auto">Mshal</bdi>
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">المستخدَم</span>
                    <span className="min-w-0 text-end font-medium text-foreground tabular-nums">
                      <bdi dir="ltr">100%</bdi>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">يتجدد</span>
                    <span className="min-w-0 text-end font-medium text-foreground tabular-nums">
                      <bdi dir="auto">5:37 م · بعد 42 د</bdi>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">معدل متوازن</span>
                    <span className="min-w-0 text-end font-medium text-foreground tabular-nums">
                      <bdi dir="ltr">86%</bdi> مستهلك حتى الآن
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 py-0.5">
                    <span className="shrink-0 text-muted-foreground">يسترجع</span>
                    <span className="min-w-0 text-end font-medium text-foreground tabular-nums">
                      <bdi dir="ltr">+100%</bdi> من الحصة
                    </span>
                  </div>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
        </div>

        {/* Real Select Picker (Settings dropdown -> full-width NISH bottom sheet on phones) */}
        <div className="rounded-[20px] border border-border/75 bg-[var(--nish-surface)] p-4">
          <p className="mb-2 text-xs text-muted-foreground">قائمة اختيار الإعدادات (Select ← ورقة سفلية)</p>
          <Select defaultValue="enter">
            <SelectTrigger
              data-open-select-sheet=""
              className="h-11 w-full rounded-xl px-3.5"
              aria-label="اختصار الإرسال"
            >
              <SelectValue>Enter للإرسال المباشر</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="enter">Enter للإرسال المباشر</SelectItem>
              <SelectItem value="mod-enter-multiline">Ctrl + Enter للأسطر المتعددة</SelectItem>
              <SelectItem value="mod-enter">Ctrl + Enter للإرسال دائمًا</SelectItem>
            </SelectPopup>
          </Select>
        </div>

        {/* Real Chat / Plan Actions Menu */}
        <div className="rounded-[20px] border border-border/75 bg-[var(--nish-surface)] p-4">
          <p className="mb-2 text-xs text-muted-foreground">قائمة الإجراءات (⋯ تتحول لورقة سفلية)</p>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  data-open-menu-sheet=""
                  variant="outline"
                  className="h-11 w-full justify-between rounded-xl px-3.5"
                />
              }
            >
              <span>خيارات المحادثة والخطة</span>
              <EllipsisIcon className="size-4 text-muted-foreground" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem>
                <CopyIcon className="size-4" />
                <span>نسخ إلى الحافظة</span>
              </MenuItem>
              <MenuItem>
                <DownloadIcon className="size-4" />
                <span>تنزيل كـ Markdown</span>
              </MenuItem>
              <MenuItem>
                <FolderIcon className="size-4" />
                <span>حفظ في مساحة العمل</span>
              </MenuItem>
              <MenuSeparator />
              <MenuItem variant="destructive">
                <span>أرشفة المحادثة</span>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
    </div>
  );
}

// 3. NISH HTML Artifact Card (with Copy / Download / Frameless Canvas) + Arabic Reasoning + Proposed Plan Card
function ArtifactsShowcase() {
  const [expanded, setExpanded] = useState(false);
  const [frameless, setFrameless] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [copiedThinking, setCopiedThinking] = useState(false);

  return (
    <div dir={document.documentElement.dir} className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 bg-background px-4 pt-5 pb-10 text-foreground">
      <header className="flex items-center justify-between border-b border-border/60 pb-3">
        <div>
          <h1 className="text-[18px] font-semibold">بطاقات المحادثة · NISH</h1>
          <p className="text-xs text-muted-foreground">HTML التفاعلي الحر · التفكير والترجمة · بطاقة الخطة</p>
        </div>
      </header>

      {/* NISH HTML Artifact Card (mirrors upgraded HtmlRenderFrame.tsx) */}
      <div
        data-nish-artifact="html"
        data-nish-frameless={frameless ? "true" : "false"}
        className="group/html-render relative overflow-hidden rounded-[22px] border border-border/80 bg-[var(--nish-surface)]"
      >
        {frameless ? (
          <div className="pointer-events-none absolute top-2 end-2 z-10 flex items-center gap-0.5 rounded-full border border-border/70 bg-[var(--nish-surface)]/85 p-0.5 shadow-sm backdrop-blur-md">
            <button
              type="button"
              data-toggle-frameless=""
              aria-label="إظهار الشريط"
              onClick={() => setFrameless(false)}
              className="pointer-events-auto grid size-7 place-items-center rounded-full text-foreground"
            >
              <PanelTopOpenIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="ملء الشاشة"
              className="pointer-events-auto grid size-7 place-items-center rounded-full text-foreground"
            >
              <Maximize2Icon className="size-3.5" />
            </button>
          </div>
        ) : (
          <div dir="rtl" className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-5 shrink-0 text-[#C2410C] dark:text-[#FB923C]"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M8 7l-5 5 5 5" />
                <path d="M16 7l5 5-5 5" />
                <path d="M13.5 5l-3 14" />
              </svg>
              <div className="flex min-w-0 flex-col">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[13.5px] font-semibold text-foreground">لوحة أداء الهاتف</span>
                  <span className="shrink-0 font-mono text-[10.5px] font-semibold tracking-wider text-[#C2410C] dark:text-[#FB923C]">
                    HTML
                  </span>
                </div>
                <span className="text-[11px] text-muted-foreground">بطاقة تفاعلية حرة</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="نسخ HTML"
                onClick={() => setCopiedHtml(true)}
                className="size-8 rounded-full"
              >
                {copiedHtml ? <CheckIcon className="size-3.5 text-[#16A34A]" /> : <CopyIcon className="size-3.5" />}
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="تنزيل HTML" className="size-8 rounded-full">
                <DownloadIcon className="size-3.5" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                data-toggle-frameless=""
                aria-label="وضع اللوحة الكاملة"
                onClick={() => setFrameless(true)}
                className="size-8 rounded-full"
              >
                <PanelTopCloseIcon className="size-3.5" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="ملء الشاشة"
                className="size-8 rounded-full text-muted-foreground hover:text-foreground"
              >
                <Maximize2Icon className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
        <div className="bg-background p-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { k: "الإطارات", v: "120Hz", tone: "text-[#16A34A] dark:text-[#6EE7A0]" },
              { k: "الذاكرة", v: "3.1 GB", tone: "text-[#0284C7] dark:text-[#60BFFF]" },
              { k: "الاستجابة", v: "14 ms", tone: "text-[#B45309] dark:text-[#F5B759]" },
            ].map((m) => (
              <div key={m.k} className="rounded-2xl border border-border/60 bg-[var(--nish-surface)] p-2.5">
                <div dir="ltr" className={`font-mono text-[15px] font-bold tabular-nums ${m.tone}`}>{m.v}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{m.k}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex h-16 items-end gap-1.5 rounded-xl bg-[var(--nish-surface)] p-2.5">
            {[38, 62, 54, 78, 92, 86, 95, 89, 98, 94].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-t-md bg-gradient-to-t from-[#60BFFF]/50 to-[#60BFFF]"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* NISH Automatic Background Translated Reasoning (zero manual translate/original buttons, only subtle Copy icon) */}
      <div
        data-nish-thinking-card=""
        className="overflow-hidden rounded-[20px] bg-[var(--nish-surface)] p-3.5"
      >
        <div dir="rtl" className="mb-2 flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground/85">
            <NishActivityIcon name="brain" className="size-4" />
            <span>فكّر لمدة 6 ثوانٍ</span>
          </div>
          <button
            type="button"
            onClick={() => setCopiedThinking(true)}
            aria-label="نسخ التفكير"
            className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
          >
            {copiedThinking ? <CheckIcon className="size-3.5 text-[#16A34A]" /> : <CopyIcon className="size-3.5" />}
          </button>
        </div>
        <div
          dir="rtl"
          className="text-[12.5px] leading-relaxed text-muted-foreground [unicode-bidi:plaintext]"
        >
          الالتزام بمبدأ التوسّع: توحيد بطاقات <bdi dir="ltr">HTML</bdi> ورفع التحديث عبر{" "}
          <bdi dir="ltr">GitHub</bdi> مع الحفاظ على كل ميزات الإعدادات وغلاف{" "}
          <bdi dir="ltr">Android</bdi> الأصلي بهوية <bdi dir="ltr">NISH</bdi>.
        </div>
      </div>

      {/* NISH Proposed Plan Card (mirrors ProposedPlanCard.tsx) */}
      <div
        data-nish-artifact="plan"
        className="overflow-hidden rounded-[22px] border border-border/80 bg-[var(--nish-surface)]"
      >
        <div dir="rtl" className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <NishActivityIcon name="list-todo" className="size-5 shrink-0" />
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-[14px] font-semibold text-foreground">خطة ترقية حزمة المحادثة</h3>
              <span className="shrink-0 text-[11px] font-semibold text-[#15803D] dark:text-[#7ED8A0]">
                خطة
              </span>
            </div>
          </div>
          <Button size="icon-sm" variant="outline" className="shrink-0 rounded-full" aria-label="Plan actions">
            <EllipsisIcon className="size-4" />
          </Button>
        </div>
        <div className="px-4 py-4">
          <ul className="space-y-2 text-[13.5px] leading-relaxed text-foreground/90">
            <li>• تحويل القوائم والفروع وتفاصيل الاستهلاك إلى أوراق NISH سفلية.</li>
            <li>• إصلاح السايدبار الطويل ومؤشرات «يعمل · خلص · موافقة · سؤال».</li>
            <li>• إتاحة خيارات شكل المؤشرات والنبض والكثافة في الإعدادات.</li>
            {expanded ? (
              <>
                <li>• إصلاح تجمّد أيقونات SVG بين الأدوات السريعة في المحادثات الطويلة.</li>
                <li>• ترقية بطاقات HTML التفاعلية والخطط لتعمل بنفس هوية NISH لكل مزوّد.</li>
              </>
            ) : null}
          </ul>
          <div className="mt-4 flex justify-center">
            <Button
              size="sm"
              variant="outline"
              className="rounded-full px-4"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "طيّ الخطة" : "توسيع الخطة"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// 4. Long Sidebar Stress Test (60 threads inside exact fixed 100dvh Drawer shell!)
type MockThread = {
  id: string;
  title: string;
  state: "working" | "approval" | "question" | "done" | "plan" | "failed" | "idle";
  ago: string;
  pinned?: boolean;
};

const LONG_THREADS: MockThread[] = [
  { id: "t-1", title: "إصلاح السايدبار الطويل ومؤشرات الحالة", state: "working", ago: "الآن", pinned: true },
  { id: "t-2", title: "نشر تحديث NISH Beta 1.0.48 على GitHub", state: "approval", ago: "قبل 2 د", pinned: true },
  { id: "t-3", title: "اختيار تصميم بطاقة الـ HTML التفاعلية", state: "question", ago: "قبل 4 د", pinned: true },
  { id: "t-4", title: "تنظيف بقايا Lucide الرمادية وتوهّج NISH", state: "done", ago: "قبل 8 د" },
  { id: "t-5", title: "مراجعة معمارية الخزنة والذاكرة المتعارضة", state: "plan", ago: "قبل 15 د" },
  { id: "t-6", title: "اختبار مزامنة الجوال مع الحاسب الشخصي", state: "working", ago: "قبل 18 د" },
  { id: "t-7", title: "فحص خطأ صلاحيات البناء في سير العمل", state: "failed", ago: "قبل 25 د" },
  { id: "t-8", title: "ضبط حلقات استهلاك Codex وClaude", state: "done", ago: "قبل 40 د" },
  ...Array.from({ length: 52 }, (_, i) => ({
    id: `t-old-${i + 9}`,
    title:
      i % 3 === 0
        ? `مهمة تطوير رقم ${i + 9} · تحسين واجهة الجوال اليومية`
        : i % 3 === 1
          ? `Fix mobile gesture smoothness & sheet #${i + 9}`
          : `مراجعة أداء المحرك والذاكرة على Android #${i + 9}`,
    state: "idle" as const,
    ago: i < 12 ? `قبل ${i + 1} س` : `قبل ${Math.floor(i / 6)} ي`,
  })),
];

function LongDrawerShowcase() {
  const styleParam = params.get("style") as "svg-label" | "svg-pulse" | "label" | null;
  const compactParam = params.get("compact") === "1";
  const [filter, setFilter] = useState<"all" | "attention" | "working" | "done">("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(params.get("expand") === "1" ? 60 : 12);
  const [style, setStyle] = useState<"svg-label" | "svg-pulse" | "label">(styleParam ?? "svg-label");
  const [pulse] = useState(params.get("pulse") !== "0");
  const [compact] = useState(compactParam);

  const activeId = "t-1";
  const q = query.trim().toLowerCase();
  const projects = [
    { id: "p-1", name: "NISH", badge: "N", chats: 14, state: "working" as const },
    { id: "p-2", name: "Mobile Vault", badge: "V", chats: 6, state: "approval" as const },
    { id: "p-3", name: "Design System", badge: "D", chats: 4, state: "done" as const },
  ].filter((p) => !q || p.name.toLowerCase().includes(q));
  const attentionCount = LONG_THREADS.filter((t) => t.state === "approval" || t.state === "question").length;
  const workingCount = LONG_THREADS.filter((t) => t.state === "working").length;
  const doneCount = LONG_THREADS.filter((t) => t.state === "done").length;

  const matches = (t: MockThread) => {
    if (q && !t.title.toLowerCase().includes(q)) return false;
    if (filter === "all") return true;
    if (filter === "attention") return t.state === "approval" || t.state === "question";
    if (filter === "working") return t.state === "working";
    return t.state === "done";
  };

  const dockThreads = LONG_THREADS.filter(
    (t) => t.state === "working" || t.state === "approval" || t.state === "question",
  );

  const pinned = LONG_THREADS.filter((t) => t.pinned && matches(t));
  const recent = LONG_THREADS.filter((t) => !t.pinned && matches(t));
  const remaining = Math.max(0, recent.length - shown);

  const renderRow = (thread: MockThread) => {
    const active = thread.id === activeId;
    const rail = nishThreadStatusRailClass(thread.state);
    return (
      <button
        key={thread.id}
        type="button"
        data-nish-drawer-thread={thread.state}
        aria-current={active ? "page" : undefined}
        className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 text-start ${
          compact ? "min-h-[38px] py-1" : "min-h-11 py-1.5"
        } ${
          active
            ? "bg-[var(--nish-surface)] font-medium text-foreground"
            : "text-foreground/92"
        }`}
      >
        {rail ? (
          <span
            aria-hidden="true"
            className={`absolute inset-y-2.5 start-0.5 w-[2.5px] rounded-full opacity-85 ${rail}`}
          />
        ) : null}
        <span
          className={`min-w-0 flex-1 truncate ${compact ? "text-[13.5px]" : "text-sm"} ${
            thread.state === "done" || thread.state === "approval" || thread.state === "question"
              ? "font-medium text-foreground"
              : ""
          }`}
        >
          <bdi>{thread.title}</bdi>
        </span>
        {thread.state !== "idle" ? (
          <NishThreadStatusBadge state={thread.state} style={style} pulse={pulse} />
        ) : (
          <span className="shrink-0 text-[11.5px] text-[var(--nish-faint)] tabular-nums">{thread.ago}</span>
        )}
      </button>
    );
  };

  // Exact replica of ui/sidebar.tsx mobile Drawer.Popup + inner fixed 100dvh shell
  return (
    <div className="fixed inset-0 flex justify-end bg-black/55" dir="ltr">
      <div
        dir={document.documentElement.dir}
        data-mobile-drawer-popup=""
        className="relative flex h-full max-h-full min-h-0 w-[min(86vw,22.5rem)] flex-col bg-[var(--nish-drawer)] text-foreground shadow-2xl"
      >
        <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
          <div data-nish-drawer="" className="flex h-full min-h-0 w-full flex-col overflow-hidden">
            <header
              data-nish-drawer-header=""
              className="flex shrink-0 items-center gap-2.5 px-5 pt-3 pb-2"
            >
              <NishLogo className="h-7" />
              <span className="flex-1 text-[19px] font-semibold">NISH</span>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() =>
                  setStyle((s) => (s === "svg-label" ? "svg-pulse" : s === "svg-pulse" ? "label" : "svg-label"))
                }
                className="-me-2 grid size-10 place-items-center rounded-full text-muted-foreground"
              >
                <NishIcon name="close" className="size-[22px]" />
              </button>
            </header>

            <div
              data-nish-drawer-scroll=""
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-2.5 pb-4"
            >
              {/* Inline live search bar filtering Projects + Chats */}
              <div className="mx-0.5 mb-2 flex h-11 items-center gap-2 rounded-[14px] border border-border/60 bg-[var(--nish-surface)] px-3 text-[15px] text-muted-foreground">
                <NishIcon name="search" className="size-[18px] shrink-0" />
                <input
                  dir="auto"
                  data-drawer-search=""
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="بحث في المشاريع والمحادثات..."
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="مسح"
                    onClick={() => setQuery("")}
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/10 text-foreground"
                  >
                    <NishIcon name="close" className="size-3" />
                  </button>
                ) : (
                  <span className="shrink-0 px-1.5 font-mono text-[10.5px] text-muted-foreground/75">
                    ⌘K
                  </span>
                )}
              </div>

              {/* Preserved beloved 6+1 top structure */}
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="newchat" className="size-[20px]" />
                <span className="flex-1">محادثة جديدة</span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="tasks" className="size-[20px]" />
                <span className="flex-1">المهام الجارية</span>
                <span className="flex items-center gap-3 text-[12px] font-medium tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#F5B759]">
                    <span className="size-1.5 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
                    {attentionCount}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#60BFFF]">
                    <NishWorkingMark size="sm" className="size-3.5 text-[#0284C7] dark:text-[#60BFFF]" />
                    {workingCount}
                  </span>
                </span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="canvas" className="size-[20px]" />
                <span className="flex-1">اللوحة</span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="vault" className="size-[20px]" />
                <span className="flex-1">الخزنة</span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="plugins" className="size-[20px]" />
                <span className="flex-1">الإضافات</span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px]">
                <NishIcon name="auto" className="size-[20px]" />
                <span className="flex-1">الأتمتة</span>
              </div>
              <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] text-muted-foreground">
                <NishIcon name="more" className="size-[20px]" />
                <span className="flex-1">المزيد</span>
              </div>

              <div className="mx-3 my-2.5 h-px bg-[var(--nish-line)]" />

              {/* Projects section right below top items */}
              {projects.length > 0 ? (
                <div data-nish-drawer-projects="" className="mb-2">
                  <div className="flex items-center justify-between px-3 py-1">
                    <span className="text-xs text-muted-foreground">المشاريع</span>
                    <span className="text-[11px] text-muted-foreground/75 tabular-nums">{projects.length}</span>
                  </div>
                  {projects.map((p) => (
                    <div
                      key={p.id}
                      className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm"
                    >
                      <NishIcon name="folder" className="size-[18px] shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                      <NishThreadStatusBadge state={p.state} style="svg-pulse" pulse={pulse} />
                    </div>
                  ))}
                  <div className="mx-3 my-2.5 h-px bg-[var(--nish-line)]" />
                </div>
              ) : null}

              <div
                data-nish-drawer-filters=""
                className="mb-1.5 flex items-center gap-4 overflow-x-auto border-b border-[var(--nish-line)] px-3 [scrollbar-width:none]"
              >
                {(
                  [
                    { id: "all", label: "الكل", count: LONG_THREADS.length },
                    { id: "attention", label: "تحتاجك", count: attentionCount },
                    { id: "working", label: "يعمل", count: workingCount },
                    { id: "done", label: "خلصت", count: doneCount },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    data-filter-chip={chip.id}
                    aria-pressed={filter === chip.id}
                    onClick={() => setFilter(chip.id)}
                    className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 text-xs font-medium ${
                      filter === chip.id
                        ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="text-[11px] opacity-65 tabular-nums">{chip.count}</span>
                  </button>
                ))}
              </div>

              {pinned.length > 0 ? (
                <>
                  <div className="flex h-9 items-center gap-2 px-3 text-xs text-muted-foreground">
                    <NishIcon name="pin" className="size-[15px]" />
                    <span>المحادثات المثبّتة</span>
                    <span className="text-[11px] opacity-65 tabular-nums">{pinned.length}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">{pinned.map(renderRow)}</div>
                </>
              ) : null}

              {recent.length > 0 ? (
                <>
                  <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
                    <h2 className="text-xs text-muted-foreground">المحادثات الأخيرة</h2>
                    <span className="text-[11px] text-muted-foreground/75 tabular-nums">{recent.length}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">{recent.slice(0, shown).map(renderRow)}</div>
                </>
              ) : null}

              {remaining > 0 ? (
                <div className="mt-2 px-1">
                  <button
                    type="button"
                    data-show-more-threads=""
                    onClick={() => setShown((v) => v + 20)}
                    className="flex h-10 w-full items-center justify-center rounded-xl bg-[var(--nish-surface)] px-3 text-xs font-medium text-foreground/85"
                  >
                    عرض المزيد ({remaining} متبقّية)
                  </button>
                </div>
              ) : null}
            </div>

            {/* Containerless thumb-reachable Bottom Active/Waiting Dock above footer */}
            {dockThreads.length > 0 ? (
              <div
                data-nish-drawer-dock=""
                className="shrink-0 border-t border-[var(--nish-line)] bg-[var(--nish-drawer)] px-4 py-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-4 text-[12px] font-medium tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[#0284C7] dark:text-[#60BFFF]">
                      <NishWorkingMark size="sm" className="size-3.5 text-[#0284C7] dark:text-[#60BFFF]" />
                      <span>يعمل الآن ({workingCount})</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#B45309] dark:text-[#F5B759]">
                      <span className="relative inline-flex size-1.5 items-center justify-center">
                        <span aria-hidden className="nish-status-pulse-ring absolute -inset-1 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
                        <span aria-hidden className="relative size-1.5 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
                      </span>
                      <span>تحتاجك ({attentionCount})</span>
                    </span>
                  </div>
                  <NishIcon name="chev" className="size-4 shrink-0 rotate-180 text-muted-foreground" />
                </div>
              </div>
            ) : null}

            <footer
              data-nish-drawer-footer=""
              className="shrink-0 border-t border-[var(--nish-line)] bg-[var(--nish-drawer)] px-4 pt-2 pb-3"
            >
              <div className="flex items-center gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3 py-1">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)]">
                    <NishIcon name="user" className="size-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">Antigravity</span>
                    <span className="block truncate text-xs text-muted-foreground">الحساب الحالي</span>
                  </span>
                </div>
                <span className="grid size-10 shrink-0 place-items-center rounded-full">
                  <NishIcon name="gear" className="size-[22px]" />
                </span>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

// 5. Interactive NISH Sidebar Settings Preview (mirrors SidebarSettings.tsx)
function SidebarSettingsShowcase() {
  const { sidebarStatusStyle, sidebarStatusPulse, sidebarCompact } = useNishPreferences();
  const options = [
    { value: "svg-label" as const, label: "أيقونة + نص" },
    { value: "svg-pulse" as const, label: "أيقونة + نبض" },
    { value: "label" as const, label: "نص + نقطة" },
  ];
  const rows = [
    { state: "working" as const, title: "تطوير واجهة الخزنة" },
    { state: "approval" as const, title: "نشر تحديث Beta 1.0.48" },
    { state: "question" as const, title: "اختيار نمط السايدبار" },
    { state: "done" as const, title: "إصلاح حركة الـ SVG" },
    { state: "plan" as const, title: "خطة ترقية حزمة المحادثة" },
  ];

  return (
    <div dir={document.documentElement.dir} className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 bg-background px-4 pt-5 pb-10 text-foreground">
      <header className="flex items-center justify-between border-b border-border/60 pb-3">
        <div>
          <h1 className="text-[18px] font-semibold">المحادثات والمؤشرات</h1>
          <p className="text-xs text-muted-foreground">تخصيص السايدبار بهوية NISH</p>
        </div>
      </header>

      <div
        data-nish-sidebar-preview=""
        className="overflow-hidden rounded-[22px] border border-border/75 bg-[var(--nish-surface)] p-3"
      >
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-medium text-muted-foreground">معاينة مباشرة</span>
          <span className="text-[11px] text-muted-foreground/80">
            {sidebarCompact ? "مضغوط" : "مريح"}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          {rows.map((row) => (
            <div
              key={row.state}
              className={`flex items-center justify-between gap-2.5 rounded-xl px-2.5 ${
                sidebarCompact ? "min-h-9 py-1" : "min-h-11 py-1.5"
              } ${row.state === "working" ? "bg-background/70 ring-1 ring-inset ring-border/60" : ""}`}
            >
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">{row.title}</span>
              <NishThreadStatusBadge
                state={row.state}
                style={sidebarStatusStyle}
                pulse={sidebarStatusPulse}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-[22px] border border-border/75 bg-[var(--nish-surface)] p-4">
        <div>
          <div className="text-sm font-medium">شكل مؤشر المحادثة</div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            اختر كيف تظهر حالات «يعمل، خلص، موافقة، سؤال» في السايدبار.
          </p>
          <div
            role="radiogroup"
            aria-label="شكل مؤشر المحادثة"
            className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-background/70 p-1 ring-1 ring-inset ring-border/70"
          >
            {options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                data-style-option={opt.value}
                aria-checked={sidebarStatusStyle === opt.value}
                onClick={() => setNishPreferences({ sidebarStatusStyle: opt.value })}
                className={`min-h-9 rounded-xl px-2 text-xs font-medium ${
                  sidebarStatusStyle === opt.value
                    ? "bg-foreground text-background shadow-xs"
                    : "text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3.5">
          <div>
            <div className="text-sm font-medium">نبض الحالات الحية</div>
            <p className="text-xs text-muted-foreground">نبض هادئ على المحادثات الجارية أو المنتظرة</p>
          </div>
          <Switch
            checked={sidebarStatusPulse}
            onCheckedChange={(checked) => setNishPreferences({ sidebarStatusPulse: Boolean(checked) })}
            aria-label="نبض الحالات الحية"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3.5">
          <div>
            <div className="text-sm font-medium">قائمة سايدبار مضغوطة</div>
            <p className="text-xs text-muted-foreground">صفوف أكثر إحكاماً للقوائم الطويلة</p>
          </div>
          <Switch
            checked={sidebarCompact}
            onCheckedChange={(checked) => setNishPreferences({ sidebarCompact: Boolean(checked) })}
            aria-label="قائمة سايدبار مضغوطة"
          />
        </div>
      </div>
    </div>
  );
}

// 6. Clean NISH Settings Index ("الإعدادات") + 3-option Automatic Thinking Language
function SettingsUnifiedShowcase() {
  const { thinkingLanguage } = useNishPreferences();
  const [openFold, setOpenFold] = useState<string | null>("System & Advanced");
  const thinkingOptions = [
    { value: "app" as const, label: "لغة التطبيق" },
    { value: "device" as const, label: "لغة الجهاز" },
    { value: "en" as const, label: "الإنجليزية" },
  ];
  const folds = [
    {
      id: "Projects & Code",
      title: "المشاريع والكود",
      icon: "folder" as const,
      summary: "المشاريع · التحكم بالكود · نسخ العمل · الفروقات",
      items: ["المشاريع", "التحكم بالكود", "نسخ العمل", "عرض الفروقات", "المهام المجدولة"],
    },
    {
      id: "Devices, Sync & Safety",
      title: "الأجهزة والاتصال والأمان",
      icon: "server" as const,
      summary: "الاتصالات · الأجهزة المرتبطة · المتصفح · الأمان",
      items: ["الاتصالات والبيئات", "الأجهزة المرتبطة", "المتصفح والمعاينة", "المشاركة والأمان"],
    },
    {
      id: "Phone & Engine",
      title: "الهاتف والمحرك",
      icon: "phone" as const,
      summary: "التحكم · الأذونات · صحة المحرك · الطرفية",
      items: ["التحكم بالهاتف", "تثبيت التطبيقات", "صحة NISH (مستقر)", "طرفية لينكس", "النسخ الاحتياطي"],
    },
    {
      id: "System & Advanced",
      title: "النظام والمتقدم",
      icon: "gear" as const,
      summary: "الصيانة · التشخيص · التجارب · الاختصارات · حول NISH",
      items: [
        "الصيانة والتخزين",
        "التشخيص والسجلات",
        "التجارب والميزات الجديدة",
        "المؤرشفة",
        "اختصارات لوحة المفاتيح",
        "لقطات الواجهة",
        "حول NISH",
        "تراخيص المصادر المفتوحة",
      ],
    },
  ];

  return (
    <div
      dir={document.documentElement.dir}
      data-nish-settings=""
      className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-background px-5 pt-4 pb-10 text-foreground"
    >
      <header className="flex items-center gap-2 pb-1">
        <span className="-ms-2 grid size-10 place-items-center rounded-full text-foreground">
          <NishIcon name="back" className="size-6" />
        </span>
        <h1 className="flex-1 text-2xl font-semibold">الإعدادات</h1>
      </header>

      {/* Search bar */}
      <div className="flex h-11 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3.5 text-sm text-muted-foreground">
        <NishIcon name="search" className="size-[18px]" />
        <span>ابحث في الإعدادات...</span>
      </div>

      {/* Pillar 1: App & Appearance */}
      <section>
        <div className="mb-1.5 px-1 text-xs text-muted-foreground">التطبيق والمظهر</div>
        <div data-slot="settings-group" className="divide-y divide-[var(--nish-line)]/70">
          {[
            { icon: "gear" as const, label: "عام", val: "العربية" },
            { icon: "paint" as const, label: "المظهر", val: document.documentElement.classList.contains("dark") ? "داكن" : "فاتح" },
            { icon: "newchat" as const, label: "المحادثة والتفكير", val: thinkingLanguage === "device" ? "لغة الجهاز" : thinkingLanguage === "en" ? "الإنجليزية" : "لغة التطبيق" },
            { icon: "tasks" as const, label: "السايدبار والمؤشرات", val: "أيقونة + نص" },
            { icon: "mic" as const, label: "الصوت", val: "" },
          ].map((r) => (
            <div key={r.label} data-slot="settings-row" className="flex items-center gap-3.5 text-[15px]">
              <NishIcon name={r.icon} className="size-5 text-muted-foreground" />
              <span className="flex-1">{r.label}</span>
              {r.val ? <span className="text-[13px] text-muted-foreground">{r.val}</span> : null}
              <NishIcon name="fwd" className="size-4 text-[var(--nish-faint)]" />
            </div>
          ))}
        </div>
      </section>

      {/* ChatThinkingSettings embedded preview */}
      <section data-nish-thinking-settings="">
        <div className="mb-1.5 px-1 text-xs text-muted-foreground">لغة تفكير النموذج</div>
        <div data-slot="settings-group" className="p-4">
          <div className="text-[15px] font-medium">الترجمة التلقائية للتفكير</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            يترجم التفكير تلقائيًا في الخلفية بأسلوب طبيعي (يدعم 12 لغة) مع إبقاء المصطلحات البرمجية مثل HTML وGitHub كما هي.
          </p>
          <div
            role="radiogroup"
            aria-label="لغة تفكير النموذج"
            className="mt-3 grid grid-cols-3 gap-1 rounded-[14px] bg-background/75 p-1"
          >
            {thinkingOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                data-thinking-option={opt.value}
                aria-checked={thinkingLanguage === opt.value}
                onClick={() => setNishPreferences({ thinkingLanguage: opt.value })}
                className={`min-h-9 rounded-[10px] text-xs font-medium ${
                  thinkingLanguage === opt.value ? "bg-foreground text-background shadow-xs" : "text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Unified More card for the 4 foldable pillars */}
      <section>
        <div className="mb-1.5 px-1 text-xs text-muted-foreground">المزيد</div>
        <div className="divide-y divide-[var(--nish-line)]/70 overflow-hidden rounded-[20px] bg-[var(--nish-surface)] px-4">
          {folds.map((f) => {
            const open = openFold === f.id;
            return (
              <div key={f.id} data-settings-pillar={f.id}>
                <button
                  type="button"
                  onClick={() => setOpenFold(open ? null : f.id)}
                  className="flex min-h-15 w-full items-center gap-3.5 py-2.5 text-start"
                >
                  <NishIcon name={f.icon} className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{f.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{f.summary}</span>
                  </span>
                  <NishIcon name="chev" className={`size-4 shrink-0 text-[var(--nish-faint)] transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open ? (
                  <div className="divide-y divide-[var(--nish-line)]/60 border-t border-[var(--nish-line)]/60 ps-8 py-1">
                    {f.items.map((item) => (
                      <div key={item} className="flex min-h-11 items-center justify-between text-sm text-foreground/90">
                        <span>{item}</span>
                        <NishIcon name="fwd" className="size-3.5 text-[var(--nish-faint)]" />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

const LAB_QUIZ_JSON = JSON.stringify({
  kind: "quiz",
  title: "اختبار سريع: متصفح NISH الحي",
  subtitle: "تصحيح تلقائي فوري وإرسال النتيجة للوكيل",
  questions: [
    {
      id: "q1",
      prompt: "أي متصفح يشغّله محرك NISH الآن على Alpine Linux arm64؟",
      options: [
        "chrome-headless-shell (glibc)",
        "/usr/bin/chromium (Alpine musl)",
      ],
      correctIndex: 1,
      explanation: "نسخة Alpine الأصلية متوافقة مع musl وتعمل مع --no-zygote و--disable-dev-shm-usage.",
    },
  ],
});

const LAB_FORM_JSON = JSON.stringify({
  kind: "form",
  title: "معايير البناء والأداء",
  subtitle: "عدّل القيم وأرسلها مباشرة للوكيل",
  fields: [
    { id: "limit", label: "حد عمليات المتصفح", kind: "slider", min: 1, max: 4, step: 1, defaultValue: 2, unit: "proc" },
    { id: "autoTitle", label: "تسمية المحادثة بنموذج Hydrogen الخفيف", kind: "toggle", defaultValue: true },
  ],
});

const LAB_COMPARE_JSON = JSON.stringify({
  kind: "compare",
  title: "مقارنة نموذج المساعدة الخلفية",
  items: [
    {
      id: "hydrogen",
      title: "Gemini 4 Hydrogen",
      subtitle: "أقل جهد (Low)",
      recommended: true,
      metrics: [
        { label: "الاستهلاك", value: "أقل بـ 95%" },
        { label: "السرعة", value: "فوري" },
      ],
    },
    {
      id: "neon",
      title: "Gemini 4 Neon",
      subtitle: "للمهام الهندسية الثقيلة",
      metrics: [
        { label: "الاستهلاك", value: "مرتفع" },
        { label: "الاستخدام", value: "المحادثة الأساسية" },
      ],
    },
  ],
});

function RenderingLabShowcase() {
  const [agentCallbackLog, setAgentCallbackLog] = useState<string | null>(null);
  const [streamingDemo, setStreamingDemo] = useState(false);

  return (
    <div
      dir={document.documentElement.dir}
      data-nish-rendering-lab=""
      className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-background px-4 pt-4 pb-10 text-foreground"
    >
      <header className="flex items-center justify-between gap-2 pb-1">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">NISH Rendering Lab</h1>
          <p className="text-xs text-muted-foreground">اختبار كل المخرجات والملفات والتفاعلات بدون استهلاك Usage</p>
        </div>
        <Button
          type="button"
          size="xs"
          variant={streamingDemo ? "default" : "secondary"}
          data-toggle-streaming=""
          onClick={() => setStreamingDemo((v) => !v)}
        >
          {streamingDemo ? "إيقاف البث" : "محاكاة Streaming"}
        </Button>
      </header>

      {/* Real verified File Artifact Cards */}
      <section>
        <div className="mb-1.5 px-1 text-xs text-muted-foreground">بطاقات الملفات الحقيقية</div>
        <NishFileArtifactCard
          name="release-report.md"
          path="docs/release-report.md"
          sizeLabel="14.2 KB"
          status="created"
          onOpen={() => setAgentCallbackLog("opened: docs/release-report.md")}
          onDownload={() => setAgentCallbackLog("downloaded: docs/release-report.md")}
        />
        <NishFileArtifactCard
          name="metrics-summary.xlsx"
          path="reports/metrics-summary.xlsx"
          sizeLabel="86 KB"
          status="updated"
          onOpen={() => setAgentCallbackLog("opened: reports/metrics-summary.xlsx")}
        />
        <NishFileArtifactCard
          name="architecture-spec.pdf"
          path="docs/architecture-spec.pdf"
          sizeLabel="1.4 MB"
          status="ready"
          onOpen={() => setAgentCallbackLog("opened: docs/architecture-spec.pdf")}
        />
      </section>

      {/* Native Interactive Quiz, Form/Sliders & Comparison connected back to Agent */}
      <section>
        <div className="mb-1.5 px-1 text-xs text-muted-foreground">المخرجات التفاعلية الأصلية (Quiz · Sliders · Compare)</div>
        <NishInteractiveBlock
          code={LAB_QUIZ_JSON}
          isStreaming={streamingDemo}
          onSubmitToAgent={(summary) => setAgentCallbackLog(summary)}
        />
        <NishInteractiveBlock
          code={LAB_FORM_JSON}
          onSubmitToAgent={(summary) => setAgentCallbackLog(summary)}
        />
        <NishInteractiveBlock
          code={LAB_COMPARE_JSON}
          onSubmitToAgent={(summary) => setAgentCallbackLog(summary)}
        />
        {agentCallbackLog ? (
          <div
            data-lab-agent-callback=""
            className="mt-2 rounded-xl bg-[var(--nish-surface)] p-3 font-mono text-[11.5px] text-emerald-400"
          >
            {agentCallbackLog}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function BrowserAndDetailsShowcase() {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [pinnedOpen, setPinnedOpen] = useState(true);

  return (
    <div
      dir={document.documentElement.dir}
      data-nish-browser-details-lab=""
      className="relative mx-auto flex min-h-dvh max-w-md flex-col bg-background text-foreground"
    >
      {/* Top Bar preserving Usage icon untouched + live dot on ... */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border/40 px-3">
        <NishIcon name="menu" className="size-5" />
        <span className="truncate text-[15px] font-semibold">تغييرات تحديث NISH Beta</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-open-tools-sheet=""
            onClick={() => {
              setDetailsOpen(false);
              setToolsOpen(true);
            }}
            className="relative grid size-10 place-items-center rounded-full active:bg-[var(--nish-raised)]"
          >
            <NishIcon name="more" className="size-5" />
            <span className="absolute top-2 end-2 size-2 rounded-full bg-emerald-400 ring-2 ring-background" />
          </button>
          <span className="grid size-10 place-items-center">
            <NishIcon name="usage" className="size-[22px]" />
          </span>
        </div>
      </header>

      {/* Chat body + Pinned Stationary Browser Preview Card (z-30, strictly below sheets z-46) */}
      <div className="relative flex-1 px-4 pt-4 pb-60">
        <p className="text-sm leading-relaxed text-foreground/90">
          جارٍ تشغيل المتصفح الحي على Alpine Chromium وفحص الصفحة مباشرة أمامك…
        </p>

        {pinnedOpen ? (
          <section
            data-nish-pinned-preview=""
            className="absolute inset-x-3 bottom-4 z-[30] flex flex-col overflow-hidden rounded-2xl border border-border/75 bg-card/96 shadow-2xl/40"
            style={{ height: 210 }}
          >
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-background/70 px-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full bg-emerald-400" />
                <span className="truncate text-xs font-medium">الوكيل يتصفح الآن</span>
                <span dir="ltr" className="truncate text-[11px] text-muted-foreground">
                  github.com/Meshal515/NISH
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label="فتح المتصفح بالكامل"
                  className="grid size-7 place-items-center rounded-lg text-muted-foreground"
                >
                  <Maximize2Icon className="size-3.5" />
                </button>
                <button
                  type="button"
                  data-close-pinned-preview=""
                  aria-label="إغلاق المعاينة"
                  onClick={() => setPinnedOpen(false)}
                  className="grid size-7 place-items-center rounded-lg text-muted-foreground"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 flex-col items-center justify-center gap-1.5 bg-background px-4 text-center">
              <Globe2Icon className="size-6 text-emerald-400" />
              <span className="text-xs font-medium text-foreground">بث مباشر · Alpine Chromium 158</span>
              <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                1280×800 · 30 fps · Page.startScreencast
              </span>
            </div>
          </section>
        ) : null}
      </div>

      {/* NISH Thread Details Bottom Sheet (z-46, cleanly covers pinned preview!) */}
      {detailsOpen ? (
        <div className="fixed inset-0 z-[46] flex flex-col justify-end bg-black/55">
          <div
            data-nish-thread-details-sheet=""
            className="flex max-h-[82dvh] flex-col rounded-t-[28px] border-t border-border/60 bg-background px-4 pt-2.5 pb-5"
          >
            <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-foreground/20" />
            <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-[16px] font-semibold">تفاصيل المحادثة</h2>
                <p className="text-[12px] text-muted-foreground">الفرع، التغييرات، المهام، الحصة وموارد الجهاز</p>
              </div>
              <button
                type="button"
                data-close-details-sheet=""
                onClick={() => setDetailsOpen(false)}
                className="grid size-9 place-items-center rounded-full text-muted-foreground"
              >
                <XIcon className="size-[18px]" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 overflow-y-auto">
              {/* Branch & Changes Card (Fixed LTR!) */}
              <div data-thread-details-block="">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <GitBranchIcon className="size-4 text-muted-foreground" />
                    <bdi dir="ltr">design/nish-canvas</bdi>
                  </span>
                  <span dir="ltr" className="font-mono text-xs tabular-nums">
                    <span className="text-emerald-400">+51,340</span>{" "}
                    <span className="text-rose-400">-1,640</span>
                  </span>
                </div>
              </div>
              {/* Quotas Card (Arabic localized!) */}
              <div data-thread-details-block="">
                <div className="grid grid-cols-2 gap-2 px-1 py-1 text-xs">
                  <div className="flex items-center justify-between rounded-xl bg-background/70 px-3 py-2">
                    <span>الجلسة</span>
                    <span dir="ltr" className="font-semibold text-amber-400 tabular-nums">50%</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-background/70 px-3 py-2">
                    <span>الأسبوعي</span>
                    <span dir="ltr" className="font-semibold text-amber-400 tabular-nums">73%</span>
                  </div>
                </div>
              </div>
              {/* Context & Device Load Card (Fixed LTR + hidden dead CPU Unavailable!) */}
              <div data-thread-details-block="">
                <div className="flex flex-col gap-2 px-2 py-1 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="w-14 text-muted-foreground">السياق</span>
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
                      <span className="block h-full w-[20%] rounded-full bg-foreground/80" />
                    </span>
                    <span dir="ltr" className="font-medium tabular-nums">196k / 1m</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-14 text-muted-foreground">الذاكرة</span>
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
                      <span className="block h-full w-[71%] rounded-full bg-muted-foreground" />
                    </span>
                    <span dir="ltr" className="font-medium tabular-nums">7.71 GB / 10.8 GB</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-14 text-muted-foreground">القرص</span>
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
                      <span className="block h-full w-[87%] rounded-full bg-muted-foreground" />
                    </span>
                    <span dir="ltr" className="font-medium tabular-nums">194 GB / 222 GB</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* TopBar Tools Bottom Sheet (z-46, cleanly covers pinned preview!) */}
      {toolsOpen ? (
        <div className="fixed inset-0 z-[46] flex flex-col justify-end bg-black/55">
          <div
            data-nish-tools-sheet=""
            className="rounded-t-[28px] border-t border-border/60 bg-background px-4 pt-2.5 pb-5"
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-foreground/20" />
            <div className="px-1 pb-2.5 text-[13px] font-medium text-muted-foreground">أدوات المحادثة</div>
            <div className="flex flex-col gap-1">
              {[
                { id: "browser", label: "المتصفح النشط", sub: "github.com/Meshal515/NISH", active: true, icon: <Globe2Icon className="size-[19px] text-emerald-400" /> },
                { id: "files", label: "الملفات", icon: <FolderTreeIcon className="size-[19px] text-amber-400" /> },
                { id: "changes", label: "التغييرات", icon: <GitCompareArrowsIcon className="size-[19px] text-violet-400" /> },
                { id: "terminal", label: "الطرفية", icon: <TerminalIcon className="size-[19px] text-emerald-400" /> },
                { id: "details", label: "تفاصيل المحادثة والمهام", icon: <SlidersHorizontalIcon className="size-[19px] text-foreground/80" /> },
              ].map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setToolsOpen(false)}
                  className={`flex min-h-12 w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-start ${
                    row.active ? "bg-[var(--nish-surface)]" : ""
                  }`}
                >
                  {row.icon}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{row.label}</span>
                    {row.sub ? <span dir="ltr" className="block truncate text-start text-[12px] text-muted-foreground">{row.sub}</span> : null}
                  </span>
                  {row.active ? (
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-400">
                      <span className="size-2 rounded-full bg-emerald-400" />
                      <span>نشط</span>
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FilesChangesShowcase() {
  const [surface, setSurface] = useState<"files" | "changes">(
    params.get("surface") === "changes" ? "changes" : "files",
  );
  const [viewMode, setViewMode] = useState<"outputs" | "recent" | "tree">("outputs");
  const [filter, setFilter] = useState<"all" | "html" | "doc" | "image" | "table" | "pinned">("all");
  const [wordWrap, setWordWrap] = useState(true);
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [hideTests, setHideTests] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [selectedDiff, setSelectedDiff] = useState("demos/solar-system.html");
  const labCwd = "/lab/nish-project";
  const pinnedList = useNishPinnedFiles(labCwd);
  const pinnedSet = new Set(pinnedList);

  const sampleFiles = [
    { path: "demos/solar-system.html", badge: "جديد", additions: 342, deletions: 0, meta: "منذ 4 د" },
    { path: "reports/q4-analytics-dashboard.html", meta: "أمس" },
    { path: "docs/nish-architecture.pdf", meta: "منذ 3 أيام" },
    { path: "docs/release-notes-beta52.md", additions: 68, deletions: 12, meta: "منذ 12 د" },
    { path: "exports/usage-summary.xlsx", meta: "أمس" },
    { path: "assets/nish-wordmark-dark.svg", meta: "منذ أسبوع" },
  ];

  const diffFiles = [
    { path: "demos/solar-system.html", additions: 342, deletions: 0 },
    { path: "engine/apps/web/src/components/nish/NishFilesHub.tsx", additions: 420, deletions: 0 },
    { path: "engine/apps/web/src/components/DiffPanel.tsx", additions: 176, deletions: 118 },
    { path: "docs/release-notes-beta52.md", additions: 68, deletions: 12 },
  ];

  const filteredFiles = sampleFiles.filter((f) => matchesNishFileFilter(f.path, filter, pinnedSet));

  return (
    <div
      data-nish-files-changes-lab=""
      dir={document.documentElement.dir}
      className="mx-auto flex min-h-screen max-w-md flex-col bg-background text-foreground"
    >
      {/* NISH Right Panel Top Tab Bar */}
      <div
        data-right-panel-tabbar=""
        className="flex min-h-[52px] items-center gap-1.5 border-b border-foreground/[0.07] px-2.5"
      >
        <button
          type="button"
          aria-label="رجوع إلى المحادثة"
          className="grid size-10 shrink-0 place-items-center rounded-full"
        >
          <NishIcon name="back" className="size-5.5" />
        </button>
        <div className="flex flex-1 items-center gap-1.5">
          <button
            type="button"
            data-active-tab={surface === "files" ? "true" : "false"}
            data-lab-tab="files"
            onClick={() => setSurface("files")}
            className={`flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium ${
              surface === "files"
                ? "bg-[var(--nish-surface)] text-foreground"
                : "text-muted-foreground"
            }`}
          >
            <FolderTreeIcon className="size-3.5" />
            <span>الملفات</span>
          </button>
          <button
            type="button"
            data-active-tab={surface === "changes" ? "true" : "false"}
            data-lab-tab="changes"
            onClick={() => setSurface("changes")}
            className={`flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium ${
              surface === "changes"
                ? "bg-[var(--nish-surface)] text-foreground"
                : "text-muted-foreground"
            }`}
          >
            <GitCompareArrowsIcon className="size-3.5" />
            <span>التغييرات</span>
          </button>
        </div>
      </div>

      {surface === "files" ? (
        <div className="flex min-h-0 flex-1 flex-col" data-nish-files-hub="outputs">
          <div className="px-3 pt-2.5 pb-1">
            <div className="flex h-10 items-center gap-2 rounded-2xl bg-[var(--nish-surface)] px-3 text-[13.5px] text-muted-foreground">
              <span>ابحث في كل ملفات المشروع…</span>
            </div>
          </div>
          <NishFilesModeBar
            mode={viewMode}
            onModeChange={setViewMode}
            outputsCount={pinnedList.length}
            recentCount={4}
          />
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pb-2.5 pt-0.5">
            {(
              [
                ["all", "الكل"],
                ["html", "HTML"],
                ["doc", "مستندات"],
                ["image", "صور"],
                ["table", "جداول"],
                ["pinned", "المثبّتة"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-nish-files-filter={id}
                onClick={() => setFilter(id)}
                className={`flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ${
                  filter === id
                    ? "bg-foreground text-background"
                    : "bg-[var(--nish-surface)] text-muted-foreground"
                }`}
              >
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 px-3 pb-6">
            {filteredFiles.map((item) => (
              <NishFileRowCard
                key={item.path}
                item={item}
                pinned={pinnedSet.has(item.path)}
                onOpen={() => {}}
                onTogglePin={() => toggleNishPinnedFile(labCwd, item.path)}
                onDownload={() => {}}
                onAddToChat={() => {}}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col" data-nish-changes-view="">
          <div className="flex min-h-12 items-center justify-between gap-2 border-b border-foreground/[0.06] px-3">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-medium">تغييرات العمل الحالية</span>
              <span dir="ltr" className="text-[12px] text-muted-foreground">
                design/nish-canvas
              </span>
            </div>
            <NishDiffOptionsButton
              fileCount={diffFiles.length}
              additions={1006}
              deletions={130}
              allCollapsed={allCollapsed}
              onToggleCollapseAll={() => setAllCollapsed((v) => !v)}
              wordWrap={wordWrap}
              onWordWrapChange={setWordWrap}
              ignoreWhitespace={ignoreWs}
              onIgnoreWhitespaceChange={setIgnoreWs}
              testFileCount={3}
              hideTestFiles={hideTests}
              onHideTestFilesChange={setHideTests}
              fileTreeOpen={treeOpen}
              onFileTreeOpenChange={setTreeOpen}
            />
          </div>
          <NishDiffJumpStrip
            files={diffFiles}
            selectedPath={selectedDiff}
            totalAdditions={1006}
            totalDeletions={130}
            onRevealFile={setSelectedDiff}
            onOpenFile={() => {}}
          />
          <div className="flex flex-col gap-3 p-3">
            <div className="overflow-hidden rounded-2xl bg-[var(--nish-surface)]">
              <div className="flex items-center justify-between border-b border-foreground/[0.06] px-3.5 py-2.5">
                <span dir="ltr" className="truncate font-mono text-[12.5px] font-medium">
                  {selectedDiff}
                </span>
                <span className="text-[11px] text-emerald-400">
                  {classifyNishFileKind(selectedDiff).toUpperCase()}
                </span>
              </div>
              <pre dir="ltr" className="overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed">
                <span className="block bg-emerald-500/12 px-1 text-emerald-300">
                  + &lt;canvas id="solar-orbit" class="w-full h-full"&gt;&lt;/canvas&gt;
                </span>
                <span className="block bg-emerald-500/12 px-1 text-emerald-300">
                  + const planets = initOrbitSimulation(60);
                </span>
                <span className="block px-1 text-muted-foreground">
                  {"  "}requestAnimationFrame(renderFrame);
                </span>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function App() {
  const [, setTick] = useState(0);
  rerenderRoot = () => setTick((t) => t + 1);
  if (mode === "activity") return <ActivityShowcase />;
  if (mode === "sheets") return <SheetsShowcase />;
  if (mode === "artifacts") return <ArtifactsShowcase />;
  if (mode === "drawer") return <LongDrawerShowcase />;
  if (mode === "sidebar-settings") return <SidebarSettingsShowcase />;
  if (mode === "settings") return <SettingsUnifiedShowcase />;
  if (mode === "rendering-lab") return <RenderingLabShowcase />;
  if (mode === "browser-details") return <BrowserAndDetailsShowcase />;
  if (mode === "files-changes") return <FilesChangesShowcase />;
  // Mirror the real Settings AppRouteModal host (fixed inset-0 z-50 opaque background + ModalOverlayLayerContext)
  return (
    <ModalOverlayLayerContext value={true}>
      <div
        data-app-modal-host=""
        dir={document.documentElement.dir}
        className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground"
      >
        <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center justify-between px-4">
            <span className="text-[20px] font-semibold">الإضافات</span>
            <NishExtensionsActions />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {mode === "skills" ? <NishSkillsHub environmentId={"lab" as never} /> : <NishExtensionsPage />}
          </div>
        </div>
      </div>
    </ModalOverlayLayerContext>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
