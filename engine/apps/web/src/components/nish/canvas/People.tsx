/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles in canvas.css. */
import { VaultNotes, VaultNoteCard } from "../VaultNotes";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  canonicalJsonDigest,
  type CanvasRequest,
  type CanvasRestore,
  type CanvasSummary,
  type EnvironmentId,
  type AgentRecord,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { ArrowUpRight, BookMarked, MessagesSquare, X } from "lucide-react";
import { useScratchProject } from "../../../hooks/useScratchProject";
import { useEnvironmentSettings } from "../../../hooks/useSettings";
import { newThreadId } from "../../../lib/utils";
import { getAppModelOptionsForInstance } from "../../../modelSelection";
import { providerInstanceEntriesFor } from "../../../providerInstances";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "../../../state/server";
import { threadEnvironment } from "../../../state/threads";
import { useAtomCommand } from "../../../state/use-atom-command";
import { ProviderInstanceIcon } from "../../chat/ProviderInstanceIcon";
import { NishModelSheet } from "../ModelSheet";
import { useNishProjects, useNishThreads, useOpenThread } from "../data";
import { PageTree, Sheet, PageMark } from "./Pages";
import { tr, uid } from "./client";
type Edit = Extract<CanvasRequest, { type: "edit" }>["change"];
type Props = {
  record: CanvasRestore;
  environmentId: EnvironmentId;
  close: () => void;
  place: (id: string, change?: Edit) => void;
};
export function AgentPicker({ record, environmentId, close, place }: Props) {
  const settings = useEnvironmentSettings(environmentId);
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, null);
  const models = new Map(
    entries.map((entry) => [entry.instanceId, getAppModelOptionsForInstance(settings, entry)]),
  );
  const first = entries.find((e) => e.enabled && e.isAvailable && models.get(e.instanceId)?.length);
  const { openScratchProject } = useScratchProject();
  const create = useAtomCommand(threadEnvironment.create, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const threads = useNishThreads().filter(
    (t) => t.environmentId === environmentId && !record.agents.some((a) => a.threadId === t.id),
  );
  const unplaced = record.agents.filter((a) => !record.nodes.some((n) => n.refId === a.agentId));
  const [picker, show] = useState(true);
  const [account, setAccount] = useState<ProviderInstanceId>();
  const current = entries.find((e) => e.instanceId === account) ?? first;
  const bind = async (
    instanceId: ProviderInstanceId,
    model: string,
    existing?: (typeof threads)[number],
  ) => {
    if (busy) return;
    const entry = entries.find((e) => e.instanceId === instanceId);
    if (!entry) return;
    const driver = entry.driverKind;
    const ordinal = record.agents.filter((a) => a.driver === driver).length + 1;
    const name = entry.displayName + " " + String(ordinal).padStart(2, "0");
    const threadId = existing?.id ?? newThreadId();
    setBusy(true);
    setError(false);
    show(false);
    if (!existing) {
      const scratch = await openScratchProject(environmentId);
      const result =
        scratch &&
        (await create({
          environmentId,
          input: {
            threadId,
            projectId: scratch.id,
            title: name,
            modelSelection: { instanceId, model },
            runtimeMode: settings.defaultRuntimeMode,
            interactionMode: "default",
            branch: null,
            worktreePath: null,
          },
        }));
      if (result?._tag !== "Success") {
        setBusy(false);
        setError(true);
        return;
      }
    }
    const agentId = uid();
    place(agentId, {
      type: "register",
      agentId,
      threadId,
      environmentId,
      instanceId,
      driver,
      modelId: model,
      name,
      role: tr("مساعد", "Assistant"),
    });
  };
  if (picker && current)
    return (
      <NishModelSheet
        environmentId={environmentId}
        entries={entries}
        modelsByInstance={models}
        activeInstanceId={current.instanceId}
        model=""
        part="model"
        traits={null}
        lockedProvider={null}
        lockedContinuationGroupKey={null}
        onClose={() => show(false)}
        onPick={(instanceId, model) => {
          if (instanceId !== current.instanceId) {
            setAccount(instanceId);
            return;
          }
          void bind(instanceId, model);
        }}
      />
    );
  return (
    <div className="nc-popup absolute end-3 top-2 max-h-96 overflow-auto">
      <button type="button" onClick={close}>
        <X />
        {tr("إغلاق", "Close")}
      </button>
      {busy ? (
        <p className="p-3 text-sm">{tr("إنشاء محادثة…", "Creating chat…")}</p>
      ) : (
        <>
          {error && (
            <p className="p-3 text-sm text-destructive">
              {tr("تعذّر إنشاء المحادثة", "Could not create chat")}
            </p>
          )}
          {current ? (
            <button type="button" onClick={() => show(true)}>
              {tr("اختيار النموذج", "Choose model")}
            </button>
          ) : (
            <p className="p-3 text-sm">{tr("لا يوجد نموذج متاح", "No model available")}</p>
          )}
          {unplaced.map((a) => (
            <button key={a.agentId} type="button" onClick={() => place(a.agentId)}>
              {a.name}
            </button>
          ))}
          {threads.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={!entries.some((e) => e.instanceId === t.providerInstanceId)}
              onClick={() => void bind(t.providerInstanceId, t.modelSelection.model, t)}
            >
              <MessagesSquare />
              <span className="truncate">{t.title}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
export function agentStatus(agent: AgentRecord, unverified: boolean) {
  return unverified
    ? tr("التحقق مطلوب", "Unverified")
    : agent.state === "Created"
      ? tr("خامل", "Idle")
      : agent.state;
}
export function AgentBody({
  agent,
  record,
  zoom,
  save,
  locked,
}: {
  agent: AgentRecord;
  record: CanvasRestore;
  zoom: number;
  save: (edit: Edit) => void;
  locked: boolean;
}) {
  const open = useOpenThread();
  const thread = useNishThreads().find(
    (t) => t.id === agent.threadId && t.environmentId === agent.environmentId,
  );
  const task = record.tasks.find(
    (t) => t.assigneeId === agent.agentId && t.state !== "Completed" && t.state !== "Cancelled",
  );
  const state = agentStatus(agent, record.unverifiedAgentIds.includes(agent.agentId));
  const color =
    agent.driver === "claudeAgent" || agent.driver === "claude"
      ? "#db805c"
      : agent.driver === "gemini"
        ? "#5386ec"
        : "currentColor";
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-2">
      <div className="flex items-center gap-2">
        <span style={{ color }}>
          <ProviderInstanceIcon
            driverKind={agent.driver}
            displayName={agent.name}
            showBadge={false}
            iconClassName="size-7"
          />
        </span>
        <input
          className="min-w-0 flex-1 truncate rounded-md font-semibold focus:bg-muted"
          readOnly={locked}
          aria-label={tr("اسم الوكيل", "Agent name")}
          defaultValue={agent.name}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const name = e.currentTarget.value.trim() || agent.name;
            e.currentTarget.value = name;
            if (name !== agent.name) save({ type: "rename", agentId: agent.agentId, name });
          }}
        />
        <span className="max-w-20 truncate text-xs text-muted-foreground">{state}</span>
      </div>
      {zoom >= 0.55 && (
        <>
          <span className="truncate text-xs text-muted-foreground">{agent.role}</span>
          <span className="truncate text-sm">
            {task?.title ?? tr("بانتظار التكليف", "Awaiting assignment")}
          </span>
        </>
      )}
      {zoom >= 1 && (
        <button
          type="button"
          className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
          disabled={!thread}
          onClick={() => thread && open(thread)}
        >
          <span className="truncate">{agent.modelId}</span>
          <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}
function useReferences() {
  const projects = useNishProjects();
  const threads = useNishThreads();
  const navigate = useNavigate();
  const open = useOpenThread();
  return [
    ...projects
      .filter((p) => p.pinned)
      .map((p) => ({
        sourceId: "project/" + p.projectKey,
        title: p.displayName,
        versionHash: canonicalJsonDigest([p.projectKey, p.displayName]),
        open: () => void navigate({ to: "/nish/project", search: { key: p.projectKey } }),
      })),
    ...threads
      .filter((t) => t.pinnedAt != null)
      .map((t) => ({
        sourceId: "thread/" + t.environmentId + "/" + t.id,
        title: t.title,
        versionHash: canonicalJsonDigest([t.title, t.updatedAt]),
        open: () => open(t),
      })),
  ];
}
export function VaultPicker({
  place,
  close,
  pages,
}: Pick<Props, "place" | "close"> & { pages: readonly CanvasSummary[] }) {
  const refs = useReferences();
  function link(p: CanvasSummary, fileRefId?: string) {
    if (p.pageKind !== "note" && p.pageKind !== "blueprint") return;
    const refId = uid();
    place(refId, {
      type: "vaultRef",
      value: {
        refId,
        providerId: "nish-pages",
        sourceId: p.projectId,
        versionHash: String(p.version),
        kind: p.pageKind,
        ...(fileRefId ? { fileRefId } : {}),
      },
    });
  }
  return (
    <Sheet title={tr("مرجع من الخزنة", "Vault reference")} close={close}>
      <PageTree
        items={pages.filter((p) => p.pageKind === "note" || p.pageKind === "blueprint")}
        current=""
        pick={(p) => link(p)}
        file={link}
      />
      <details className="mt-4 border-t border-border py-3 text-sm">
        <summary className="cursor-pointer">
          {tr("ملفات المشاريع والمثبّتات", "Project files and pins")}
        </summary>
        <VaultNotes
          link={(ref) => {
            const refId = uid();
            place(refId, { type: "vaultRef", value: { ...ref, refId } });
          }}
        />
        {refs.map((r) => (
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3"
            key={r.sourceId}
            onClick={() => {
              const refId = uid();
              place(refId, {
                type: "vaultRef",
                value: {
                  providerId: "nish-pins",
                  refId,
                  sourceId: r.sourceId,
                  versionHash: r.versionHash,
                  kind: "reference",
                },
              });
            }}
          >
            <BookMarked />
            <span className="truncate">{r.title}</span>
          </button>
        ))}
      </details>
    </Sheet>
  );
}
export function VaultBody({
  record,
  id,
  pages,
}: {
  record: CanvasRestore;
  id: string;
  pages: readonly CanvasSummary[];
}) {
  const go = useNavigate();
  const ref = record.vaultRefs.find((r) => r.refId === id);
  const item = useReferences().find((r) => r.sourceId === ref?.sourceId);
  if (ref?.providerId === "nish-pages") {
    const page = pages.find((p) => p.projectId === ref.sourceId);
    const name = ref.fileRefId
      ? page?.attachments?.find((f) => f.refId === ref.fileRefId)?.name
      : page?.title;
    return (
      <>
        <span className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <PageMark kind={page?.pageKind ?? "note"} />
          {ref.fileRefId
            ? tr("ملف", "File")
            : ref.kind === "blueprint"
              ? tr("بلو برنت", "Blueprint")
              : tr("ملاحظة", "Note")}
        </span>
        <button
          type="button"
          className="flex min-h-11 items-center justify-between gap-2 text-start font-medium"
          disabled={!name}
          onClick={() =>
            void go({
              to: "/nish/vault",
              search: { page: ref.sourceId, ...(ref.fileRefId ? { asset: ref.fileRefId } : {}) },
            })
          }
        >
          <bdi className="truncate">{name ?? tr("المرجع غير متاح", "Reference unavailable")}</bdi>
          <ArrowUpRight size={16} />
        </button>
        {page && String(page.version) !== ref.versionHash && (
          <small>{tr("تغير المصدر", "Source changed")}</small>
        )}
      </>
    );
  }
  if (ref?.kind === "markdown") return <VaultNoteCard note={ref} />;
  return (
    <>
      <span className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
        <BookMarked size={16} />
        {tr("الخزنة", "Vault")}
      </span>
      <button className="truncate text-start" type="button" disabled={!item} onClick={item?.open}>
        {item?.title ?? tr("المرجع غير متاح", "Reference unavailable")}
      </button>
      {item && item.versionHash !== ref?.versionHash && (
        <small>{tr("تغير المصدر", "Source changed")}</small>
      )}
    </>
  );
}
