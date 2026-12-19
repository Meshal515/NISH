// Loopback client for the singleton NISH PC Real-Time Control Runtime daemon.
// Isolated inside `nishControl/` so upstream T3 updates merge cleanly with zero conflicts.
import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

export interface RuntimeStateRecord {
  readonly pid: number;
  readonly host: string;
  readonly port: number;
  readonly token: string;
  readonly started_at?: number;
  readonly version?: string;
}

export class NishControlError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const defaultRuntimeStatePath = (env: NodeJS.ProcessEnv = process.env): string =>
  env.NISH_PC_RUNTIME_STATE?.trim() ||
  join(homedir(), ".nish", "userdata", "nish-pc-runtime.json");

export function readRuntimeState(statePath: string = defaultRuntimeStatePath()): RuntimeStateRecord | null {
  if (!existsSync(statePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(statePath, "utf8")) as Partial<RuntimeStateRecord>;
    if (
      typeof raw.host !== "string" ||
      typeof raw.port !== "number" ||
      typeof raw.token !== "string" ||
      raw.port <= 0 ||
      raw.token.length < 8
    ) {
      return null;
    }
    return {
      pid: typeof raw.pid === "number" ? raw.pid : 0,
      host: raw.host,
      port: raw.port,
      token: raw.token,
      ...(typeof raw.started_at === "number" ? { started_at: raw.started_at } : {}),
      ...(typeof raw.version === "string" ? { version: raw.version } : {}),
    };
  } catch {
    return null;
  }
}

export interface RpcOptions {
  readonly method?: "GET" | "POST";
  readonly path: string;
  readonly body?: Readonly<Record<string, unknown>>;
  readonly callerModel?: string | null;
  readonly timeoutMs?: number;
  readonly statePath?: string;
}

export async function callRuntimeDaemon<T = Record<string, unknown>>(
  opts: RpcOptions,
): Promise<T> {
  const state = readRuntimeState(opts.statePath);
  if (!state) {
    throw new NishControlError(
      "runtime_offline",
      "NISH PC Runtime daemon is not running (state file missing). Start it via the freefall MCP shim or pc_runtime.daemon.",
    );
  }
  // Security: enforce loopback-only transport!
  if (state.host !== "127.0.0.1" && state.host !== "::1" && state.host !== "localhost") {
    throw new NishControlError("invalid_host", `Refusing non-loopback runtime host: ${state.host}`);
  }

  const method = opts.method ?? "POST";
  const payload = method === "POST" ? Buffer.from(JSON.stringify(opts.body ?? {}), "utf8") : undefined;

  return await new Promise<T>((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: state.host,
        port: state.port,
        path: opts.path,
        method,
        timeout: opts.timeoutMs ?? 20_000,
        headers: {
          Authorization: `Bearer ${state.token}`,
          "Content-Type": "application/json; charset=utf-8",
          ...(payload ? { "Content-Length": String(payload.length) } : {}),
          ...(opts.callerModel ? { "X-Nish-Model": opts.callerModel } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          const code = res.statusCode ?? 500;
          try {
            const parsed = JSON.parse(text) as T;
            if (code >= 400) {
              reject(new NishControlError(`http_${code}`, `Runtime returned HTTP ${code}: ${text.slice(0, 300)}`));
              return;
            }
            resolve(parsed);
          } catch {
            reject(new NishControlError("invalid_response", `Non-JSON response (HTTP ${code}): ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new NishControlError("timeout", `PC Runtime request ${opts.path} timed out.`));
    });
    req.on("error", (err) => {
      reject(
        err instanceof NishControlError
          ? err
          : new NishControlError("connection_failed", `PC Runtime unreachable: ${err.message}`),
      );
    });
    if (payload) req.write(payload);
    req.end();
  });
}
