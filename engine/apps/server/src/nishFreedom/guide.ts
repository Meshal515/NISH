// The next steps a model sees with nish_freedom status: the exact folders and commands for this device, so the tool's
// own description stays short (it is in every chat's context; this is read only when a model works on NISH).
import type { NishFreedomStatus } from "@t3tools/contracts";

import type { FreedomPaths } from "./Freedom.ts";

export function freedomGuide(
  status: NishFreedomStatus,
  paths: FreedomPaths,
): ReadonlyArray<string> {
  if (!status.source.enabled)
    return [
      `No copy yet. ask enable, with a summary of what the person wants; once they approve, their copy is at ${paths.source} on the branch mine.`,
    ];
  const steps: string[] = [];
  if (status.engine.setAside)
    steps.push(
      `The build ${status.engine.setAside.engine} was set aside (${status.engine.setAside.reason}): NISH went back to the official engine. Fix it and build under a new id.`,
    );
  if (status.engine.active)
    steps.push(
      `NISH runs the person's build ${status.engine.active}. ask returnToOfficial goes back.`,
    );
  steps.push(
    `Edit only inside ${paths.source}. Test what you change: cd ${paths.source}/engine, node nish/engine/freedom-build.mjs --install-only once, then node_modules/.bin/vp test run <files>.`,
    status.source.dirty
      ? "The copy has unsaved changes: checkpoint (message) once they work. A build needs a checkpoint."
      : "checkpoint (message) after each working change; ask restore (point) brings any point back.",
    `Build: cd ${paths.source}/engine && node nish/engine/freedom-build.mjs --id <short-id> --out ${paths.builds}. It refuses unsaved changes. A change that adds runtime packages is compiled on the device (minutes); or ask sync, let the NISH Freedom build in their repository make it, and bring it in with node nish/engine/freedom-fetch.mjs --id <short-id> --commit <commit> --out ${paths.builds}.`,
    "Then ask apply with args built and id from its output, and a summary. Once approved NISH restarts on it, and goes back to the official engine by itself if it does not start.",
    status.source.personalRemote
      ? "ask sync keeps the person's devices on the same copy. ask share (name, commits: their own commits for one feature, comma separated) offers it to NISH as a pull request; their personal tweaks stay on mine."
      : `For their own repository (other devices, sharing with NISH): they fork ${paths.official.replace(/\.git$/, "")}; get a key for it with request_secret as a file (a token that can write that repository's contents), then ask setRemote (url, tokenFile).`,
  );
  return steps;
}
