import { describe, expect, it } from "vite-plus/test";
import {
  classifySkillCategory,
  classifySkillScopeFromPath,
  conciseSkillSummary,
  formatSkillDisplayPath,
  mergeProviderSkills,
  parseSkillDocument,
  parseSkillFrontmatterPreview,
  slugifySkillName,
  toggleDisabledSkillList,
} from "./skillsHub.logic";

describe("skillsHub.logic", () => {
  it("normalizes slugs safely for filesystem creation", () => {
    expect(slugifySkillName("  Code Reviewer!! ")).toBe("code-reviewer");
    expect(slugifySkillName("---My_Skill 2---")).toBe("my_skill-2");
    expect(slugifySkillName("مهارة")).toBe("");
  });

  it("extracts frontmatter name, slug and description from SKILL.md", () => {
    const parsed = parseSkillFrontmatterPreview(
      `---\nname: "UI Polish"\ndescription: 'Keep spacing and contrast sharp.'\n---\n\n# Body`,
    );
    expect(parsed).toEqual({
      slug: "ui-polish",
      name: "UI Polish",
      description: "Keep spacing and contrast sharp.",
    });
  });

  it("classifies scopes and categories accurately", () => {
    expect(classifySkillScopeFromPath({ path: "/root/.claude/skills/animate/SKILL.md" })).toBe("user");
    expect(classifySkillScopeFromPath({ path: "/root/.nish/data/projects/nish/.agents/skills/nish/SKILL.md" })).toBe(
      "project",
    );
    expect(
      classifySkillScopeFromPath({ path: "/root/.nish/antigravity-acp/builtin/skills/run-workflow/SKILL.md" }),
    ).toBe("builtin");
    expect(classifySkillCategory("animate")).toBe("motion");
    expect(classifySkillCategory("android-app")).toBe("mobile");
    expect(classifySkillCategory("frontend-design")).toBe("design");
  });

  it("deduplicates skills across providers, preserves user path, and reflects disabledSkills", () => {
    const merged = mergeProviderSkills(
      [
        {
          driver: "antigravity",
          displayName: "Antigravity",
          skills: [
            {
              name: "impeccable",
              path: "/root/.nish/builtin/skills/impeccable/SKILL.md",
              enabled: true,
              description: "First sentence here. Second sentence should be trimmed out for clean rows.",
            },
          ],
        },
        {
          driver: "claudeAgent",
          displayName: "Claude",
          skills: [
            {
              name: "impeccable",
              path: "/root/.claude/skills/impeccable/SKILL.md",
              enabled: true,
              description: "Design craft skill.",
            },
            {
              name: "android-app",
              path: "/root/.claude/skills/android-app/SKILL.md",
              enabled: true,
            },
          ],
        },
      ],
      ["impeccable"],
    );

    expect(merged).toHaveLength(2);
    const imp = merged.find((s) => s.name === "impeccable");
    expect(imp?.scope).toBe("user");
    expect(imp?.enabled).toBe(false);
    expect(imp?.providers).toEqual(["Antigravity", "Claude"]);
    expect(imp?.summary).toBe("Design craft skill.");
    expect(conciseSkillSummary("First sentence here. Second sentence ignored.")).toBe("First sentence here.");
  });

  it("toggles disabledSkills case-insensitively without duplicates", () => {
    expect(toggleDisabledSkillList(["Impeccable"], "impeccable", true)).toEqual([]);
    expect(toggleDisabledSkillList(["animate"], "impeccable", false)).toEqual(["animate", "impeccable"]);
    expect(toggleDisabledSkillList(["animate"], "animate", false)).toEqual(["animate"]);
  });

  it("separates YAML frontmatter from clean markdown body in SKILL.md", () => {
    const doc = parseSkillDocument(
      `---\nname: "algorithmic-art"\ndescription: |\n  Creating algorithmic art using p5.js.\n  Keep randomness seeded.\nlicense: MIT\n---\n\n# Algorithmic Art\n\nFollow these steps carefully.\n`,
    );
    expect(doc).toEqual({
      slug: "algorithmic-art",
      name: "algorithmic-art",
      description: "Creating algorithmic art using p5.js. Keep randomness seeded.",
      body: "# Algorithmic Art\n\nFollow these steps carefully.",
    });
  });

  it("formats long filesystem skill paths concisely", () => {
    expect(formatSkillDisplayPath("/root/.claude/skills/algorithmic-art/SKILL.md")).toBe(
      "~/.claude/skills/algorithmic-art/SKILL.md",
    );
    expect(
      formatSkillDisplayPath(
        "/root/.nish/data/projects/nish/.agents/skills/nish-product-design-authority/SKILL.md",
      ),
    ).toBe(".agents/skills/nish-product-design-authority/SKILL.md");
    expect(
      formatSkillDisplayPath(
        "/root/.nish/data/userdata/providers/antigravity/hash/antigravity-acp/builtin/skills/run-workflow/SKILL.md",
      ),
    ).toBe("builtin/skills/run-workflow/SKILL.md");
  });
});
