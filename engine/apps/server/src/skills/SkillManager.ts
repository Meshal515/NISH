import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import {
  SERVER_SKILL_SLUG_PATTERN,
  ServerSkillError,
  type ServerDeleteSkillInput,
  type ServerDeleteSkillResult,
  type ServerProvider,
  type ServerReadSkillInput,
  type ServerReadSkillResult,
  type ServerSaveSkillInput,
  type ServerSaveSkillResult,
  type ServerSkillScope,
} from "@t3tools/contracts";

const MAX_SKILL_BYTES = 512 * 1024;
const RESERVED_SLUGS = new Set([".trash", "synced", ".system", ".", ".."]);

export interface SkillManagerOptions {
  readonly userSkillsRoot?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly homeDir?: string;
}

export function resolveUserSkillsRoot(options: SkillManagerOptions = {}): string {
  if (options.userSkillsRoot) return path.resolve(options.userSkillsRoot);
  const env = options.env ?? process.env;
  const home = options.homeDir ?? env.HOME ?? os.homedir();
  const claudeDir = env.CLAUDE_CONFIG_DIR?.trim();
  return path.resolve(claudeDir ? path.join(claudeDir, "skills") : path.join(home, ".claude", "skills"));
}

function safeRealpath(target: string): string | null {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function isStrictlyInside(rootReal: string, targetReal: string): boolean {
  const rel = path.relative(rootReal, targetReal);
  return rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function formatYamlScalar(value: string): string {
  const singleLine = value.replace(/\r?\n/g, " ").trim();
  if (/^[A-Za-z0-9 ._/-]+$/.test(singleLine) && !singleLine.includes(": ")) {
    return singleLine;
  }
  return JSON.stringify(singleLine);
}

function ensureFrontmatter(content: string, slug: string, name?: string, description?: string): string {
  const trimmedStart = content.trimStart();
  if (/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(trimmedStart)) {
    return content;
  }
  const lines = ["---", `name: ${formatYamlScalar(name?.trim() || slug)}`];
  const desc = description?.trim();
  if (desc) lines.push(`description: ${formatYamlScalar(desc)}`);
  lines.push("---", "");
  return `${lines.join("\n")}${content.replace(/^\r?\n/, "")}`;
}

function classifySkillScope(
  targetReal: string,
  userRootReal: string | null,
): { readonly scope: ServerSkillScope; readonly editable: boolean; readonly deletable: boolean; readonly slug: string } {
  const base = path.basename(targetReal);
  const parentName = path.basename(path.dirname(targetReal));
  const fallbackSlug = base.toLowerCase() === "skill.md" ? parentName : base.replace(/\.md$/i, "");

  if (userRootReal && isStrictlyInside(userRootReal, targetReal)) {
    const relParts = path.relative(userRootReal, targetReal).split(path.sep);
    const top = relParts[0] ?? "";
    const managed =
      relParts.length === 2 &&
      relParts[1]?.toLowerCase() === "skill.md" &&
      !RESERVED_SLUGS.has(top) &&
      SERVER_SKILL_SLUG_PATTERN.test(top);
    if (managed) {
      return { scope: "user", editable: true, deletable: true, slug: top };
    }
    const singleFile =
      relParts.length === 1 &&
      top.toLowerCase().endsWith(".md") &&
      !RESERVED_SLUGS.has(top.replace(/\.md$/i, ""));
    if (singleFile) {
      return { scope: "user", editable: true, deletable: false, slug: top.replace(/\.md$/i, "") };
    }
    return { scope: "builtin", editable: false, deletable: false, slug: fallbackSlug };
  }

  const normalized = targetReal.replace(/\\/g, "/");
  if (
    !normalized.includes("/builtin/") &&
    !normalized.includes("/.system/") &&
    (normalized.includes("/.agents/skills/") || normalized.includes("/.claude/skills/"))
  ) {
    return { scope: "project", editable: false, deletable: false, slug: fallbackSlug };
  }
  return { scope: "builtin", editable: false, deletable: false, slug: fallbackSlug };
}

export function collectKnownSkillPaths(providers: ReadonlyArray<ServerProvider>): Set<string> {
  const paths = new Set<string>();
  for (const provider of providers) {
    for (const skill of provider.skills ?? []) {
      if (skill.path) paths.add(path.resolve(skill.path));
    }
    for (const workspace of provider.workspaces ?? []) {
      for (const skill of workspace.skills ?? []) {
        if (skill.path) paths.add(path.resolve(skill.path));
      }
    }
  }
  return paths;
}

export function readSkill(
  input: ServerReadSkillInput,
  knownSkillPaths: ReadonlySet<string>,
  options: SkillManagerOptions = {},
): Effect.Effect<ServerReadSkillResult, ServerSkillError> {
  return Effect.try({
    try: () => {
      const userRoot = resolveUserSkillsRoot(options);
      const userRootReal = safeRealpath(userRoot);
      const requested = path.resolve(input.path);
      const targetReal = safeRealpath(requested);
      if (!targetReal) {
        throw new ServerSkillError({ reason: "not-found", detail: "Skill file was not found." });
      }
      const stat = fs.statSync(targetReal);
      if (!stat.isFile()) {
        throw new ServerSkillError({ reason: "not-found", detail: "Skill path is not a file." });
      }
      if (!targetReal.toLowerCase().endsWith(".md")) {
        throw new ServerSkillError({ reason: "not-allowed", detail: "Only Markdown skill files can be read." });
      }
      const inUserRoot = userRootReal !== null && isStrictlyInside(userRootReal, targetReal);
      let isKnown = inUserRoot || knownSkillPaths.has(requested) || knownSkillPaths.has(targetReal);
      if (!isKnown) {
        for (const known of knownSkillPaths) {
          if (safeRealpath(known) === targetReal) {
            isKnown = true;
            break;
          }
        }
      }
      if (!isKnown) {
        throw new ServerSkillError({
          reason: "not-allowed",
          detail: "Path does not belong to a registered skill.",
        });
      }
      if (stat.size > MAX_SKILL_BYTES) {
        throw new ServerSkillError({
          reason: "too-large",
          detail: "Skill file exceeds the 512 KB limit.",
        });
      }
      const content = fs.readFileSync(targetReal, "utf8");
      const meta = classifySkillScope(targetReal, userRootReal);
      return {
        path: targetReal,
        slug: meta.slug || "skill",
        scope: meta.scope,
        editable: meta.editable,
        deletable: meta.deletable,
        content,
      };
    },
    catch: (error) =>
      error instanceof ServerSkillError
        ? error
        : new ServerSkillError({
            reason: "io-error",
            detail: error instanceof Error ? error.message : "Failed to read skill file.",
          }),
  });
}

export function saveSkill(
  input: ServerSaveSkillInput,
  options: SkillManagerOptions = {},
): Effect.Effect<ServerSaveSkillResult, ServerSkillError> {
  return Effect.try({
    try: () => {
      const slug = input.slug.trim();
      if (!SERVER_SKILL_SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) {
        throw new ServerSkillError({
          reason: "invalid-slug",
          detail: "Skill identifier must use lowercase letters, numbers, dashes or underscores.",
        });
      }
      const finalContent = ensureFrontmatter(input.content, slug, input.name, input.description);
      if (Buffer.byteLength(finalContent, "utf8") > MAX_SKILL_BYTES) {
        throw new ServerSkillError({
          reason: "too-large",
          detail: "Skill content exceeds the 512 KB limit.",
        });
      }
      const userRoot = resolveUserSkillsRoot(options);
      fs.mkdirSync(userRoot, { recursive: true });
      const userRootReal = fs.realpathSync(userRoot);
      const skillDir = path.join(userRootReal, slug);
      if (!isStrictlyInside(userRootReal, skillDir)) {
        throw new ServerSkillError({ reason: "not-allowed", detail: "Skill directory escapes user root." });
      }
      if (fs.existsSync(skillDir)) {
        const lstat = fs.lstatSync(skillDir);
        if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
          throw new ServerSkillError({
            reason: "not-allowed",
            detail: "Cannot write into a symlinked or non-directory skill entry.",
          });
        }
      }
      const skillFile = path.join(skillDir, "SKILL.md");
      if (fs.existsSync(skillFile) && input.overwrite !== true) {
        throw new ServerSkillError({
          reason: "already-exists",
          detail: `A skill named "${slug}" already exists.`,
        });
      }
      fs.mkdirSync(skillDir, { recursive: true });
      const tempFile = path.join(skillDir, `.SKILL.md.${process.pid}.${Date.now()}.tmp`);
      try {
        fs.writeFileSync(tempFile, finalContent, "utf8");
        fs.renameSync(tempFile, skillFile);
      } catch (err) {
        try {
          if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {
          // ignore cleanup failure
        }
        throw err;
      }
      return { path: skillFile, slug };
    },
    catch: (error) =>
      error instanceof ServerSkillError
        ? error
        : new ServerSkillError({
            reason: "io-error",
            detail: error instanceof Error ? error.message : "Failed to save skill.",
          }),
  });
}

export function deleteSkill(
  input: ServerDeleteSkillInput,
  options: SkillManagerOptions = {},
): Effect.Effect<ServerDeleteSkillResult, ServerSkillError> {
  return Effect.try({
    try: () => {
      const userRoot = resolveUserSkillsRoot(options);
      const userRootReal = safeRealpath(userRoot);
      if (!userRootReal) {
        throw new ServerSkillError({ reason: "not-found", detail: "User skills folder does not exist." });
      }
      const requested = path.resolve(input.path);
      const targetReal = safeRealpath(requested);
      if (!targetReal) {
        throw new ServerSkillError({ reason: "not-found", detail: "Skill was not found." });
      }
      if (!isStrictlyInside(userRootReal, targetReal)) {
        throw new ServerSkillError({
          reason: "not-allowed",
          detail: "Only user-installed skills can be deleted.",
        });
      }
      const relParts = path.relative(userRootReal, targetReal).split(path.sep);
      const slug = relParts[0] ?? "";
      const isDirectSkillFile = relParts.length === 2 && relParts[1]?.toLowerCase() === "skill.md";
      const isDirectSkillDir = relParts.length === 1 && fs.statSync(targetReal).isDirectory();
      if (
        (!isDirectSkillFile && !isDirectSkillDir) ||
        RESERVED_SLUGS.has(slug) ||
        !SERVER_SKILL_SLUG_PATTERN.test(slug)
      ) {
        throw new ServerSkillError({
          reason: "not-allowed",
          detail: "This skill cannot be deleted.",
        });
      }
      const skillDir = path.join(userRootReal, slug);
      const lstat = fs.lstatSync(skillDir);
      if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
        throw new ServerSkillError({
          reason: "not-allowed",
          detail: "Cannot delete a symlinked skill entry.",
        });
      }
      fs.rmSync(skillDir, { recursive: true, force: false });
      return { deleted: true, slug };
    },
    catch: (error) =>
      error instanceof ServerSkillError
        ? error
        : new ServerSkillError({
            reason: "io-error",
            detail: error instanceof Error ? error.message : "Failed to delete skill.",
          }),
  });
}
