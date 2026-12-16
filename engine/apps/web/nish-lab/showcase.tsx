import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./phone.css";

const params = new URLSearchParams(location.search);
const mode = params.get("mode") ?? "extensions"; // extensions | skills | activity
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
const { ModalOverlayLayerContext } = await import("../src/components/ui/portal-container");
const { Spinner } = await import("../src/components/ui/spinner");

function ActivityShowcase() {
  const rows = [
    { icon: "eye" as const, verb: "يقرأ", file: "/root/.nish/data/projects/nish/src/app.js", live: true },
    { icon: "square-pen" as const, verb: "يعدّل", file: "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/Extensions.tsx", live: true, add: 24, del: 6 },
    { icon: "square-pen" as const, verb: "أنشأ", file: "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/SkillsHub.tsx", live: false, add: 118, del: 0 },
    { icon: "eye" as const, verb: "قرأ", file: "/root/.nish/data/userdata/providers/antigravity/7be9b928/config/skills/impeccable/SKILL.md", live: false },
    { icon: "square-pen" as const, verb: "عدّل", file: "/root/.nish/data/projects/nish/engine/nish/brand/nish.css", live: false, add: 14, del: 3 },
    { icon: "terminal" as const, verb: "يشغّل", cmd: "vp test run WireProjection.test.ts", live: true },
    { icon: "search" as const, verb: "يبحث في", cmd: "ActivityIcon · TimelineWorkGroupRows", live: true },
    { icon: "brain" as const, verb: "يفكّر", cmd: "فحص فصل Governor عن الأنيميشن", live: true },
    { icon: "globe" as const, verb: "يتصفّح", cmd: "docs.nish.app", live: true },
    { icon: "hammer" as const, verb: "ينفّذ", cmd: "mcp:github.list_runs", live: true },
    { icon: "bot" as const, verb: "وكيل", cmd: "مراجعة التعديلات", live: true },
    { icon: "list-todo" as const, verb: "مهام", cmd: "4 / 6 مكتملة", live: true },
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
          أكمل الشغل واضبط السجلات الملونة وشعار نيش المتحرك وقت العمل.
        </div>
      </div>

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
            {r.live ? <NishWorkingMark size="sm" className="opacity-75" /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function App() {
  const [, setTick] = useState(0);
  rerenderRoot = () => setTick((t) => t + 1);
  if (mode === "activity") return <ActivityShowcase />;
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
