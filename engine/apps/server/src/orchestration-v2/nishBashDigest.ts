// oxlint-disable effecttsgo/node-builtin-import -- a Claude Agent SDK hook callback: plain async code, no Effect runtime.
// NISH's error digest. A long test or build log reaches the model as its first lines and then nothing, so the
// failures at the end are lost, and the agent spends a step searching for them. For those commands only, the
// model gets the start, every failure with its context, the summary at the end, and the path of the full log.
// Other output (a file printed, a search) is never shortened: shortening it costs more than it saves.
import type { HookCallback, HookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

/** Full logs of digested commands: outside the project, so nothing is added to the user's files. */
export const NISH_COMMAND_LOG_DIR = NodePath.join(NodeOS.tmpdir(), "nish-command-logs");

const TEST_OR_BUILD =
  /(^|[\s;&|(])(npm|pnpm|yarn|bun|vp)\s+(run\s+)?(test|build|check|typecheck|lint)\b|\b(vitest|jest|mocha|pytest|tox|cargo\s+(test|build|check)|go\s+(test|build|vet)|gradlew?|mvn|make|tsc|eslint|oxlint|ruff|mypy|ctest|dotnet\s+(test|build))\b/;
const FAILURE = /\b(fail(ed|ure|ing)?|error|errors|exception|traceback|panic|assert(ion)?|expected|✗|×|FAIL|ERR!)\b|✗|×/i;
export const DIGEST_MIN_CHARS = 6_000;
const HEAD_LINES = 25;
const TAIL_LINES = 40;
const MAX_FAILURE_LINES = 80;

export interface BashOutput {
  readonly stdout: string;
  readonly stderr: string;
  readonly interrupted: boolean;
  readonly isImage: boolean;
}

/** The digest of a long test or build log, or null to leave the output as it is. */
export function digestBashOutput(command: string, output: BashOutput, savedPath: string): BashOutput | null {
  if (output.isImage || !TEST_OR_BUILD.test(command)) return null;
  const all = output.stderr ? `${output.stdout}\n${output.stderr}` : output.stdout;
  if (all.length < DIGEST_MIN_CHARS) return null;
  const lines = all.split("\n");
  const keep = new Set<number>();
  for (let i = 0; i < Math.min(HEAD_LINES, lines.length); i++) keep.add(i);
  for (let i = Math.max(0, lines.length - TAIL_LINES); i < lines.length; i++) keep.add(i);
  let failures = 0;
  for (let i = 0; i < lines.length && failures < MAX_FAILURE_LINES; i++) {
    if (!FAILURE.test(lines[i]!)) continue;
    failures++;
    for (let j = Math.max(0, i - 1); j <= Math.min(lines.length - 1, i + 2); j++) keep.add(j);
  }
  const kept = [...keep].toSorted((a, b) => a - b);
  const out: string[] = [];
  let previous = -1;
  for (const i of kept) {
    if (i !== previous + 1) out.push(`… ${i - previous - 1} lines …`);
    out.push(lines[i]!);
    previous = i;
  }
  if (previous < lines.length - 1) out.push(`… ${lines.length - 1 - previous} lines …`);
  const note = `[NISH: ${lines.length} lines shortened to the start, ${failures} failure lines with context, and the end. Full log: ${savedPath}]`;
  const digest = `${note}\n${out.join("\n")}`;
  // Only worth it when it is clearly shorter.
  if (digest.length > all.length * 0.7) return null;
  return { stdout: digest, stderr: "", interrupted: output.interrupted, isImage: false };
}

/** A PostToolUse hook for the Claude Agent SDK: digests long Bash test and build logs, keeping the full log. */
export const nishBashDigestHook =
  (logDir: string): HookCallback =>
  async (input) => {
    const event = input as {
      hook_event_name?: string;
      tool_name?: string;
      tool_input?: { command?: unknown };
      tool_response?: Partial<BashOutput>;
    };
    if (event.hook_event_name !== "PostToolUse" || event.tool_name !== "Bash") return {};
    const command = typeof event.tool_input?.command === "string" ? event.tool_input.command : "";
    const response = event.tool_response;
    if (!response || typeof response.stdout !== "string") return {};
    const output: BashOutput = {
      stdout: response.stdout,
      stderr: typeof response.stderr === "string" ? response.stderr : "",
      interrupted: response.interrupted === true,
      isImage: response.isImage === true,
    };
    const all = output.stderr ? `${output.stdout}\n${output.stderr}` : output.stdout;
    const path = NodePath.join(logDir, `${NodeCrypto.createHash("sha256").update(command).update(all).digest("hex").slice(0, 16)}.log`);
    const digest = digestBashOutput(command, output, path);
    if (!digest) return {};
    try {
      NodeFS.mkdirSync(logDir, { recursive: true });
      NodeFS.writeFileSync(path, all);
    } catch {
      return {}; // without the full log on disk, the model keeps the original output
    }
    return { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: digest } } as HookJSONOutput;
  };
