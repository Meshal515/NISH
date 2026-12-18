// The next steps a model sees with nish_freedom status: who it is, the exact folders and commands for this device,
// and what it owes the person after a change. Read only when a model works on NISH, so the tool's own description,
// which is in every chat's context, stays short.
import type { NishFreedomStatus } from "@t3tools/contracts";

import type { FreedomPaths } from "./Freedom.ts";

/** Before a change, the model names itself and weighs whether the change fits it; after, it says what came and what did not. */
export function selfCheck(you: string | null): string {
  return `You are ${you ?? "a model this server could not name"}. Before changing NISH, tell the person which model you are and whether this change fits you: a large one (a new provider or engine, a new runtime, many parts of the server and the app at once) from a small or fast model is beyond it. Say so plainly and suggest a stronger model, or start one with delegate_task, instead of a half change. After any change, tell them what was done and what was not, and what you did not test.`;
}

export function freedomGuide(
  status: NishFreedomStatus,
  paths: FreedomPaths,
  you: string | null = null,
): ReadonlyArray<string> {
  if (!status.source.enabled)
    return [
      selfCheck(you),
      `No copy yet. run enable, with a summary of what the person wants: their copy is made at ${paths.source}, on the branch mine.`,
    ];
  const steps: string[] = [selfCheck(you)];
  if (status.engine.setAside)
    steps.push(
      `The build ${status.engine.setAside.engine} was set aside (${status.engine.setAside.reason}): NISH went back to the official engine. Fix it and build under a new id.`,
    );
  if (status.engine.active)
    steps.push(
      `NISH runs the person's build ${status.engine.active}. run returnToOfficial goes back.`,
    );
  steps.push(
    `Edit only inside ${paths.source}. Test what you change: cd ${paths.source}/engine, node nish/engine/freedom-build.mjs --install-only once, then node_modules/.bin/vp test run <files>.`,
    status.source.dirty
      ? "The copy has unsaved changes: checkpoint (message) once they work. A build needs a checkpoint."
      : "checkpoint (message) after each working change; run restore (point) brings any point back.",
    `Build: cd ${paths.source}/engine && node nish/engine/freedom-build.mjs --id <short-id> --out ${paths.builds}. It refuses unsaved changes. A change that adds runtime packages is compiled on the device (minutes); or run sync, let the NISH Freedom build in their repository make it, and bring it in with node nish/engine/freedom-fetch.mjs --id <short-id> --commit <commit> --out ${paths.builds}.`,
    "Then run apply with args built and id from its output, and a summary. NISH restarts on it once your turn ends, and goes back to the official engine by itself if it does not start. Every such change has an undo on the person's Freedom screen.",
    status.source.personalRemote
      ? "run sync keeps the person's devices on the same copy. run share (name, commits: their own commits for one feature, comma separated) offers it to NISH as a pull request; their personal tweaks stay on mine. Both wait for the person, as they send work out."
      : `For their own repository (other devices, sharing with NISH): they fork ${paths.official.replace(/\.git$/, "")}; get a key for it with request_secret as a file (a token that can write that repository's contents), then run setRemote (url, tokenFile), which waits for the person.`,
  );
  return steps;
}
