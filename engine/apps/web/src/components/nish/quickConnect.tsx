/* oxlint-disable t3code/no-untranslated-copy */
import type { EnvironmentId, McpServerConfig, McpServerTransport } from "@t3tools/contracts";
import { CheckIcon, GlobeIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { formatEnvironmentQueryError } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMessages } from "gt-react";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { CATEGORIES, CONNECTORS, type Connector, type ConnectorCategory } from "./connectorCatalog";
import { type RegistryServer, useMcpRegistry } from "./mcpRegistry";
import { ServiceLogo } from "./ServiceLogo";
import { isArabic, nishDir, nishText } from "./text";

const L = isArabic
  ? {
      title: "متجر الموصلات",
      lead: "اربط خدماتك بالوكلاء: اضغط «ربط» ثم وافق في المتصفح.",
      gateway: "أول ربط يشغّل بوابة MCP (تجريبية).",
      search: "ابحث في الموصلات",
      all: "الكل",
      connect: "ربط",
      added: "مضاف",
      open: "دون تسجيل دخول",
      token: "برمز وصول",
      none: "لا يوجد موصل بهذا الاسم.",
      clear: "مسح البحث",
      count: (n: number) => `${n} موصل`,
      ownTitle: "أضف خادمك",
      ownHint: "الصق رابط خادم MCP، أو أمر تشغيله مثل npx -y …",
      ownPlaceholder: "https://… أو npx -y …",
      add: "أضف",
      registry: "السجل العالمي",
      registryLead: "آلاف الخوادم من سجل MCP الرسمي. نعرض المستضافة منها فقط، لأنها وحدها تعمل من الهاتف.",
      registryFrom: "من سجل MCP الرسمي",
      registryFailed: "تعذّر الوصول إلى السجل. تحقّق من اتصالك بالإنترنت.",
      retry: "أعد المحاولة",
      more: "عرض المزيد",
      loading: "جارٍ التحميل…",
      needsKey: "يحتاج مفتاحًا",
    }
  : {
      title: "Connector store",
      lead: "Connect your services to your agents. Tap Connect, approve in the browser, done.",
      gateway: "Your first connection turns on the MCP gateway (beta).",
      search: "Search connectors",
      all: "All",
      connect: "Connect",
      added: "Added",
      open: "No sign-in",
      token: "Access token",
      none: "No connector by that name.",
      clear: "Clear search",
      count: (n: number) => `${n} connectors`,
      ownTitle: "Add your own",
      ownHint: "Paste an MCP server's address, or the command that runs it, like npx -y …",
      ownPlaceholder: "https://… or npx -y …",
      add: "Add",
      registry: "Global registry",
      registryLead: "Thousands of servers from the official MCP Registry. Only hosted ones are shown, since those run from a phone.",
      registryFrom: "From the official MCP Registry",
      registryFailed: "Couldn't reach the registry. Check your connection.",
      retry: "Try again",
      more: "Show more",
      loading: "Loading…",
      needsKey: "Needs a key",
    };

const fold = (value: string) => value.toLocaleLowerCase().normalize("NFKD");

/** A name for a pasted server: its host for an address, its package or program for a command. */
export function nameFor(source: string, taken: ReadonlySet<string>) {
  let base = "server";
  try {
    const parts = new URL(source).hostname.split(".").filter((part) => !["mcp", "www", "api"].includes(part));
    base = parts.length > 1 ? parts[parts.length - 2]! : (parts[0] ?? base);
  } catch {
    const words = source.split(/\s+/).filter((word) => !word.startsWith("-"));
    base = (words.find((word, index) => index > 0) ?? words[0] ?? base).split("/").pop() ?? base;
  }
  base = base.toLowerCase().replace(/@[^@]*$/, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "server";
  if (!/^[a-z]/.test(base)) base = `mcp-${base}`;
  base = base.slice(0, 40);
  let name = base;
  for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}`;
  return name;
}

/** A command line into its program and arguments, keeping quoted words together. */
export function splitCommand(line: string) {
  const words = [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
  return { command: words[0] ?? "", args: words.slice(1) };
}

/**
 * The connector store: every hosted MCP server NISH knows, searchable and grouped. One tap adds it,
 * turns the gateway on if it's off, and the server's own row then starts its sign-in.
 */
export function McpQuickConnect({
  environmentId,
  configs,
  gatewayOn,
  disabled,
  onAdded,
  query: outerQuery,
  bare = false,
  onOpen,
}: {
  /** A search owned by the page around the store (it then shows no search field of its own). */
  readonly query?: string;
  /** Inside the Extensions page: no title, no paste box (the page has its own). */
  readonly bare?: boolean;
  /** Opens a connector's page instead of nothing when its row is tapped. */
  readonly onOpen?: (service: Connector) => void;
  readonly environmentId: EnvironmentId;
  readonly configs: Readonly<Record<string, McpServerConfig>>;
  readonly gatewayOn: boolean;
  readonly disabled: boolean;
  readonly onAdded: (name: string) => void;
}) {
  const m = useMessages();
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const connectGithubCmd = useAtomCommand(serverEnvironment.mcpGatewayConnectGithub, { reportFailure: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ConnectorCategory | "registry" | null>(null);
  const search = fold(useDeferredValue(outerQuery ?? query).trim());
  const addedUrls = new Set(
    Object.values(configs).flatMap((config) =>
      config.transport.type === "http" ? [config.transport.url] : [],
    ),
  );
  const isAdded = (service: Connector) => service.id in configs || addedUrls.has(service.url);

  const matches = CONNECTORS.filter(
    (service) =>
      category !== "registry" &&
      (category === null || service.category === category) &&
      (search === "" ||
        fold(`${service.label} ${service.en} ${service.ar} ${service.site}`).includes(search)),
  );
  const groups = CATEGORIES.map((group) => ({
    ...group,
    items: matches.filter((service) => service.category === group.id),
  })).filter((group) => group.items.length > 0);

  const taken = new Set(Object.keys(configs));
  const save1 = async (
    id: string,
    label: string,
    transport: McpServerTransport,
    signIn: boolean,
  ): Promise<boolean> => {
    setBusy(id);
    const result = await save({
      environmentId,
      input: {
        patch: {
          mcpServers: { [id]: { enabled: true, transport } },
          ...(gatewayOn ? {} : { mcpGatewayEnabled: true }),
        },
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: label,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return false;
    }
    setAsking(null);
    setToken("");
    if (signIn) onAdded(id);
    return true;
  };
  const http = (url: string, withToken: boolean): McpServerTransport => ({
    type: "http",
    url,
    headers: withToken
      ? [{ name: "Authorization", value: `Bearer ${token.trim()}`, sensitive: true }]
      : [],
  });
  const connect = async (service: Connector) => {
    if (service.auth === "github" && token.trim().length === 0) {
      setBusy(service.id);
      const res = await connectGithubCmd({ environmentId, input: {} });
      setBusy(null);
      if (res._tag === "Success" && res.value.connected) {
        const who = res.value.login ? ` (@${res.value.login})` : "";
        toastManager.add({
          type: "success",
          title: isArabic ? `تم إعداد GitHub${who}، ولم نتحقق من الأدوات بعد` : `GitHub${who} configured; tools not verified`,
        });
        onAdded(service.id);
        return true;
      }
      // Fall back to token prompt or native GitHub sign-in if gh is not authenticated yet.
      if (res._tag === "Success" && !res.value.connected) {
        const native = (window as unknown as { NishNative?: { githubSignIn?(): void } }).NishNative;
        if (native?.githubSignIn && onOpen) {
          onOpen(service);
          return false;
        }
        setAsking(service.id);
        return false;
      }
      if (res._tag === "Failure") {
        toastManager.add({
          type: "error",
          title: service.label,
          description: formatEnvironmentQueryError(res.cause, m),
        });
      }
      return false;
    }
    return save1(
      service.id,
      service.label,
      http(service.url, service.auth === "token" || (service.auth === "github" && token.trim().length > 0)),
      service.auth === "oauth",
    );
  };
  const connectRegistry = (server: RegistryServer) =>
    save1(nameFor(server.url, taken), server.title, http(server.url, server.needsHeaders), !server.needsHeaders);

  const [own, setOwn] = useState("");
  const addOwn = async () => {
    const source = own.trim();
    if (!source) return;
    const isUrl = /^https?:\/\//i.test(source);
    const name = nameFor(source, taken);
    const transport: McpServerTransport = isUrl
      ? http(source, false)
      : { type: "stdio", ...splitCommand(source), env: [] };
    if (await save1(name, name, transport, isUrl)) setOwn("");
  };

  const registryOn = category === "registry" || search.length >= 2;
  const registry = useMcpRegistry(search, registryOn);
  const curatedUrls = new Set(CONNECTORS.map((service) => service.url));
  const registryItems =
    registry.state.phase === "idle"
      ? []
      : registry.state.items.filter((item) => !curatedUrls.has(item.url));

  return (
    <section dir={nishDir} data-nish-store className="flex flex-col gap-3 pb-2">
      {bare ? null : (
        <>
      <header className="px-4 pt-2">
        <h2 className="text-[17px] font-semibold text-foreground">{L.title}</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
          {L.lead}
          {gatewayOn ? null : ` ${L.gateway}`}
        </p>
      </header>

      <div className="px-4">
        <label className="nish-store-search flex h-11 items-center gap-2 rounded-[14px] px-3">
          <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={L.search}
            aria-label={L.search}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label={L.clear}
              onClick={() => setQuery("")}
              className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <XIcon className="size-3.5" />
            </button>
          ) : null}
        </label>
      </div>

      <div className="nish-store-own mx-4 rounded-[18px] p-3">
        <p className="flex items-center gap-2 text-[14px] font-medium text-foreground">
          <PlusIcon aria-hidden className="size-4" />
          {L.ownTitle}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{L.ownHint}</p>
        <form
          className="mt-2.5 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled) void addOwn();
          }}
        >
          <input
            dir="ltr"
            value={own}
            onChange={(event) => setOwn(event.target.value)}
            placeholder={L.ownPlaceholder}
            aria-label={L.ownTitle}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            className="nish-store-search h-10 min-w-0 flex-1 rounded-xl px-3 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={disabled || busy !== null || own.trim().length === 0}
            className="nish-store-connect grid h-10 min-w-16 shrink-0 place-items-center rounded-xl px-4 text-[13px] font-medium transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-40"
          >
            {busy !== null && own.trim() && busy === nameFor(own.trim(), taken) ? <Spinner className="size-4" /> : L.add}
          </button>
        </form>
      </div>
        </>
      )}

      <div
        role="tablist"
        aria-label={L.title}
        className="flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {[
          { id: null, en: L.all, ar: L.all },
          ...CATEGORIES,
          { id: "registry" as const, en: L.registry, ar: L.registry },
        ].map((group) => {
          const selected = category === group.id;
          return (
            <button
              key={group.id ?? "all"}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setCategory(group.id)}
              className={`h-8 shrink-0 rounded-full px-3.5 text-[13px] outline-none transition-[background-color,color] duration-200 focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none ${
                selected
                  ? "bg-foreground text-background"
                  : "bg-[var(--nish-raised)] text-muted-foreground"
              }`}
            >
              {isArabic ? group.ar : group.en}
            </button>
          );
        })}
      </div>

      {groups.length === 0 && !registryOn ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">{L.none}</p>
      ) : (
        groups.map((group) => (
          <div key={group.id} className="flex flex-col">
            {category === null ? (
              <h3 className="flex items-baseline justify-between px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                <span>{isArabic ? group.ar : group.en}</span>
                <span className="tabular-nums">{L.count(group.items.length)}</span>
              </h3>
            ) : null}
            <ul className="flex flex-col">
              {group.items.map((service) => {
                const added = isAdded(service);
                return (
                  <li key={service.id} className="px-4">
                    <div className="flex min-h-[64px] items-center gap-3 py-2">
                      <button
                        type="button"
                        tabIndex={onOpen ? 0 : -1}
                        aria-label={service.label}
                        onClick={() => onOpen?.(service)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-start outline-none"
                      >
                      <ServiceLogo id={service.id} name={service.label} site={service.site} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span dir="ltr" className="truncate text-[15px] font-medium text-foreground">
                            {service.label}
                          </span>
                          {service.auth === "open" ? (
                            <span className="shrink-0 rounded-full bg-[var(--nish-raised)] px-1.5 py-px text-[10px] text-muted-foreground">
                              {L.open}
                            </span>
                          ) : service.auth === "token" ? (
                            <span className="shrink-0 rounded-full bg-[var(--nish-raised)] px-1.5 py-px text-[10px] text-muted-foreground">
                              {L.token}
                            </span>
                          ) : null}
                        </span>
                        <span dir="auto" className="block truncate text-start text-[13px] text-muted-foreground">
                          {isArabic ? service.ar : service.en}
                        </span>
                      </span>
                      </button>
                      {added ? (
                        <span className="flex h-9 shrink-0 items-center gap-1 px-2 text-[13px] text-muted-foreground">
                          <CheckIcon className="size-4" />
                          {L.added}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={disabled || busy !== null}
                          onClick={() =>
                            service.auth === "token"
                              ? setAsking(asking === service.id ? null : service.id)
                              : void connect(service)
                          }
                          className="nish-store-connect grid h-9 min-w-[4.5rem] shrink-0 place-items-center rounded-full px-4 text-[13px] font-medium outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none"
                        >
                          {busy === service.id ? <Spinner className="size-4" /> : L.connect}
                        </button>
                      )}
                    </div>
                    {asking === service.id && !added ? (
                      <form
                        className="flex gap-2 pb-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (token.trim().length > 0 && !disabled) void connect(service);
                        }}
                      >
                        <input
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          dir="ltr"
                          aria-label={nishText.quickToken}
                          placeholder={nishText.quickToken}
                          value={token}
                          onChange={(event) => setToken(event.target.value)}
                          className="nish-store-search h-10 min-w-0 flex-1 rounded-xl px-3 text-sm outline-none"
                        />
                        <button
                          type="submit"
                          disabled={token.trim().length === 0 || busy !== null}
                          className="nish-store-connect h-10 shrink-0 rounded-xl px-4 text-[13px] font-medium disabled:opacity-50"
                        >
                          {L.connect}
                        </button>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
      {registryOn ? (
        <div className="flex flex-col">
          <h3 className="flex items-center gap-1.5 px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">
            <GlobeIcon aria-hidden className="size-3.5" />
            {L.registryFrom}
          </h3>
          {category === "registry" && !search ? (
            <p className="px-4 pb-1 text-xs text-muted-foreground">{L.registryLead}</p>
          ) : null}
          <ul className="flex flex-col">
            {registryItems.map((server) => {
              const added = addedUrls.has(server.url);
              const id = server.url;
              return (
                <li key={server.url} className="px-4">
                  <div className="flex min-h-[64px] items-center gap-3 py-2">
                    <ServiceLogo name={server.title} {...(server.site ? { site: server.site } : {})} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span dir="auto" className="truncate text-[15px] font-medium text-foreground">
                          {server.title}
                        </span>
                        {server.needsHeaders ? (
                          <span className="shrink-0 rounded-full bg-[var(--nish-raised)] px-1.5 py-px text-[10px] text-muted-foreground">
                            {L.needsKey}
                          </span>
                        ) : null}
                      </span>
                      <span dir="auto" className="line-clamp-2 text-start text-[13px] leading-[18px] text-muted-foreground">
                        {server.description || server.name}
                      </span>
                    </span>
                    {added ? (
                      <span className="flex h-9 shrink-0 items-center gap-1 px-2 text-[13px] text-muted-foreground">
                        <CheckIcon className="size-4" />
                        {L.added}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled || busy !== null}
                        onClick={() =>
                          server.needsHeaders
                            ? setAsking(asking === id ? null : id)
                            : void connectRegistry(server)
                        }
                        className="nish-store-connect grid h-9 min-w-[4.5rem] shrink-0 place-items-center rounded-full px-4 text-[13px] font-medium outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-foreground/30"
                      >
                        {L.connect}
                      </button>
                    )}
                  </div>
                  {asking === id && !added ? (
                    <form
                      className="flex gap-2 pb-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (token.trim().length > 0 && !disabled) void connectRegistry(server);
                      }}
                    >
                      <input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        dir="ltr"
                        aria-label={nishText.quickToken}
                        placeholder={nishText.quickToken}
                        value={token}
                        onChange={(event) => setToken(event.target.value)}
                        className="nish-store-search h-10 min-w-0 flex-1 rounded-xl px-3 text-sm outline-none"
                      />
                      <button
                        type="submit"
                        disabled={token.trim().length === 0 || busy !== null}
                        className="nish-store-connect h-10 shrink-0 rounded-xl px-4 text-[13px] font-medium disabled:opacity-50"
                      >
                        {L.connect}
                      </button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {registry.state.phase === "loading" ? (
            <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              {L.loading}
            </p>
          ) : registry.state.phase === "failed" ? (
            <div className="flex flex-col items-center gap-2 py-6">
              <p className="text-sm text-muted-foreground">{L.registryFailed}</p>
              <button
                type="button"
                onClick={registry.retry}
                className="h-9 rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium"
              >
                {L.retry}
              </button>
            </div>
          ) : registry.state.phase === "ready" && registryItems.length === 0 ? (
            <p className="px-6 py-6 text-center text-sm text-muted-foreground">{L.none}</p>
          ) : registry.state.phase === "ready" && registry.state.next ? (
            <div className="flex justify-center py-3">
              <button
                type="button"
                onClick={registry.more}
                className="h-9 rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium"
              >
                {L.more}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
