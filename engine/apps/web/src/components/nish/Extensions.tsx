/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, McpServerTransport } from "@t3tools/contracts";
import { useMessages } from "gt-react";
import { CheckIcon, CopyIcon, SearchIcon, XIcon } from "lucide-react";
import { type ReactNode, type TouchEvent, useEffect, useRef, useState } from "react";

import { formatEnvironmentQueryError } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSettingsScope } from "../settings/SettingsScopeContext";
import { ToolsSettingsPanel } from "../settings/ToolsSettingsPanel";
import { Sheet as UiSheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { CATEGORIES, CONNECTORS, type Connector } from "./connectorCatalog";
import { NishConnectedServices } from "./ConnectedServices";
import { NishSkillsHub } from "./SkillsHub";
import { McpQuickConnect, nameFor, splitCommand } from "./quickConnect";
import { ServiceLogo } from "./ServiceLogo";
import { isArabic, nishDir } from "./text";

const L = isArabic
  ? {
      hero: "اربط وابنِ",
      tabs: { explore: "استكشف", connected: "المربوطة", library: "المكتبة", skills: "المهارات" },
      search: "ابحث في كل الإضافات",
      seeAll: "عرض الكل",
      connect: "ربط",
      added: "مضاف",
      collections: {
        dev: "للمطورين",
        design: "للمصممين",
        work: "للإنتاجية",
        research: "للباحثين",
        data: "للبيانات والتحليلات",
        money: "للمدفوعات والتجارة",
      },
      plus: "إضافة",
      plusItems: {
        connect: ["اربط خدمة", "اختر من المكتبة وسجّل دخولك بالمتصفح."],
        skill: ["أضف مهارة", "أنشئ مهارة جديدة أو اختر قالبًا جاهزًا."],
        server: ["أضف خادم MCP", "الصق رابطه أو أمر تشغيله."],
        importJson: ["استورد إعداد MCP", "الصق ملف mcpServers من Claude أو Cursor أو VS Code."],
      },
      server: "خادم MCP",
      serverHint: "رابط https للخوادم المستضافة، أو أمر مثل npx -y @scope/server.",
      importTitle: "استيراد إعداد MCP",
      importHint: "الصق JSON فيه mcpServers أو servers. نضيف كل خادم باسمه.",
      importDo: "استورد",
      importBad: "تعذّرت قراءة هذا الإعداد. تحقّق من أنه JSON يحتوي mcpServers.",
      imported: (n: number) => `أُضيف ${n} خادم`,
      add: "أضف",
      details: {
        signIn: "تسجيل الدخول",
        oauth: "بالمتصفح (OAuth)",
        github: "مباشر بحساب GitHub",
        open: "دون تسجيل دخول",
        token: "رمز وصول",
        address: "العنوان",
        category: "التصنيف",
        source: "المصدر",
        sourceValue: "مختارة من NISH، وتم التحقق من عنوانها",
        type: "النوع",
        typeValue: "موصل خدمة (MCP مستضاف)",
        approval: "الأدوات الحساسة تطلب موافقتك قبل التنفيذ، مثل باقي أدوات الوكيل.",
        copy: "نسخ العنوان",
        copied: "تم النسخ",
      },
      close: "إغلاق",
    }
  : {
      hero: "Connect & build",
      tabs: { explore: "Explore", connected: "Connected", library: "Library", skills: "Skills" },
      search: "Search all extensions",
      seeAll: "See all",
      connect: "Connect",
      added: "Added",
      collections: {
        dev: "For developers",
        design: "For designers",
        work: "For productivity",
        research: "For researchers",
        data: "For data & analytics",
        money: "For payments & commerce",
      },
      plus: "Add",
      plusItems: {
        connect: ["Connect a service", "Pick from the library and sign in in your browser."],
        skill: ["Add a skill", "Create a custom skill or start from a template."],
        server: ["Add an MCP server", "Paste its address or the command that runs it."],
        importJson: ["Import MCP configuration", "Paste an mcpServers file from Claude, Cursor or VS Code."],
      },
      server: "MCP server",
      serverHint: "An https address for hosted servers, or a command like npx -y @scope/server.",
      importTitle: "Import MCP configuration",
      importHint: "Paste JSON with mcpServers or servers. Each server is added under its name.",
      importDo: "Import",
      importBad: "Couldn't read that. Make sure it's JSON with mcpServers.",
      imported: (n: number) => `Added ${n} server${n === 1 ? "" : "s"}`,
      add: "Add",
      details: {
        signIn: "Sign-in",
        oauth: "In your browser (OAuth)",
        github: "Direct via GitHub account",
        open: "None",
        token: "Access token",
        address: "Address",
        category: "Category",
        source: "Source",
        sourceValue: "Picked by NISH; address checked",
        type: "Type",
        typeValue: "Service connector (hosted MCP)",
        approval: "Sensitive tools still ask for your approval, like the agent's other tools.",
        copy: "Copy address",
        copied: "Copied",
      },
      close: "Close",
    };

type Tab = keyof typeof L.tabs;

const COLLECTIONS: ReadonlyArray<{ id: keyof typeof L.collections; ids: ReadonlyArray<string> }> = [
  { id: "dev", ids: ["github", "context7", "vercel", "supabase", "cloudflare", "linear", "sentry", "gitlab", "neon", "deepwiki", "netlify", "expo"] },
  { id: "design", ids: ["figma", "canva", "gamma", "webflow", "wix", "miro"] },
  { id: "work", ids: ["notion", "slack", "linear", "asana", "atlassian", "monday", "clickup", "todoist", "granola", "dropbox", "box"] },
  { id: "research", ids: ["exa", "deepwiki", "context7", "huggingface", "tavily", "microsoft-learn", "aws-knowledge", "cloudflare-docs"] },
  { id: "data", ids: ["posthog", "amplitude", "datadog", "grafana", "supabase", "mongodb", "airtable", "prisma", "honeycomb"] },
  { id: "money", ids: ["stripe", "paypal", "square", "plaid", "mercury", "ramp"] },
];
const byId = new Map(CONNECTORS.map((service) => [service.id, service]));

/** The header's own actions on the Extensions page: search and add. */
export function NishExtensionsActions() {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={L.search}
        onClick={() => window.dispatchEvent(new CustomEvent("nish-extensions", { detail: "search" }))}
        className="grid size-11 place-items-center rounded-full outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
      >
        <SearchIcon className="size-[21px]" />
      </button>
      <button
        type="button"
        aria-label={L.plus}
        aria-haspopup="dialog"
        onClick={() => window.dispatchEvent(new CustomEvent("nish-extensions", { detail: "plus" }))}
        className="nish-ext-plus grid size-11 place-items-center outline-none transition-[scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/** Reads a pasted Claude / Cursor / VS Code MCP file into named transports. */
function readImport(text: string): ReadonlyArray<{ name: string; transport: McpServerTransport }> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const root = parsed as Record<string, unknown>;
  const servers = (root.mcpServers ?? root.servers ?? (root.mcp as Record<string, unknown> | undefined)?.servers) as
    | Record<string, unknown>
    | undefined;
  if (!servers || typeof servers !== "object") return null;
  const out: Array<{ name: string; transport: McpServerTransport }> = [];
  const taken = new Set<string>();
  for (const [rawName, value] of Object.entries(servers)) {
    if (!value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    const name = nameFor(`x ${rawName}`, taken);
    taken.add(name);
    const url = typeof entry.url === "string" ? entry.url : typeof entry.serverUrl === "string" ? entry.serverUrl : null;
    if (url) {
      const headers = Object.entries((entry.headers as Record<string, unknown>) ?? {}).map(([key, v]) => ({
        name: key,
        value: String(v),
        sensitive: /auth|token|key|secret/i.test(key),
      }));
      out.push({ name, transport: { type: "http", url, headers } });
    } else if (typeof entry.command === "string") {
      const args = Array.isArray(entry.args) ? entry.args.map(String) : [];
      const env = Object.entries((entry.env as Record<string, unknown>) ?? {}).map(([key, v]) => ({
        name: key,
        value: String(v),
        sensitive: /auth|token|key|secret|password/i.test(key),
      }));
      out.push({ name, transport: { type: "stdio", command: entry.command, args, env } });
    }
  }
  return out.length > 0 ? out : null;
}

/** Logos drift past in three rows; pauses gently only while actively pressed or off screen. */
function ConnectorFlow(props: { readonly onOpen: (service: Connector) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [held, setHeld] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pauses the animation while the hero is off screen
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? true),
      { rootMargin: "80px 0px" },
    );
    observer.observe(node);
    const onShow = () => setVisible(true);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  // Release hold reliably on Android WebView (scroll capture or sheet open can swallow element pointerup).
  useEffect(() => {
    if (!held) return;
    const release = () => setHeld(false);
    const safety = window.setTimeout(release, 3500);
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("touchend", release, { passive: true });
    window.addEventListener("touchcancel", release, { passive: true });
    window.addEventListener("blur", release);
    return () => {
      window.clearTimeout(safety);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("touchend", release);
      window.removeEventListener("touchcancel", release);
      window.removeEventListener("blur", release);
    };
  }, [held]);
  const rows = [0, 1, 2].map((row) => CONNECTORS.filter((_, index) => index % 3 === row));
  return (
    <div
      ref={ref}
      dir="ltr"
      data-paused={!visible || held ? "" : undefined}
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      className="nish-flow flex flex-col gap-3 py-1"
    >
      {rows.map((items, row) => (
        <div key={row} className="nish-flow-row overflow-hidden">
          <div className={`nish-flow-track nish-flow-${row} flex w-max gap-3`}>
            {[...items, ...items].map((service, index) => (
              <button
                // oxlint-disable-next-line react/no-array-index-key -- the row repeats once for a seamless loop
                key={`${service.id}-${index}`}
                type="button"
                tabIndex={index < items.length ? 0 : -1}
                aria-hidden={index >= items.length || undefined}
                aria-label={service.label}
                onClick={() => {
                  setHeld(false);
                  props.onOpen(service);
                }}
                className="nish-flow-logo grid size-14 shrink-0 place-items-center rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
              >
                <ServiceLogo id={service.id} name={service.label} site={service.site} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Sheet(props: { readonly label: string; readonly onClose: () => void; readonly children: ReactNode }) {
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);

  const onHandleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    startY.current = touch.clientY;
    setDragY(0);
  };
  const onHandleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (startY.current === null) return;
    const touch = event.touches[0];
    if (!touch) return;
    setDragY(Math.max(0, touch.clientY - startY.current));
  };
  const onHandleTouchEnd = () => {
    const shouldClose = dragY > 64;
    startY.current = null;
    setDragY(0);
    if (shouldClose) props.onClose();
  };

  return (
    <UiSheet
      open
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <SheetPopup
        side="bottom"
        dir={nishDir}
        showCloseButton={false}
        {...(dragY > 0 ? { style: { transform: `translateY(${dragY}px)`, transition: "none" } } : {})}
        className="flex max-h-[82dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-border bg-background text-foreground"
      >
        <SheetTitle className="sr-only">{props.label}</SheetTitle>
        <div
          onTouchStart={onHandleTouchStart}
          onTouchMove={onHandleTouchMove}
          onTouchEnd={onHandleTouchEnd}
          onTouchCancel={onHandleTouchEnd}
          className="relative flex shrink-0 touch-none items-center justify-center px-5 pt-3 pb-2"
        >
          <div aria-hidden className="h-1 w-10 rounded-full bg-border" />
          <button
            type="button"
            aria-label={L.close}
            onClick={props.onClose}
            className="absolute end-3 top-1.5 grid size-9 place-items-center rounded-full bg-[var(--nish-surface)] text-muted-foreground outline-none transition-colors active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            <XIcon className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {props.children}
        </div>
      </SheetPopup>
    </UiSheet>
  );
}

function Fact(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <span className="shrink-0 text-[13px] text-muted-foreground">{props.label}</span>
      <span className="min-w-0 text-end text-[14px] text-foreground">{props.children}</span>
    </div>
  );
}

/**
 * NISH Extensions: discover services and MCP servers, connect them in one tap, manage what's
 * connected, and see the agents' skills. Connecting makes a server available to every engine
 * that takes MCP through the gateway; approvals still guard sensitive tools.
 */
export function NishExtensionsPage() {
  const { environment } = useSettingsScope();
  if (environment === null) return <NishSkillsHub />;
  return <Extensions key={environment.environmentId} environmentId={environment.environmentId} />;
}

function Extensions({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const m = useMessages();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canManage = useAtomValue(serverEnvironment.mcpGatewaySignInStart.permissionAtom(environmentId));
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const connectGithubCmd = useAtomCommand(serverEnvironment.mcpGatewayConnectGithub, { reportFailure: false });
  const [tab, setTab] = useState<Tab>("explore");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState<"plus" | "server" | "import" | "github-signin" | null>(null);
  const [ghManualToken, setGhManualToken] = useState("");
  const [showGhManual, setShowGhManual] = useState(false);
  const [ghNative, setGhNative] = useState<{
    login: string | null;
    step: "IDLE" | "INSTALLING" | "WAITING" | "FINISHING" | "ERROR";
    code: string;
    error: string;
  } | null>(null);
  const [addSkillSignal, setAddSkillSignal] = useState(0);
  const tabRef = useRef<Tab>(tab);
  tabRef.current = tab;
  const [detail, setDetail] = useState<Connector | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  // T3's full MCP panel, for addresses, headers and agent servers: one tap away, never the first view
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [field, setField] = useState("");
  const [copied, setCopied] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the settings header's search and + live outside this page
  useEffect(() => {
    const act = (event: Event) => {
      const what = (event as CustomEvent<string>).detail;
      if (what === "plus") {
        if (tabRef.current === "skills") {
          setAddSkillSignal((n) => n + 1);
        } else {
          setSheet("plus");
        }
      }
      if (what === "search") {
        setSearching(true);
        setTab((current) => (current === "explore" || current === "library" || current === "skills" ? current : "library"));
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener("nish-extensions", act);
    return () => window.removeEventListener("nish-extensions", act);
  }, []);

  const configs = settings?.mcpServers ?? {};
  const gatewayOn = settings?.mcpGatewayEnabled ?? false;
  const disabled = !canManage || !settings;
  const addedUrls = new Set(
    Object.values(configs).flatMap((config) => (config.transport.type === "http" ? [config.transport.url] : [])),
  );
  const isAdded = (service: Connector) => service.id in configs || addedUrls.has(service.url);

  const add = async (
    entries: ReadonlyArray<{ name: string; transport: McpServerTransport }>,
    label: string,
    signIn: string | null,
  ) => {
    setBusy(label);
    const result = await save({
      environmentId,
      input: {
        patch: {
          mcpServers: Object.fromEntries(entries.map(({ name, transport }) => [name, { enabled: true, transport }])),
          ...(gatewayOn ? {} : { mcpGatewayEnabled: true }),
        },
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: label, description: formatEnvironmentQueryError(result.cause, m) });
      return false;
    }
    if (signIn) {
      setPending(signIn);
      setTab("connected");
    }
    return true;
  };
  // Poll native GitHub browser sign-in when the one-tap GitHub connect sheet is open, then auto-link MCP.
  const ghAutoLinkedRef = useRef(false);
  useEffect(() => {
    if (sheet !== "github-signin") {
      ghAutoLinkedRef.current = false;
      return;
    }
    const native = (
      window as unknown as {
        NishNative?: {
          githubState?(): string;
          githubRefresh?(): void;
          githubSignIn?(): void;
          githubOpen?(): void;
          githubCancel?(): void;
        };
      }
    ).NishNative;
    if (!native?.githubState) return;
    native.githubRefresh?.();
    const read = () => {
      try {
        return JSON.parse(native.githubState!()) as NonNullable<typeof ghNative>;
      } catch {
        return null;
      }
    };
    const tick = () => {
      const next = read();
      setGhNative(next);
      if (next?.login && next.step === "IDLE" && !ghAutoLinkedRef.current) {
        ghAutoLinkedRef.current = true;
        void finishGithubAutoConnect();
      }
    };
    tick();
    const timer = window.setInterval(tick, 900);
    return () => window.clearInterval(timer);
  }, [sheet]);

  const finishGithubAutoConnect = async (): Promise<boolean> => {
    setBusy("GitHub");
    const result = await connectGithubCmd({ environmentId, input: {} });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: "GitHub",
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return false;
    }
    if (result.value.connected) {
      const who = result.value.login ? ` (@${result.value.login})` : "";
      toastManager.add({
        type: "success",
        title: isArabic ? `تم ربط GitHub مباشرة${who}` : `Connected GitHub${who}`,
      });
      setDetail(null);
      setSheet(null);
      setTab("connected");
      return true;
    }
    return false;
  };

  const connect = async (service: Connector) => {
    if (service.auth === "github") {
      const linked = await finishGithubAutoConnect();
      if (!linked) {
        setDetail(null);
        setShowGhManual(false);
        setGhManualToken("");
        setSheet("github-signin");
        const native = (
          window as unknown as { NishNative?: { githubSignIn?(): void } }
        ).NishNative;
        native?.githubSignIn?.();
      }
      return;
    }
    if (service.auth === "token") {
      setDetail(null);
      setTab("library");
      setQuery(service.label);
      setSearching(true);
      return;
    }
    if (
      await add(
        [{ name: service.id, transport: { type: "http", url: service.url, headers: [] } }],
        service.label,
        service.auth === "oauth" ? service.id : null,
      )
    )
      setDetail(null);
  };
  const addServer = async () => {
    const source = field.trim();
    if (!source) return;
    const isUrl = /^https?:\/\//i.test(source);
    const name = nameFor(source, new Set(Object.keys(configs)));
    const transport: McpServerTransport = isUrl
      ? { type: "http", url: source, headers: [] }
      : { type: "stdio", ...splitCommand(source), env: [] };
    if (await add([{ name, transport }], name, isUrl ? name : null)) {
      setField("");
      setSheet(null);
      if (!isUrl) setTab("connected");
    }
  };
  const importConfig = async () => {
    const entries = readImport(field);
    if (!entries) {
      toastManager.add({ type: "error", title: L.importTitle, description: L.importBad });
      return;
    }
    if (await add(entries, L.importTitle, null)) {
      toastManager.add({ type: "success", title: L.imported(entries.length) });
      setField("");
      setSheet(null);
      setTab("connected");
    }
  };

  const connectButton = (service: Connector, size: "sm" | "lg" = "sm") =>
    isAdded(service) ? (
      <span
        className={`flex shrink-0 items-center justify-center gap-1 text-[13px] text-muted-foreground ${size === "lg" ? "h-12 w-full rounded-2xl bg-[var(--nish-raised)]" : "h-8"}`}
      >
        <CheckIcon className="size-4" />
        {L.added}
      </span>
    ) : (
      <button
        type="button"
        disabled={disabled || busy !== null}
        onClick={() => void connect(service)}
        className={`nish-store-connect grid shrink-0 place-items-center font-medium outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-foreground/30 ${size === "lg" ? "h-12 w-full rounded-2xl text-[15px]" : "h-8 rounded-full px-3.5 text-[13px]"}`}
      >
        {busy === service.label ? <Spinner className="size-4" /> : L.connect}
      </button>
    );

  const tabs: ReadonlyArray<Tab> = ["explore", "connected", "library", "skills"];
  const showLibrary = tab === "library" || (tab === "explore" && query.trim().length > 0);

  return (
    <div dir={nishDir} data-nish-extensions className="flex min-h-0 flex-1 flex-col">
      {searching ? (
        <div className="px-4 pb-2">
          <label className="nish-store-search flex h-11 items-center gap-2 rounded-[14px] px-3">
            <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={L.search}
              aria-label={L.search}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            <button
              type="button"
              aria-label={L.close}
              onClick={() => {
                setQuery("");
                setSearching(false);
              }}
              className="grid size-7 place-items-center rounded-full text-muted-foreground"
            >
              <XIcon className="size-3.5" />
            </button>
          </label>
        </div>
      ) : null}

      <div role="tablist" className="flex shrink-0 gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`relative h-9 shrink-0 rounded-full px-4 text-[14px] outline-none transition-[background-color,color] duration-200 focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none ${
              tab === id ? "bg-foreground font-medium text-background" : "text-muted-foreground active:bg-[var(--nish-raised)]"
            }`}
          >
            {L.tabs[id]}
          </button>
        ))}
      </div>

      <div key={tab} data-nish-enter className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-24">
        {tab === "explore" && !showLibrary ? (
          <>
            <section className="pt-3 pb-5">
              <h2 className="nish-ext-hero px-5 text-[30px] leading-[1.15] font-semibold tracking-tight text-foreground">
                {L.hero}
              </h2>
              <div className="mt-4">
                <ConnectorFlow onOpen={setDetail} />
              </div>
            </section>
            {COLLECTIONS.map((collection) => {
              const items = collection.ids.flatMap((id) => byId.get(id) ?? []);
              return (
                <section key={collection.id} className="pb-5">
                  <header className="flex items-baseline justify-between px-5 pb-2">
                    <h3 className="text-[17px] font-semibold text-foreground">{L.collections[collection.id]}</h3>
                    <button
                      type="button"
                      onClick={() => setTab("library")}
                      className="text-[13px] text-muted-foreground outline-none"
                    >
                      {L.seeAll}
                    </button>
                  </header>
                  <ul className="flex snap-x gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {items.map((service) => (
                      <li key={service.id} className="nish-ext-card w-[9.5rem] shrink-0 snap-start rounded-[20px] p-3">
                        <button
                          type="button"
                          onClick={() => setDetail(service)}
                          className="flex w-full flex-col items-start gap-2 text-start outline-none"
                        >
                          <ServiceLogo id={service.id} name={service.label} site={service.site} />
                          <span dir="ltr" className="w-full truncate text-start text-[14px] font-medium text-foreground">
                            {service.label}
                          </span>
                          <span className="line-clamp-2 min-h-8 text-[12px] leading-4 text-muted-foreground">
                            {isArabic ? service.ar : service.en}
                          </span>
                        </button>
                        <div className="mt-2.5">{connectButton(service)}</div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        ) : null}

        {showLibrary ? (
          <McpQuickConnect
            bare
            query={query}
            environmentId={environmentId}
            configs={configs}
            gatewayOn={gatewayOn}
            disabled={disabled}
            onOpen={setDetail}
            onAdded={(name) => {
              setPending(name);
              setTab("connected");
            }}
          />
        ) : null}

        {tab === "connected" ? (
          advanced ? (
            <>
              <ToolsSettingsPanel hideStore signInFirst={pending} />
              <button
                type="button"
                onClick={() => setAdvanced(false)}
                className="mx-auto mt-4 flex h-10 items-center rounded-full px-4 text-[13px] text-muted-foreground outline-none active:bg-[var(--nish-raised)]"
              >
                {isArabic ? "العرض المبسّط" : "Simple view"}
              </button>
            </>
          ) : (
            <NishConnectedServices
              environmentId={environmentId}
              signInFirst={pending}
              onSignInFirstHandled={() => setPending(null)}
              onExplore={() => setTab("explore")}
              onAdvanced={() => setAdvanced(true)}
            />
          )
        ) : null}
        {tab === "skills" ? (
          <NishSkillsHub
            environmentId={environmentId}
            {...(searching ? { query } : {})}
            openAddSignal={addSkillSignal}
          />
        ) : null}
      </div>

      {detail ? (
        <Sheet label={detail.label} onClose={() => setDetail(null)}>
          <div className="flex flex-col items-center pt-2 text-center">
            <span className="nish-ext-detail-logo grid size-20 place-items-center rounded-[26px]">
              <ServiceLogo id={detail.id} name={detail.label} site={detail.site} />
            </span>
            <h2 dir="ltr" className="mt-3 text-[22px] font-semibold text-foreground">
              {detail.label}
            </h2>
            <p className="mt-1 text-[14px] text-muted-foreground">{isArabic ? detail.ar : detail.en}</p>
          </div>
          <div className="mt-5">{connectButton(detail, "lg")}</div>
          <div className="mt-4 divide-y divide-foreground/[0.06]">
            <Fact label={L.details.type}>{L.details.typeValue}</Fact>
            <Fact label={L.details.signIn}>{L.details[detail.auth]}</Fact>
            <Fact label={L.details.category}>
              {(() => {
                const group = CATEGORIES.find((candidate) => candidate.id === detail.category);
                return group ? (isArabic ? group.ar : group.en) : null;
              })()}
            </Fact>
            <Fact label={L.details.source}>{L.details.sourceValue}</Fact>
            <Fact label={L.details.address}>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(detail.url).then(() => setCopied(true));
                }}
                aria-label={L.details.copy}
                className="flex max-w-full items-center gap-1.5 text-start"
              >
                <span dir="ltr" className="truncate font-mono text-[12px]">
                  {detail.url}
                </span>
                {copied ? <CheckIcon className="size-3.5 shrink-0" /> : <CopyIcon className="size-3.5 shrink-0 text-muted-foreground" />}
              </button>
            </Fact>
          </div>
          <p className="mt-3 text-[12px] leading-5 text-muted-foreground">{L.details.approval}</p>
        </Sheet>
      ) : null}

      {sheet === "plus" ? (
        <Sheet label={L.plus} onClose={() => setSheet(null)}>
          <ul className="flex flex-col gap-1 pb-1">
            {(
              [
                ["connect", "M4 12h6m4 0h6M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 7l3 3m4 4l3 3", () => {
                  setSheet(null);
                  setTab("library");
                  setSearching(true);
                  requestAnimationFrame(() => searchRef.current?.focus());
                }],
                ["skill", "M12 3l2.6 5.4L20.5 9.3l-4.2 4.1 1 5.9L12 16.5l-5.3 2.8 1-5.9-4.2-4.1 5.9-.9z", () => {
                  setSheet(null);
                  setTab("skills");
                  setAddSkillSignal((n) => n + 1);
                }],
                ["server", "M5 6h14v5H5zM5 13h14v5H5zM8 8.5h.01M8 15.5h.01", () => {
                  setField("");
                  setSheet("server");
                }],
                ["importJson", "M12 4v10m0 0l-4-4m4 4l4-4M5 18h14", () => {
                  setField("");
                  setSheet("import");
                }],
              ] as const
            ).map(([id, path, run]) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={run}
                  className="flex min-h-16 w-full items-center gap-4 rounded-2xl px-2 text-start outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
                >
                  <span className="nish-ext-option grid size-11 shrink-0 place-items-center rounded-[14px]">
                    <svg viewBox="0 0 24 24" className="size-[22px]" aria-hidden fill="none">
                      <path d={path} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-foreground">{L.plusItems[id][0]}</span>
                    <span className="block text-[13px] text-muted-foreground">{L.plusItems[id][1]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}

      {sheet === "github-signin" ? (
        <Sheet label="GitHub" onClose={() => setSheet(null)}>
          <div className="flex flex-col items-center pt-1 text-center">
            <span className="nish-ext-detail-logo grid size-16 place-items-center rounded-[22px]">
              <ServiceLogo id="github" name="GitHub" site="github.com" />
            </span>
            <h2 className="mt-3 text-[20px] font-semibold text-foreground">
              {isArabic ? "ربط GitHub مباشرة" : "Connect GitHub"}
            </h2>
            <p className="mt-1 max-w-xs text-[13px] leading-5 text-muted-foreground">
              {isArabic
                ? "سجّل دخولك في المتصفح دون الحاجة لإنشاء رمز وصول يدويًا؛ فور الموافقة يُربط GitHub تلقائيًا."
                : "Sign in through your browser—no manual token needed. GitHub connects automatically once approved."}
            </p>
          </div>
          {ghNative?.step === "WAITING" && ghNative.code ? (
            <div className="mt-5 flex flex-col gap-3">
              <output
                dir="ltr"
                className="block rounded-2xl bg-[var(--nish-surface)] py-3.5 text-center font-mono text-2xl font-semibold tracking-[0.22em] text-foreground select-all"
              >
                {ghNative.code}
              </output>
              <button
                type="button"
                onClick={() => {
                  (window as unknown as { NishNative?: { githubOpen?(): void } }).NishNative?.githubOpen?.();
                }}
                className="nish-store-connect grid h-12 w-full place-items-center rounded-2xl text-[15px] font-medium transition-[scale] active:scale-[0.98]"
              >
                {isArabic ? "انسخ الرمز وافتح GitHub" : "Copy code & open GitHub"}
              </button>
            </div>
          ) : ghNative?.step === "INSTALLING" || ghNative?.step === "FINISHING" ? (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-2xl bg-[var(--nish-surface)] py-4 text-[14px] text-muted-foreground">
              <Spinner className="size-4" />
              <span>
                {ghNative.step === "INSTALLING"
                  ? isArabic ? "جارٍ تجهيز تسجيل دخول GitHub…" : "Preparing GitHub sign-in…"
                  : isArabic ? "جارٍ إكمال الربط…" : "Finishing connection…"}
              </span>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-2.5">
              {ghNative?.step === "ERROR" && ghNative.error ? (
                <p dir="ltr" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {ghNative.error}
                </p>
              ) : null}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  const native = (
                    window as unknown as { NishNative?: { githubSignIn?(): void } }
                  ).NishNative;
                  if (native?.githubSignIn) {
                    native.githubSignIn();
                  } else {
                    void finishGithubAutoConnect();
                  }
                }}
                className="nish-store-connect grid h-12 w-full place-items-center rounded-2xl text-[15px] font-medium transition-[scale] active:scale-[0.98]"
              >
                {busy === "GitHub" ? (
                  <Spinner className="size-4" />
                ) : isArabic ? (
                  "تسجيل الدخول عبر المتصفح"
                ) : (
                  "Sign in with GitHub"
                )}
              </button>
            </div>
          )}
          <div className="mt-4 border-t border-foreground/[0.06] pt-3">
            <button
              type="button"
              onClick={() => setShowGhManual((v) => !v)}
              className="w-full py-1.5 text-center text-[12px] text-muted-foreground"
            >
              {showGhManual
                ? isArabic ? "إخفاء الإدخال اليدوي" : "Hide manual token"
                : isArabic ? "أو الصق رمز وصول مخصّصًا (اختياري)" : "Or paste a custom token (optional)"}
            </button>
            {showGhManual ? (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const tok = ghManualToken.trim();
                  if (!tok) return;
                  void add(
                    [
                      {
                        name: "github",
                        transport: {
                          type: "http",
                          url: "https://api.githubcopilot.com/mcp/",
                          headers: [{ name: "Authorization", value: `Bearer ${tok}`, sensitive: true }],
                        },
                      },
                    ],
                    "GitHub",
                    null,
                  ).then((ok) => {
                    if (ok) {
                      setGhManualToken("");
                      setSheet(null);
                      setTab("connected");
                    }
                  });
                }}
              >
                <input
                  type="password"
                  dir="ltr"
                  value={ghManualToken}
                  onChange={(event) => setGhManualToken(event.target.value)}
                  placeholder="ghp_… / github_pat_…"
                  className="nish-store-search h-10 min-w-0 flex-1 rounded-xl px-3 font-mono text-[13px] outline-none"
                />
                <button
                  type="submit"
                  disabled={!ghManualToken.trim() || busy !== null}
                  className="nish-store-connect h-10 shrink-0 rounded-xl px-4 text-[13px] font-medium disabled:opacity-40"
                >
                  {L.connect}
                </button>
              </form>
            ) : null}
          </div>
        </Sheet>
      ) : null}

      {sheet === "server" || sheet === "import" ? (
        <Sheet label={sheet === "server" ? L.server : L.importTitle} onClose={() => setSheet(null)}>
          <h2 className="text-[19px] font-semibold text-foreground">{sheet === "server" ? L.plusItems.server[0] : L.importTitle}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{sheet === "server" ? L.serverHint : L.importHint}</p>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void (sheet === "server" ? addServer() : importConfig());
            }}
          >
            {sheet === "server" ? (
              <input
                dir="ltr"
                autoFocus
                value={field}
                onChange={(event) => setField(event.target.value)}
                placeholder="https://… / npx -y …"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="nish-store-search h-12 rounded-2xl px-4 font-mono text-[14px] outline-none"
              />
            ) : (
              <textarea
                dir="ltr"
                autoFocus
                value={field}
                onChange={(event) => setField(event.target.value)}
                placeholder={'{ "mcpServers": { … } }'}
                spellCheck={false}
                rows={8}
                className="nish-store-search min-h-40 rounded-2xl p-4 font-mono text-[12px] leading-5 outline-none"
              />
            )}
            <button
              type="submit"
              disabled={disabled || busy !== null || field.trim().length === 0}
              className="nish-store-connect grid h-12 place-items-center rounded-2xl text-[15px] font-medium transition-[scale,opacity] duration-150 active:scale-[0.98] disabled:opacity-40"
            >
              {busy !== null ? <Spinner className="size-4" /> : sheet === "server" ? L.add : L.importDo}
            </button>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}
