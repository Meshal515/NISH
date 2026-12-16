import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as Effect from "effect/Effect";
import type { ServerSettingsError } from "@t3tools/contracts";

import type { ServerSettingsService } from "../serverSettings.ts";

const execFileAsync = promisify(execFile);

export const GITHUB_MCP_URL = "https://api.githubcopilot.com/mcp/";

export type ConnectGithubMcpResult =
  | { readonly connected: true; readonly login: string | null }
  | { readonly connected: false; readonly reason: "not_signed_in" | "gh_unavailable" };

export function parseGhHostsLogin(hostsYaml: string): string | null {
  const match = /^github\.com:[ \t]*(?:\r?\n[ \t]+.*)*?\r?\n[ \t]+user:[ \t]*([A-Za-z0-9-]+)[ \t]*$/m.exec(
    hostsYaml,
  );
  return match?.[1] ?? null;
}

async function readGhToken(): Promise<
  | { readonly ok: true; readonly token: string; readonly login: string | null }
  | { readonly ok: false; readonly reason: "not_signed_in" | "gh_unavailable" }
> {
  const envToken = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "").trim();
  let login: string | null = null;
  try {
    const hostsPath = path.join(os.homedir(), ".config", "gh", "hosts.yml");
    const yaml = await readFile(hostsPath, "utf8");
    login = parseGhHostsLogin(yaml);
  } catch {
    // ignore missing hosts.yml
  }

  try {
    const { stdout } = await execFileAsync("gh", ["auth", "token", "-h", "github.com"], {
      timeout: 5_000,
      windowsHide: true,
      maxBuffer: 64 * 1024,
    });
    const token = stdout.trim();
    if (token) return { ok: true, token, login };
    return envToken
      ? { ok: true, token: envToken, login }
      : { ok: false, reason: "not_signed_in" };
  } catch (error) {
    if (envToken) return { ok: true, token: envToken, login };
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT") return { ok: false, reason: "gh_unavailable" };
    return { ok: false, reason: "not_signed_in" };
  }
}

/**
 * Connects GitHub's hosted MCP server using the host's signed-in GitHub CLI session (or GH_TOKEN),
 * keeping the OAuth token strictly server-side instead of making the user paste a PAT manually.
 */
export function connectGithubMcp(
  serverSettings: Pick<ServerSettingsService["Service"], "updateSettings">,
): Effect.Effect<ConnectGithubMcpResult, ServerSettingsError> {
  return Effect.gen(function* () {
    const resolved = yield* Effect.promise(() => readGhToken());
    if (!resolved.ok) {
      const result: ConnectGithubMcpResult = { connected: false, reason: resolved.reason };
      return result;
    }
    yield* serverSettings.updateSettings({
      mcpGatewayEnabled: true,
      mcpServers: {
        github: {
          enabled: true,
          transport: {
            type: "http",
            url: GITHUB_MCP_URL,
            headers: [
              {
                name: "Authorization",
                value: `Bearer ${resolved.token}`,
                sensitive: true,
              },
            ],
          },
        },
      },
    });
    const result: ConnectGithubMcpResult = { connected: true, login: resolved.login };
    return result;
  });
}
