import { useState } from "react";
import { useMessages } from "gt-react";
import { Check, FolderGit2, Plus, X } from "lucide-react";
import type { CanvasProject } from "@t3tools/contracts";
import { useEnvironmentQuery } from "../../../state/query";
import { vcsEnvironment } from "../../../state/vcs";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { appAtomRegistry } from "../../../rpc/atomRegistry";
import type { SidebarProjectGroupMember } from "../../../sidebarProjectGrouping";
import { NishProjectGlance } from "../ProjectGlance";
import { NishGitHubRow } from "../GitHubRow";
import { useNishProjects } from "../data";
import { openRepositoryPicker, pickedProjectKey, type PickedRepository } from "../RepositoryPicker";
import { tr, uid } from "./client";
import { Pick } from "../Pick";
type Repository = CanvasProject["repositories"][number];
type Patch = (links: CanvasProject["repositories"]) => unknown;

/** The branch the team builds on: the repository's own default. */
async function defaultBranchOf({ project, repository }: PickedRepository) {
  if (repository?.defaultBranch) return repository.defaultBranch;
  const refs = await executeAtomQuery(
    appAtomRegistry,
    vcsEnvironment.listRefs({
      environmentId: project.environmentId,
      input: { cwd: project.workspaceRoot, refKind: "local" },
    }),
    { label: "canvas repository branch", reportFailure: false },
  );
  if (refs._tag === "Failure") return null;
  return (
    (refs.value.refs.find((ref) => ref.isDefault) ?? refs.value.refs.find((ref) => ref.current))
      ?.name ?? null
  );
}

/** A picked repository, linked so the team can work in it straight away. */
export async function linkFor(picked: PickedRepository): Promise<Repository> {
  const stableBranch = await defaultBranchOf(picked);
  const readOnly = stableBranch === null || picked.repository?.canPush === false;
  return {
    repoId: uid(),
    projectId: picked.project.id,
    environmentId: picked.project.environmentId,
    access: readOnly ? "Read" : "Write",
    stableBranch,
  };
}

/** Opens the picker, links what is picked to the board, then hands the link back. */
export const chooseRepository = (
  project: () => CanvasProject,
  save: Patch,
  done?: (link: Repository) => void,
) =>
  openRepositoryPicker({
    title: tr("في أي مستودع يعمل الفريق؟", "Which repository does the team work in?"),
    chosen: new Set(
      project().repositories.map((r) =>
        pickedProjectKey({ environmentId: r.environmentId, id: r.projectId }),
      ),
    ),
    onPick: (picked) =>
      void linkFor(picked).then(async (link) => {
        const links = project().repositories;
        const already = links.find(
          (r) => r.environmentId === link.environmentId && r.projectId === link.projectId,
        );
        if (!already) await save([...links, link]);
        done?.(already ?? link);
      }),
  });
function Details({
  project,
  member,
  save,
  link,
  locked,
}: {
  project: CanvasProject;
  member: SidebarProjectGroupMember;
  save: Patch;
  link: Repository | undefined;
  locked: boolean;
}) {
  const { environmentId, workspaceRoot: cwd, repositoryIdentity } = member;
  const messages = useMessages();
  const status = useEnvironmentQuery(
    vcsEnvironment.status({ environmentId, input: { cwd, omitWorkingTreeFiles: false } }),
    messages,
  );
  const branches = useEnvironmentQuery(
    status.data?.isRepo
      ? vcsEnvironment.listRefs({ environmentId, input: { cwd, refKind: "local" } })
      : null,
    messages,
  );
  const refs = branches.data?.refs ?? [];
  const base =
    refs.find((r) => r.isDefault)?.name ?? (status.data?.isDefaultRef ? status.data.refName : null);
  const update = (next: Repository | null) =>
    save([
      ...project.repositories.filter((r) => r.repoId !== link?.repoId),
      ...(next ? [next] : []),
    ]);
  const remote = repositoryIdentity?.locator.remoteUrl.match(
    /^(?:https:\/\/github\.com\/|git@github\.com:)([a-z0-9_.-]+\/[a-z0-9_.-]+?)(?:\.git)?$/i,
  );
  const web =
    repositoryIdentity?.webUrl ?? (remote ? "https://github.com/" + remote[1] : undefined);
  return (
    <div className="flex flex-col gap-3 px-1 pb-4 text-sm">
      <bdi className="break-all text-xs text-muted-foreground">{cwd}</bdi>
      {web && /^https:\/\/[^/@]+\//.test(web) && (
        <a className="truncate underline" href={web} target="_blank" rel="noreferrer">
          {repositoryIdentity?.displayName ?? web}
        </a>
      )}
      {status.data?.hasPrimaryRemote && (
        <p className="text-xs text-muted-foreground">
          {tr("المستودع البعيد", "Remote")} ·{" "}
          {repositoryIdentity?.locator.remoteName ??
            status.data.sourceControlProvider?.name ??
            tr("متوفر", "Configured")}
        </p>
      )}
      {status.isPending && !status.data && (
        <p role="status" className="text-xs text-muted-foreground">
          {tr("جارٍ قراءة Git…", "Reading Git…")}
        </p>
      )}
      {status.error && <p className="text-xs text-destructive">{status.error}</p>}
      {status.data?.isRepo && (
        <>
          <NishProjectGlance environmentId={environmentId} cwd={cwd} />
          {status.data.headCommit && (
            <code className="text-xs" dir="ltr">
              HEAD · {status.data.headCommit.slice(0, 12)}
            </code>
          )}
          {refs
            .filter((r) => r.worktreePath)
            .map((r) => (
              <bdi key={r.name} className="break-all text-xs text-muted-foreground">
                {r.name} · {r.worktreePath}
              </bdi>
            ))}
        </>
      )}
      {link ? (
        <>
          <label className="flex items-center justify-between gap-2">
            {tr("الصلاحية", "Access")}
            <Pick
              disabled={locked}
              value={link.access}
              className="max-w-44 rounded-lg bg-muted p-2"
              onChange={(e) =>
                update({ ...link, access: e.target.value === "Write" ? "Write" : "Read" })
              }
            >
              <option value="Read">{tr("قراءة فقط", "Read only")}</option>
              <option value="Write">{tr("قراءة وتعديل", "Read and write")}</option>
            </Pick>
          </label>
          {status.data?.isRepo && (
            <label className="flex items-center justify-between gap-2">
              {tr("الفرع المستقر", "Stable branch")}
              <Pick
                disabled={locked}
                className="max-w-44 truncate rounded-lg bg-muted p-2"
                value={link.stableBranch ?? ""}
                onChange={(e) => update({ ...link, stableBranch: e.target.value || null })}
              >
                <option value="">{tr("اختر الفرع", "Choose branch")}</option>
                {refs
                  .filter((r) => r.name !== "canvas/" + project.projectId + "/integration")
                  .map((r) => (
                    <option key={r.name} value={r.name}>
                      {r.name}
                    </option>
                  ))}
              </Pick>
            </label>
          )}
          {link.access === "Write" && link.stableBranch && (
            <div className="text-xs">
              {tr("فرع التكامل المخطط", "Planned integration branch")}
              <bdi className="mt-1 block break-all font-mono">
                canvas/{project.projectId}/integration
              </bdi>
            </div>
          )}
          {member.scripts.map((s) => (
            <div key={s.id} className="text-xs">
              {s.name}
              <code dir="ltr" className="block break-all">
                {s.command}
              </code>
            </div>
          ))}
          <button
            className="min-h-10 text-start text-muted-foreground"
            type="button"
            disabled={locked}
            onClick={() => update(null)}
          >
            {tr("فصل عن الكانفاس", "Unlink from canvas")}
          </button>
        </>
      ) : (
        <button
          disabled={locked}
          type="button"
          className="min-h-11 rounded-full bg-foreground px-3 text-background disabled:opacity-40"
          onClick={() =>
            update({
              repoId: uid(),
              projectId: member.id,
              environmentId,
              access: base ? "Write" : "Read",
              stableBranch: base,
            })
          }
        >
          {tr("اربط بهذه اللوحة", "Link to this board")}
        </button>
      )}
    </div>
  );
}
export function Repositories({
  project,
  save,
  close,
  locked,
}: {
  project: CanvasProject;
  save: Patch;
  close: () => void;
  locked: boolean;
}) {
  const members = useNishProjects()
    .flatMap((p) => p.memberProjects)
    .filter((p) => !p.isScratch);
  const [selected, expand] = useState("");
  const lookup = (m: SidebarProjectGroupMember) =>
    project.repositories.find((r) => r.environmentId === m.environmentId && r.projectId === m.id);
  const list = members.toSorted((a, b) => Number(!!lookup(b)) - Number(!!lookup(a)));
  return (
    <section className="absolute inset-y-0 end-0 z-20 w-full max-w-sm overflow-y-auto border-s border-border bg-background px-5 py-3 shadow-sm">
      <header className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">{tr("المشاريع والمستودعات", "Projects and repositories")}</h2>
        <button
          type="button"
          className="grid size-10 place-items-center"
          aria-label={tr("إغلاق", "Close")}
          onClick={close}
        >
          <X size={18} />
        </button>
      </header>
      <NishGitHubRow />
      {!locked && (
        <button
          className="my-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground px-4 text-[15px] font-medium text-background"
          type="button"
          onClick={() => chooseRepository(() => project, save)}
        >
          <Plus size={18} />
          {tr("اختر مستودعًا من GitHub", "Choose a repository from GitHub")}
        </button>
      )}
      {list.map((m) => {
        const key = m.physicalProjectKey;
        const link = lookup(m);
        return (
          <div key={key} className="border-t border-border">
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 text-start"
              aria-expanded={selected === key}
              onClick={() => expand(key === selected ? "" : key)}
            >
              <FolderGit2 size={19} />
              <div className="min-w-0 flex-1">
                <bdi className="block truncate font-medium">{m.title}</bdi>
                <bdi className="block truncate text-xs text-muted-foreground">
                  {m.environmentLabel ?? m.environmentId}
                </bdi>
              </div>
              {link && (
                <>
                  <span className="text-xs text-muted-foreground">
                    {link.access === "Read" ? tr("قراءة", "Read") : tr("تعديل", "Write")}
                  </span>
                  <Check size={16} />
                </>
              )}
            </button>
            {selected === key && (
              <Details member={m} project={project} link={link} save={save} locked={locked} />
            )}
          </div>
        );
      })}
      {project.repositories
        .filter((r) => !members.some((m) => lookup(m) === r))
        .map((r) => (
          <p key={r.repoId} className="break-all text-sm">
            {tr("مشروع غير متصل", "Offline project")} · {r.projectId}
          </p>
        ))}
      {project.repositories.length > 0 && (
        <div className="mt-4 border-t border-border pt-4 text-sm">
          <h3>{tr("البيئة المشتركة", "Shared environment")}</h3>
          <p className="mt-2 text-xs text-muted-foreground">
            {project.environment.status === "Ready"
              ? tr("آخر تحقق", "Last verified") +
                " " +
                new Date(project.environment.validatedAt ?? 0).toLocaleString()
              : tr(
                  "تحتاج تحققًا قبل التشغيل. لا تثبيت تلقائي.",
                  "Needs verification before use. No automatic installation.",
                )}
          </p>
          {project.environment.buildCommands.map((command) => (
            <code key={command} dir="ltr" className="block break-all">
              {command}
            </code>
          ))}
        </div>
      )}
    </section>
  );
}
