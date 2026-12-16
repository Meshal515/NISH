import type { ServerProviderSkill, ServerSkillScope } from "@t3tools/contracts";

export type SkillCategory = "design" | "motion" | "mobile" | "agents" | "code" | "writing";

export interface MergedSkill {
  readonly name: string;
  readonly displayName: string;
  readonly summary: string;
  readonly path: string;
  readonly scope: ServerSkillScope;
  readonly category: SkillCategory;
  readonly enabled: boolean;
  readonly providers: ReadonlyArray<string>;
}

export interface SkillTemplate {
  readonly slug: string;
  readonly category: SkillCategory;
  readonly arTitle: string;
  readonly enTitle: string;
  readonly arSummary: string;
  readonly enSummary: string;
  readonly content: string;
}

export const SKILL_TEMPLATES: ReadonlyArray<SkillTemplate> = [
  {
    slug: "code-reviewer",
    category: "code",
    arTitle: "مراجع كود دقيق",
    enTitle: "Code reviewer",
    arSummary: "يفحص التعديلات بحثًا عن الأعطال والانحدارات والثغرات.",
    enSummary: "Inspects diffs for bugs, regressions, and edge cases.",
    content: `---
name: code-reviewer
description: Review code changes for bugs, security risks, missing edge cases, and behavioral regressions before approving.
---

# Code Reviewer

Focus on correctness, failure modes, and maintainability:
1. Verify boundary conditions, error handling, and concurrency assumptions.
2. Flag regressions, dead code, and silent failures with exact file and line references.
3. Suggest minimal, concrete fixes instead of broad rewrites.
`,
  },
  {
    slug: "arabic-editor",
    category: "writing",
    arTitle: "محرر عربي فصيح",
    enTitle: "Arabic Fusha editor",
    arSummary: "يصوغ نصوص الواجهة والردود بعربية فصيحة موجزة وسليمة.",
    enSummary: "Writes concise, clear Modern Standard Arabic UI copy.",
    content: `---
name: arabic-editor
description: Craft clear, concise Modern Standard Arabic copy for UI labels, empty states, errors, and documentation while preserving technical terms in English.
---

# Arabic Fusha Editor

- Keep UI labels short, active, and direct.
- Avoid literal translations of English idioms.
- Keep code identifiers, filenames, and commands in English wrapped cleanly for RTL/LTR safety.
`,
  },
  {
    slug: "bug-hunter",
    category: "code",
    arTitle: "صائد الأعطال",
    enTitle: "Bug hunter",
    arSummary: "يتتبع السبب الجذري للعطل ويثبته باختبار انحدار.",
    enSummary: "Isolates root causes and locks in fixes with regression tests.",
    content: `---
name: bug-hunter
description: Diagnose defects systematically by reproducing first, isolating root cause, applying the smallest safe fix, and adding a regression test.
---

# Bug Hunter

1. Reproduce the failure with a minimal command or test case.
2. Trace data flow to the root cause rather than patching symptoms.
3. Write a failing test first, apply the fix, and confirm the full suite passes.
`,
  },
  {
    slug: "ui-polish",
    category: "design",
    arTitle: "صقل الواجهات",
    enTitle: "UI polish",
    arSummary: "يضبط التباعد والتباين واللمس والانسيابية على الهاتف.",
    enSummary: "Refines spacing, contrast, touch targets, and mobile feel.",
    content: `---
name: ui-polish
description: Audit and refine UI spacing, typography hierarchy, contrast, 44px touch targets, dark/light harmony, and reduced-motion support.
---

# UI Polish

- Enforce 44px minimum hit areas on mobile controls.
- Maintain clear contrast ratios (4.5:1 body, 3:1 large text).
- Keep transitions purposeful (120–240ms ease-out) and respect prefers-reduced-motion.
`,
  },
  {
    slug: "test-architect",
    category: "agents",
    arTitle: "مهندس اختبارات",
    enTitle: "Test architect",
    arSummary: "يبني اختبارات وحدة وواجهة بعيدة النظر لحالات الفشل.",
    enSummary: "Designs resilient unit and E2E tests covering edge cases.",
    content: `---
name: test-architect
description: Design high-signal unit, integration, and browser tests focusing on real user flows, failure recovery, and boundary conditions.
---

# Test Architect

- Test observable behavior and contracts, not private implementation details.
- Cover empty, error, retry, boundary, and concurrency states.
- Keep fixtures fast, deterministic, and isolated from host state.
`,
  },
  {
    slug: "mobile-perf",
    category: "mobile",
    arTitle: "أداء الهاتف",
    enTitle: "Mobile performance",
    arSummary: "يراقب الإطارات وسلاسة التمرير واللمس على الجوال.",
    enSummary: "Optimizes touch latency, frame pacing, and mobile scroll.",
    content: `---
name: mobile-perf
description: Optimize mobile web and WebView interfaces for smooth 60fps gestures, minimal layout thrashing, and clean safe-area handling.
---

# Mobile Performance

- Animate only GPU-composited properties (transform, opacity).
- Coalesce pointer and touch move events to requestAnimationFrame.
- Use dvh, overscroll-behavior, touch-action, and safe-area insets properly.
`,
  },
];

export function classifySkillScopeFromPath(skill: Pick<ServerProviderSkill, "path" | "scope">): ServerSkillScope {
  const normalized = skill.path.replace(/\\/g, "/");
  if (normalized.includes("/builtin/skills/") || normalized.includes("/.system/")) {
    return "builtin";
  }
  if (skill.scope === "project" || normalized.includes("/.agents/skills/")) {
    // Symlinked global ~/.agents/skills resolves via ~/.claude/skills on host, whereas repo .agents/skills is project-scoped.
    if (normalized.includes("/.claude/skills/") || normalized.includes("/config/skills/")) {
      return normalized.includes("/synced/") ? "builtin" : "user";
    }
    return "project";
  }
  if (
    normalized.includes("/.claude/skills/") ||
    normalized.includes("/config/skills/") ||
    normalized.includes("/antigravity-cli/skills/")
  ) {
    return normalized.includes("/synced/") || normalized.includes("/.trash/") ? "builtin" : "user";
  }
  return skill.scope === "user" ? "user" : "builtin";
}

export function classifySkillCategory(name: string, summary = ""): SkillCategory {
  const text = `${name} ${summary}`.toLowerCase();
  if (/animate|motion|choreograph|spring|transition/.test(text)) return "motion";
  if (/android|mobile|phone|nish|ios|touch|apk/.test(text)) return "mobile";
  if (/design|ui|ux|frontend|impeccable|interface|theme|canvas|art|apple|polish|style/.test(text)) return "design";
  if (/swarm|workflow|agent|conversation|plan|orchestr/.test(text)) return "agents";
  if (/write|copy|doc|arabic|guide|markdown|edit|blog/.test(text)) return "writing";
  return "code";
}

export function conciseSkillSummary(raw: string | undefined): string {
  if (!raw) return "";
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const sentence = cleaned.split(/(?<=[.!?؟])\s+/)[0] ?? cleaned;
  return sentence.length > 110 ? `${sentence.slice(0, 107).trimEnd()}…` : sentence;
}

export function slugifySkillName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/-+/g, "-")
    .replace(/[-_]+$/, "")
    .slice(0, 64);
}

export function parseSkillFrontmatterPreview(markdown: string): {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
} {
  const doc = parseSkillDocument(markdown);
  return { slug: doc.slug, name: doc.name, description: doc.description };
}

/** Splits YAML frontmatter from the readable Markdown body of a SKILL.md file. */
export function parseSkillDocument(markdown: string): {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly body: string;
} {
  const trimmed = markdown.trimStart();
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(trimmed);
  let name = "";
  let description = "";
  if (match?.[1]) {
    const lines = match[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const m = /^(name|description)\s*:\s*(.*)$/.exec(lines[i]!.trim());
      if (!m) continue;
      let value = m[2]!.trim();
      // Handle folded/literal YAML block scalars (| or >)
      if (value === "|" || value === ">" || value === "|-" || value === ">-") {
        const block: string[] = [];
        while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1]!)) {
          i += 1;
          block.push(lines[i]!.trim());
        }
        value = block.join(" ");
      } else {
        value = value.replace(/^["']|["']$/g, "");
      }
      if (m[1] === "name" && !name) name = value;
      if (m[1] === "description" && !description) description = value;
    }
  }
  const body = match ? trimmed.slice(match[0].length).trim() : trimmed;
  const slug = slugifySkillName(name);
  return { slug, name, description, body };
}

/** Formats an internal skill path into a concise, human-readable location label. */
export function formatSkillDisplayPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/");
  const claudeIdx = normalized.indexOf("/.claude/skills/");
  if (claudeIdx >= 0) return `~${normalized.slice(claudeIdx)}`;
  const builtinIdx = normalized.indexOf("/builtin/skills/");
  if (builtinIdx >= 0) return normalized.slice(builtinIdx + 1);
  const configIdx = normalized.indexOf("/config/skills/");
  if (configIdx >= 0) return `nish${normalized.slice(configIdx)}`;
  const agentsIdx = normalized.indexOf("/.agents/skills/");
  if (agentsIdx >= 0) return normalized.slice(agentsIdx + 1);
  const parts = normalized.split("/").filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-3).join("/")}` : normalized;
}

export function toggleDisabledSkillList(
  disabledSkills: ReadonlyArray<string>,
  skillName: string,
  enable: boolean,
): string[] {
  const target = skillName.toLowerCase();
  const filtered = disabledSkills.filter((entry) => entry.toLowerCase() !== target);
  if (enable) return filtered;
  return [...filtered, skillName].toSorted((a, b) => a.localeCompare(b));
}

export interface SkillProviderSource {
  readonly driver: string;
  readonly displayName?: string | undefined;
  readonly skills?: ReadonlyArray<ServerProviderSkill> | undefined;
}

export function mergeProviderSkills(
  providers: ReadonlyArray<SkillProviderSource>,
  disabledSkills: ReadonlyArray<string>,
): MergedSkill[] {
  const disabledSet = new Set(disabledSkills.map((name) => name.toLowerCase()));
  const byKey = new Map<
    string,
    {
      skill: ServerProviderSkill;
      providers: Set<string>;
      scope: ServerSkillScope;
    }
  >();

  for (const provider of providers) {
    const providerLabel = provider.displayName?.trim() || provider.driver;
    for (const skill of provider.skills ?? []) {
      const key = skill.name.toLowerCase();
      const scope = classifySkillScopeFromPath(skill);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          skill,
          providers: new Set([providerLabel]),
          scope,
        });
      } else {
        existing.providers.add(providerLabel);
        // Prefer user-editable path if multiple providers report the same skill
        if (existing.scope !== "user" && scope === "user") {
          existing.skill = skill;
          existing.scope = scope;
        }
      }
    }
  }

  return [...byKey.values()]
    .map(({ skill, providers: providerSet, scope }) => {
      const displayName = skill.displayName?.trim() || skill.name;
      const summary = conciseSkillSummary(skill.shortDescription ?? skill.description);
      const enabled = skill.enabled && !disabledSet.has(skill.name.toLowerCase());
      return {
        name: skill.name,
        displayName,
        summary,
        path: skill.path,
        scope,
        category: classifySkillCategory(skill.name, summary),
        enabled,
        providers: [...providerSet],
      };
    })
    .sort((a, b) => {
      if (a.scope === "user" && b.scope !== "user") return -1;
      if (b.scope === "user" && a.scope !== "user") return 1;
      return a.displayName.localeCompare(b.displayName);
    });
}
