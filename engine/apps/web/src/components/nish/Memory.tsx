import { useAtomValue } from "@effect/atom-react";
import { useEffect, useEffectEvent, useState } from "react";
import {
  type EnvironmentId,
  type VaultPolicy,
  type VaultResult,
  type VaultRequest,
  type MemoryRecord,
  type MemoryChange,
  type CanvasSummary,
} from "@t3tools/contracts";
import { History, PenLine, Pin, Plus, Search, Settings2, Trash2, Undo2 } from "lucide-react";
import { useAtomCommand } from "../../state/use-atom-command";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useNavigate } from "@tanstack/react-router";
import { useNishProjects, useNishThreads, useOpenThread } from "./data";
import { Sheet } from "./canvas/Pages";
import { Tool } from "./canvas/Board";
import { tr, uid, useCanvas } from "./canvas/client";
import { vaultCommand as command } from "./memoryRecords";
import { Pick } from "./Pick";
const permissions = tr("صلاحيات الذاكرة والمعرفة", "Memory and knowledge access"),
  add = tr("ذاكرة جديدة", "New memory"),
  edit = tr("تحرير", "Edit"),
  save = tr("حفظ", "Save"),
  log = tr("السجل", "History");
const field = "min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
const action = "min-h-11 rounded-xl bg-foreground px-4 text-sm text-background disabled:opacity-40";
const review = {
  save: tr("حفظ", "Save"),
  merge: tr("دمج", "Merge"),
  conflict: tr("تعارض", "Conflict"),
  remove: tr("حذف", "Remove"),
};
export function Memory({
  environmentId,
  docs,
}: {
  environmentId: EnvironmentId;
  docs: readonly CanvasSummary[];
}) {
  const navigate = useNavigate();
  const openThread = useOpenThread();
  const run = useAtomCommand(command, { reportFailure: false });
  const canvas = useCanvas(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? EMPTY_SERVER_PROVIDERS;
  const engines = providerInstanceEntriesFor(providers, settings, null);
  const threads = useNishThreads().filter((t) => t.environmentId === environmentId);
  const projects = useNishProjects();
  const [boards, list] = useState<readonly CanvasSummary[]>([]);
  const [agents, show] = useState<readonly { name: string; agentId: string }[]>([]);
  const [data, set] = useState<VaultResult>({ items: [], policies: [] });
  const [panel, open] = useState<"edit" | "permissions" | "history">();
  const [query, search] = useState("");
  const [offset, skip] = useState(0);
  const [past, history] = useState<readonly MemoryRecord[]>([]);
  const [draft, select] = useState<MemoryRecord>();
  const [text, write] = useState("");
  const [link, attach] = useState("");
  const [scope, choose] = useState("user");
  const [provider, pick] = useState("");
  const [busy, wait] = useState(false);
  const [problem, fail] = useState(false);
  const current = provider || engines[0]?.instanceId || "";
  const rule = data.policies.find((p) => p.provider === current && p.scope === scope);
  const names = new Map<string, string>([["user", tr("عامة للمستخدم", "Global user memory")]]);
  for (const p of projects)
    for (const m of p.memberProjects)
      if (m.environmentId === environmentId)
        names.set("project:" + m.id, tr("مشروع", "Project") + " · " + p.displayName);
  for (const t of threads) names.set("thread:" + t.id, tr("محادثة", "Chat") + " · " + t.title);
  for (const b of boards) names.set("canvas:" + b.projectId, "Canvas · " + b.title);
  for (const a of agents) names.set("agent:" + a.agentId, tr("وكيل", "Agent") + " · " + a.name);
  for (const d of docs)
    if (d.pageKind === "note" || d.pageKind === "blueprint")
      names.set("doc:" + d.projectId, tr("مستند", "Document") + " · " + d.title);
  async function call(input: VaultRequest) {
    const r = await run({ environmentId, input });
    if (r._tag !== "Success") {
      fail(true);
      return;
    }
    return r.value;
  }
  const refresh = useEffectEvent(async (q: string, start: number, active: () => boolean) => {
    const result = await call({ type: "query", query: q, offset: start });
    if (result && active()) set(result);
  });
  const load = useEffectEvent(canvas);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- debounce indexed requests as the query changes
  useEffect(() => {
    let active = true;
    const id = window.setTimeout(() => void refresh(query, offset, () => active), 160);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, [query, offset]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only fetch workspace labels when editing scope
  useEffect(() => {
    if (!panel || panel === "edit" || panel === "permissions")
      void load({ type: "list" }).then((r) => {
        if (r?.type === "list") list(r.projects);
      });
  }, [panel]);
  async function change(input: VaultRequest) {
    wait(true);
    fail(false);
    if (await call(input)) {
      const r = await call({ type: "query", query, offset });
      if (r) set(r);
      open(undefined);
    }
    wait(false);
  }
  function update(op: MemoryChange["op"], m?: MemoryRecord) {
    void change({
      type: "memory",
      id: m?.id ?? uid(),
      scope: m?.scope ?? scope,
      text: op === "save" ? text : "",
      ...(op === "save" && link ? { link } : {}),
      op,
      version: m?.version ?? 0,
      idempotencyKey: uid(),
    });
  }
  function editing(m?: MemoryRecord) {
    select(m);
    write(m?.text ?? "");
    attach(m?.link ?? "");
    choose(m?.scope ?? "user");
    open("edit");
    fail(false);
  }
  function close() {
    if (!busy) {
      open(undefined);
      fail(false);
    }
  }
  function details(m: MemoryRecord) {
    const source = threads.find((t) => t.id === m.source);
    const target = m.link?.split(":")[1];
    const toDoc = m.link?.startsWith("doc:") && docs.some((d) => d.projectId === target);
    const toBoard = m.link?.startsWith("canvas:") && boards.some((b) => b.projectId === target);
    return (
      <div className="mt-2 text-xs leading-6 text-muted-foreground">
        <div>
          {names.get(m.scope) ?? m.scope} · {m.author === "user" ? tr("أنت", "You") : m.author}
        </div>
        <div>
          {new Date(m.updated).toLocaleString()} · v{m.version}
        </div>
        {m.source !== "manual" && (
          <button
            type="button"
            className="block max-w-full truncate enabled:underline"
            disabled={!source}
            onClick={() => {
              if (source) openThread(source);
            }}
          >
            {source?.title ?? m.source}
          </button>
        )}
        {m.link && (
          <button
            type="button"
            className="block max-w-full truncate enabled:underline"
            disabled={!toBoard && !toDoc}
            onClick={() => {
              if (!target) return;
              if (toDoc) void navigate({ to: "/nish/vault", search: { page: target } });
              else if (toBoard) void navigate({ to: "/nish/canvas", search: { board: target } });
            }}
          >
            {names.get(m.link) ?? m.link}
          </button>
        )}
      </div>
    );
  }
  const error = problem && (
    <p role="alert" className="my-2 text-sm text-destructive">
      {tr(
        "تعذّر الحفظ أو القراءة. تحقّق من المحتوى والإصدار.",
        "Request refused. Check content and revision.",
      )}
    </p>
  );
  const scopePicker = (
    <>
      <Pick
        className={field}
        value={scope}
        disabled={panel === "edit" && !!draft}
        aria-label={tr("النطاق", "Scope")}
        onChange={(e) => choose(e.target.value)}
      >
        {Array.from(names)
          .filter(([k]) => panel === "permissions" || !k.startsWith("doc:"))
          .map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
      </Pick>
      {scope.startsWith("canvas:") && (
        <button
          type="button"
          className="text-sm underline"
          onClick={async () => {
            const r = await canvas({ type: "open", projectId: scope.slice(7), deviceId: "vault" });
            if (r?.type === "open") show(r.workspace.agents);
          }}
        >
          {tr("إظهار وكلاء المشروع في القائمة", "Include project agents in scope list")}
        </button>
      )}
    </>
  );
  return (
    <>
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 text-lg font-semibold">
          {tr("ماذا يتذكّر NISH؟", "What NISH remembers")}
        </h2>
        <Tool
          name={permissions}
          click={() => {
            choose("user");
            open("permissions");
          }}
        >
          <Settings2 />
        </Tool>
        <Tool name={add} active click={() => editing()}>
          <Plus />
        </Tool>
      </div>
      <label className="my-4 flex h-11 shrink-0 items-center gap-2 rounded-xl bg-muted px-3">
        <Search size={16} />
        <input
          type="search"
          placeholder={tr("بحث في الذاكرة", "Search memory")}
          value={query}
          onChange={(e) => {
            skip(0);
            search(e.target.value);
          }}
          className="min-w-0 flex-1 text-sm outline-none"
        />
      </label>
      {!panel && error}
      {!data.items.length && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {tr("لا توجد ذكريات هنا", "No memories here")}
        </p>
      )}
      {data.items.map((m) => (
        <article key={m.id} className="border-b border-border py-4">
          {m.pinned && <Pin size={14} />}
          <p
            dir="auto"
            className={
              m.deleted ? "text-muted-foreground line-through" : "whitespace-pre-wrap wrap-anywhere"
            }
          >
            {m.text}
          </p>
          {details(m)}
          {m.proposal && (
            <section className="my-2 rounded-xl bg-muted p-3 text-sm">
              <strong>{review[m.proposal.op]}</strong>
              <p dir="auto">{m.proposal.text}</p>
              <small>{m.proposal.link}</small>
              <div className="flex gap-4">
                <button
                  type="button"
                  className="min-h-11 font-semibold"
                  onClick={() => update("accept", m)}
                >
                  {tr("قبول", "Accept")}
                </button>
                <button type="button" onClick={() => update("reject", m)}>
                  {tr("رفض", "Reject")}
                </button>
              </div>
            </section>
          )}
          <div className="mt-1 flex flex-wrap text-muted-foreground">
            {!m.deleted && (
              <>
                <Tool name={edit} click={() => editing(m)}>
                  <PenLine />
                </Tool>
                <Tool
                  name={m.pinned ? tr("إلغاء التثبيت", "Unpin") : tr("تثبيت", "Pin")}
                  click={() => update("pin", m)}
                >
                  <Pin />
                </Tool>
                <Tool name={tr("حذف", "Delete")} click={() => update("remove", m)}>
                  <Trash2 />
                </Tool>
              </>
            )}
            <Tool
              name={log}
              click={() =>
                void call({ type: "query", query: "", history: m.id }).then((r) => {
                  if (r) {
                    history(r.items);
                    open("history");
                  }
                })
              }
            >
              <History />
            </Tool>
            {m.version > 1 && (
              <Tool name={tr("تراجع", "Undo")} click={() => update("undo", m)}>
                <Undo2 />
              </Tool>
            )}
          </div>
        </article>
      ))}
      <div className="flex justify-between py-4">
        {offset > 0 && (
          <button type="button" onClick={() => skip(offset - 40)}>
            {tr("السابق", "Previous")}
          </button>
        )}
        {data.items.length === 40 && (
          <button type="button" onClick={() => skip(offset + 40)}>
            {tr("التالي", "Next")}
          </button>
        )}
      </div>
      {panel && (
        <Sheet
          title={
            panel === "history" ? log : panel === "permissions" ? permissions : draft ? edit : add
          }
          close={close}
        >
          {error}
          {panel === "history" ? (
            past.map((m) => (
              <div className="border-t border-border py-4 text-sm" key={m.version}>
                <p dir="auto">{m.text}</p>
                {m.proposal && (
                  <p>
                    {review[m.proposal.op]} · {m.proposal.text}
                  </p>
                )}
                {details(m)}
              </div>
            ))
          ) : (
            <div className="flex flex-col gap-3">
              {panel === "permissions" && (
                <Pick
                  aria-label={tr("المحرك", "Provider")}
                  className={field}
                  value={current}
                  onChange={(e) => pick(e.target.value)}
                >
                  {engines.map((e) => (
                    <option key={e.instanceId} value={e.instanceId}>
                      {e.displayName}
                    </option>
                  ))}
                </Pick>
              )}
              {scopePicker}
              {panel === "edit" ? (
                <>
                  <textarea
                    className="min-h-32 rounded-xl bg-muted p-3"
                    dir="auto"
                    maxLength={3200}
                    aria-label={tr("المعلومة", "Fact")}
                    value={text}
                    onChange={(e) => write(e.target.value)}
                  />
                  <Pick
                    aria-label={tr("مرجع", "Link")}
                    value={link}
                    className={field}
                    onChange={(e) => attach(e.target.value)}
                  >
                    <option value="">
                      {tr("ربط بمشروع أو مستند", "Link a project or document")}
                    </option>
                    {Array.from(names)
                      .filter(([key]) => /^(doc|project|canvas):/.test(key))
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                  </Pick>
                  <button
                    className={action}
                    type="button"
                    disabled={busy || !text.trim()}
                    onClick={() => update("save", draft)}
                  >
                    {save}
                  </button>
                </>
              ) : (
                <form
                  key={current + scope}
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void change({
                      type: "policy",
                      provider: current,
                      scope,
                      version: rule?.version ?? 0,
                      idempotencyKey: uid(),
                      read: f.has("read"),
                      recall: f.has("recall"),
                      images: f.has("images"),
                      write: f.get("write") as VaultPolicy["write"],
                    });
                  }}
                >
                  <label className="flex min-h-11 items-center gap-3">
                    <input type="checkbox" name="read" defaultChecked={!!rule?.read} />
                    {tr("السماح بالقراءة", "Allow reading")}
                  </label>
                  {scope.startsWith("thread:") && (
                    <label className="flex min-h-11 items-center gap-3">
                      <input type="checkbox" name="recall" defaultChecked={rule?.recall === true} />
                      {tr(
                        "أرفق الذكريات ذات الصلة تلقائيًا (يتطلب إذن القراءة)",
                        "Attach relevant memories automatically (requires read access)",
                      )}
                    </label>
                  )}
                  {scope.startsWith("doc:") && (
                    <label className="flex min-h-11 items-center gap-3">
                      <input type="checkbox" name="images" defaultChecked={!!rule?.images} />
                      {tr("السماح بقراءة الصور عند الطلب", "Allow images on request")}
                    </label>
                  )}
                  <Pick
                    name="write"
                    aria-label={tr("الكتابة", "Writing")}
                    defaultValue={rule?.write ?? "manual"}
                    className={field}
                  >
                    <option value="manual">{tr("يدوي فقط", "Manual only")}</option>
                    {!scope.startsWith("doc:") && (
                      <option value="suggest">
                        {tr("اقتراح مع المراجعة", "Suggest for review")}
                      </option>
                    )}
                    <option value="auto">
                      {tr("السماح بالتحديث التلقائي", "Allow automatic updates")}
                    </option>
                  </Pick>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {tr(
                      "الإذن العام يسري على محادثات هذا المحرك. القيود الخاصة بالمشروع أو المحادثة لها الأولوية. تتطلب كتابة المحرك وصولًا كاملًا.",
                      "Global grants apply across this provider’s chats. Project and chat restrictions take priority. Model writes also require full access.",
                    )}
                  </p>
                  <button className={action} disabled={!current || busy} type="submit">
                    {save}
                  </button>
                </form>
              )}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
