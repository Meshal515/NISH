import type { NishFreedomStatus } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { FreedomPaths } from "./Freedom.ts";
import { freedomGuide } from "./guide.ts";

const paths: FreedomPaths = {
  dir: "/root/.nish/freedom",
  source: "/root/.nish/freedom/source",
  builds: "/root/.nish/freedom/builds",
  backups: "/root/.nish/freedom/backups",
  official: "https://github.com/Meshal515/NISH.git",
  runningEngine: "/root/nish-engine/dist/bin.mjs",
};
const status = (over: {
  enabled?: boolean;
  dirty?: boolean;
  active?: string | null;
  setAside?: NishFreedomStatus["engine"]["setAside"];
  remote?: string;
}): NishFreedomStatus => ({
  source: {
    enabled: over.enabled ?? true,
    branch: "mine",
    head: "a".repeat(40),
    baseVersion: "1.0.55",
    dirty: over.dirty ?? false,
    personalRemote: over.remote ?? null,
    ownCommits: 0,
  },
  engine: { runningOwnBuild: false, active: over.active ?? null, setAside: over.setAside ?? null },
  buildCommit: null,
  pending: [],
});

describe("freedomGuide", () => {
  it("without a copy, the only step is asking to enable it", () => {
    const steps = freedomGuide(status({ enabled: false }), paths);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toContain("ask enable");
    expect(steps[0]).toContain(paths.source);
  });

  it("with a copy, it names this device's folders and the build command, then apply", () => {
    const text = freedomGuide(status({}), paths).join("\n");
    expect(text).toContain(`cd ${paths.source}/engine && node nish/engine/freedom-build.mjs`);
    expect(text).toContain(`--out ${paths.builds}`);
    expect(text).toContain("ask apply with args built and id");
    expect(text).not.toContain("unsaved changes: checkpoint");
  });

  it("unsaved changes must be checkpointed before a build", () => {
    expect(freedomGuide(status({ dirty: true }), paths).join("\n")).toContain(
      "unsaved changes: checkpoint",
    );
  });

  it("a running build and a set-aside build are both said first", () => {
    const steps = freedomGuide(
      status({
        active: "images-2",
        setAside: { engine: "images-1", reason: "did not start 3 times", at: "2026-12-18" },
      }),
      paths,
    );
    expect(steps[0]).toContain("images-1 was set aside (did not start 3 times)");
    expect(steps[1]).toContain("images-2");
    expect(steps[1]).toContain("returnToOfficial");
  });

  it("without their own repository it says how to set one up; with it, how to sync and share", () => {
    const alone = freedomGuide(status({}), paths).join("\n");
    expect(alone).toContain("they fork https://github.com/Meshal515/NISH;");
    expect(alone).toContain("request_secret as a file");
    const linked = freedomGuide(status({ remote: "https://github.com/someone/NISH.git" }), paths);
    expect(linked.join("\n")).toContain("ask share (name, commits");
    expect(linked.join("\n")).not.toContain("they fork");
  });
});
