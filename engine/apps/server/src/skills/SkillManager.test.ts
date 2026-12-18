import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { deleteSkill, readSkill, saveSkill } from "./SkillManager.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("SkillManager", () => {
  it("creates, reads, overwrites, and deletes a user skill safely", async () => {
    const root = makeTempDir("nish-skills-root-");

    const saved = await Effect.runPromise(
      saveSkill(
        {
          slug: "clean-review",
          name: "Clean Review",
          description: "Review diffs with focus on bugs and regressions.",
          content: "# Clean Review\n\nCheck edge cases first.",
        },
        { userSkillsRoot: root },
      ),
    );
    expect(saved.slug).toBe("clean-review");
    expect(saved.path).toBe(path.join(fs.realpathSync(root), "clean-review", "SKILL.md"));

    // Rejects duplicate without overwrite=true
    const dupErr = await Effect.runPromise(
      Effect.flip(
        saveSkill(
          { slug: "clean-review", content: "updated" },
          { userSkillsRoot: root },
        ),
      ),
    );
    expect(dupErr.reason).toBe("already-exists");

    // Reads back with frontmatter and editable/deletable flags
    const read = await Effect.runPromise(
      readSkill({ path: saved.path }, new Set(), { userSkillsRoot: root }),
    );
    expect(read.scope).toBe("user");
    expect(read.editable).toBe(true);
    expect(read.deletable).toBe(true);
    expect(read.content).toContain("name: Clean Review");
    expect(read.content).toContain("# Clean Review");

    // Overwrites cleanly
    await Effect.runPromise(
      saveSkill(
        {
          slug: "clean-review",
          content: "---\nname: Clean Review\ndescription: Updated\n---\n\nNew instructions.",
          overwrite: true,
        },
        { userSkillsRoot: root },
      ),
    );
    const reread = await Effect.runPromise(
      readSkill({ path: saved.path }, new Set(), { userSkillsRoot: root }),
    );
    expect(reread.content).toContain("New instructions.");

    // Deletes safely
    const deleted = await Effect.runPromise(
      deleteSkill({ path: saved.path }, { userSkillsRoot: root }),
    );
    expect(deleted).toEqual({ deleted: true, slug: "clean-review" });
    expect(fs.existsSync(path.dirname(saved.path))).toBe(false);
  });

  it("blocks path traversal, arbitrary file reads, and deleting built-in or reserved skills", async () => {
    const root = makeTempDir("nish-skills-sec-");
    const outside = makeTempDir("nish-outside-");
    const secretFile = path.join(outside, "secret.txt");
    const builtinSkill = path.join(outside, "builtin", "skills", "core", "SKILL.md");
    fs.mkdirSync(path.dirname(builtinSkill), { recursive: true });
    fs.writeFileSync(secretFile, "top-secret", "utf8");
    fs.writeFileSync(builtinSkill, "---\nname: core\n---\nBuilt-in.", "utf8");

    // Arbitrary non-skill read blocked
    const readArbitrary = await Effect.runPromise(
      Effect.flip(readSkill({ path: secretFile }, new Set(), { userSkillsRoot: root })),
    );
    expect(readArbitrary.reason).toBe("not-allowed");

    // Built-in skill can be read when registered by a provider, but cannot be edited or deleted
    const readBuiltin = await Effect.runPromise(
      readSkill({ path: builtinSkill }, new Set([builtinSkill]), { userSkillsRoot: root }),
    );
    expect(readBuiltin.scope).toBe("builtin");
    expect(readBuiltin.editable).toBe(false);
    expect(readBuiltin.deletable).toBe(false);

    const deleteBuiltin = await Effect.runPromise(
      Effect.flip(deleteSkill({ path: builtinSkill }, { userSkillsRoot: root })),
    );
    expect(deleteBuiltin.reason).toBe("not-allowed");

    // Reserved slug blocked
    const saveReserved = await Effect.runPromise(
      Effect.flip(saveSkill({ slug: "synced", content: "bad" }, { userSkillsRoot: root })),
    );
    expect(saveReserved.reason).toBe("invalid-slug");

    // Symlink escape inside userSkillsRoot blocked
    const linkedDir = path.join(root, "escape-link");
    fs.symlinkSync(outside, linkedDir);
    const saveSymlink = await Effect.runPromise(
      Effect.flip(
        saveSkill({ slug: "escape-link", content: "pwn", overwrite: true }, { userSkillsRoot: root }),
      ),
    );
    expect(saveSymlink.reason).toBe("not-allowed");
    const deleteSymlink = await Effect.runPromise(
      Effect.flip(deleteSkill({ path: linkedDir }, { userSkillsRoot: root })),
    );
    expect(deleteSymlink.reason).toBe("not-allowed");
  });
});
