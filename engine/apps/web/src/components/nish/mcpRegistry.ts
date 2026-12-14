import { useEffect, useState } from "react";

/**
 * The official MCP Registry (registry.modelcontextprotocol.io), read straight from the phone: it
 * serves CORS to everyone and needs no account. Only servers with a hosted (streamable HTTP)
 * address are offered, since a phone can't run most package-based servers.
 */
const REGISTRY = "https://registry.modelcontextprotocol.io/v0/servers";

export interface RegistryServer {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly site: string | undefined;
  readonly url: string;
  readonly needsHeaders: boolean;
}

interface RawRemote {
  readonly type?: string;
  readonly url?: string;
  readonly headers?: ReadonlyArray<{ readonly isRequired?: boolean }>;
}
interface RawEntry {
  readonly server?: {
    readonly name?: string;
    readonly title?: string;
    readonly description?: string;
    readonly websiteUrl?: string;
    readonly remotes?: ReadonlyArray<RawRemote>;
  };
  readonly _meta?: Record<string, { readonly isLatest?: boolean; readonly status?: string }>;
}

const host = (url: string | undefined) => {
  if (!url) return undefined;
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
};

function readEntry(entry: RawEntry): RegistryServer | null {
  const server = entry.server;
  const official = entry._meta?.["io.modelcontextprotocol.registry/official"];
  if (!server?.name || official?.isLatest === false || official?.status === "deleted") return null;
  const remote = server.remotes?.find(
    (candidate) => candidate.type === "streamable-http" && candidate.url?.startsWith("https://"),
  );
  if (!remote?.url) return null;
  const short = server.name.split("/").pop() ?? server.name;
  return {
    name: server.name,
    title: server.title?.trim() || short,
    description: server.description?.trim() ?? "",
    site: host(server.websiteUrl) ?? host(remote.url),
    url: remote.url,
    needsHeaders: remote.headers?.some((header) => header.isRequired) ?? false,
  };
}

export type RegistryState =
  | { readonly phase: "idle" }
  | { readonly phase: "loading"; readonly items: ReadonlyArray<RegistryServer> }
  | {
      readonly phase: "ready";
      readonly items: ReadonlyArray<RegistryServer>;
      readonly next: string | null;
    }
  | { readonly phase: "failed"; readonly items: ReadonlyArray<RegistryServer> };

/** Pages of the registry for a search; `more` loads the next page, `retry` the failed one. */
export function useMcpRegistry(search: string, enabled: boolean) {
  const [state, setState] = useState<RegistryState>({ phase: "idle" });
  const [request, setRequest] = useState<{ cursor: string | null; attempt: number }>({
    cursor: null,
    attempt: 0,
  });
  const [current, setCurrent] = useState({ search, enabled });
  if (current.search !== search || current.enabled !== enabled) {
    setCurrent({ search, enabled });
    setRequest({ cursor: null, attempt: 0 });
    setState({ phase: "idle" });
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the public registry, an external system
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ limit: "40" });
    if (search) query.set("search", search);
    if (request.cursor) query.set("cursor", request.cursor);
    setState((previous) => ({
      phase: "loading",
      items: request.cursor && previous.phase !== "idle" ? previous.items : [],
    }));
    fetch(`${REGISTRY}?${query}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<{
          servers?: ReadonlyArray<RawEntry>;
          metadata?: { nextCursor?: string };
        }>;
      })
      .then((body) => {
        setState((previous) => {
          const before = request.cursor && previous.phase !== "idle" ? previous.items : [];
          const seen = new Set(before.map((item) => item.url));
          const fresh: RegistryServer[] = [];
          for (const entry of body.servers ?? []) {
            const item = readEntry(entry);
            if (item && !seen.has(item.url)) {
              seen.add(item.url);
              fresh.push(item);
            }
          }
          return { phase: "ready", items: [...before, ...fresh], next: body.metadata?.nextCursor ?? null };
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        void error;
        setState((previous) => ({
          phase: "failed",
          items: previous.phase === "idle" ? [] : previous.items,
        }));
      });
    return () => controller.abort();
  }, [enabled, search, request]);

  return {
    state,
    more: () => {
      if (state.phase === "ready" && state.next) setRequest({ cursor: state.next, attempt: 0 });
    },
    retry: () => setRequest((previous) => ({ ...previous, attempt: previous.attempt + 1 })),
  };
}
