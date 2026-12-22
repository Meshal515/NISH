// NISH carries its own Arabic and English: the app's catalogs have no Arabic.
/* oxlint-disable t3code/no-untranslated-copy */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  SourceControlProviderKind,
  type EnvironmentId,
  type SourceControlOwnRepository,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, LockIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";

import { openCommandPalette } from "../../commandPaletteBus";
import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { moveDraftToProject } from "../../lib/moveDraftToProject";
import { usePrimaryEnvironment } from "../../state/environments";
import { useProjectClone } from "../../state/projectClones";
import { useEnvironmentQuery } from "../../state/query";
import { sourceControlEnvironment } from "../../state/sourceControl";
import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { GitHubIcon } from "../Icons";
import { ProjectFavicon } from "../ProjectFavicon";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { agoSince, useNishProjects } from "./data";
import { NishGitHubRow } from "./GitHubRow";
import { NishIcon } from "./icons";
import { cloneOwnRepository } from "./ownRepositories";
import { checkoutOf, matchesQuery, repositoryKey } from "./ownRepositories.logic";
import { press } from "./Page";
import { isArabic, nishDir } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);
const GITHUB = { provider: SourceControlProviderKind.make("github"), host: "github.com" };
const SHOWN_PROJECTS = 4;

export interface PickedRepository {
  readonly project: EnvironmentProject;
  /** Known when it was picked from GitHub. */
  readonly repository: SourceControlOwnRepository | null;
}

interface PickerRequest {
  readonly title?: string;
  /** The unsent chat that moves to the picked project. */
  readonly draftId?: DraftId | null;
  /** Takes the pick instead of opening a chat there; its files are on the device by then. */
  readonly onPick?: (picked: PickedRepository) => void;
  /** Already chosen: shown with a tick. */
  readonly chosen?: ReadonlySet<string>;
}

const usePicker = create<{ request: PickerRequest | null; open: boolean; session: number }>(() => ({
  request: null,
  open: false,
  session: 0,
}));

/** Opens "choose a repository": what is on this device, then what the person has on GitHub. */
export function openRepositoryPicker(request: PickerRequest = {}) {
  usePicker.setState(({ session }) => ({ request, open: true, session: session + 1 }));
}
const closePicker = () => usePicker.setState({ open: false });

export const pickedProjectKey = (project: Pick<EnvironmentProject, "environmentId" | "id">) =>
  `${project.environmentId}:${project.id}`;

export function NishRepositoryPickerHost() {
  const { request, open, session } = usePicker();
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : closePicker())}>
      <SheetPopup
        side="bottom"
        dir={nishDir}
        showCloseButton={false}
        className="mx-auto flex h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border-border bg-background px-4 pt-2.5 text-foreground"
      >
        {request ? <Picker key={session} request={request} /> : null}
      </SheetPopup>
    </Sheet>
  );
}

function Picker({ request }: { request: PickerRequest }) {
  const environment = usePrimaryEnvironment();
  const environmentId = environment?.environmentId ?? null;
  const settings = environment?.serverConfig?.settings;
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const navigate = useNavigate();
  const openChat = useNewThreadHandler();
  const list = useEnvironmentQuery(
    environmentId === null
      ? null
      : sourceControlEnvironment.ownRepositories({ environmentId, input: GITHUB }),
  );
  const signedOut = list.data?.status === "signed-out";
  const { refresh } = list;
  // The sign-in finishes in the app around this page (or in a browser), so ask again until it did.
  useEffect(() => {
    if (!signedOut) return;
    const again = () => document.visibilityState === "visible" && refresh();
    const timer = window.setInterval(again, 5_000);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [signedOut, refresh]);

  const wanted = query.trim();
  const projects = useNishProjects()
    .flatMap((group) => group.memberProjects)
    .filter((project) => !project.isScratch);
  const local = projects.filter((project) =>
    matchesQuery(
      [project.title, project.workspaceRoot, project.repositoryIdentity?.displayName],
      wanted,
    ),
  );
  const shownLocal = showAll || wanted ? local : local.slice(0, SHOWN_PROJECTS);
  const remote = (list.data?.repositories ?? []).filter(
    (repository) =>
      matchesQuery([repository.nameWithOwner, repository.description], wanted) &&
      (environmentId === null || checkoutOf(repository, projects, environmentId) === null),
  );

  // Closed while a clone was starting: the project is there, but nobody waits for it any more.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const finish = async (picked: PickedRepository) => {
    if (request.onPick) {
      request.onPick(picked);
      closePicker();
      return;
    }
    closePicker();
    const { draftId } = request;
    if (draftId && moveDraftToProject(draftId, picked.project)) {
      await navigate({ to: "/draft/$draftId", params: { draftId } });
      return;
    }
    const group = draftId
      ? useComposerDraftStore.getState().getDraftSession(draftId)?.group
      : undefined;
    await openChat(
      scopeProjectRef(picked.project.environmentId, picked.project.id),
      group ? { group } : undefined,
    );
  };
  const clone = async (repository: SourceControlOwnRepository) => {
    if (environmentId === null || busy) return;
    const key = repositoryKey(repository.url);
    setBusy(key);
    setFailed(null);
    try {
      const project = await cloneOwnRepository({
        environmentId,
        repository,
        baseDirectory: settings?.addProjectBaseDirectory,
        ghqCloneLayout: settings?.ghqCloneLayout === true,
        untilCloned: request.onPick !== undefined,
      });
      if (alive.current) await finish({ project, repository });
    } catch (error) {
      setFailed({
        key,
        message:
          (error instanceof Error && error.message) ||
          t("توقف الاستنساخ قبل أن يكتمل.", "Cloning stopped before it finished."),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div aria-hidden className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-border" />
      <header className="flex min-h-11 shrink-0 items-center">
        <SheetTitle className="min-w-0 flex-1 truncate text-[19px] font-semibold">
          {request.title ?? t("اختر مستودعًا", "Choose a repository")}
        </SheetTitle>
        <button
          type="button"
          aria-label={t("إغلاق", "Close")}
          onClick={closePicker}
          className={`-me-2 grid size-11 place-items-center rounded-full ${press}`}
        >
          <NishIcon name="close" className="size-5" />
        </button>
      </header>
      <div
        role="search"
        className="mt-1 flex h-11 shrink-0 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/30"
      >
        <NishIcon name="search" className="size-[19px] shrink-0" />
        <input
          type="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir={query ? "auto" : undefined}
          aria-label={t("ابحث في مستودعاتك", "Search your repositories")}
          placeholder={t("ابحث في مستودعاتك", "Search your repositories")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? (
          <button
            type="button"
            aria-label={t("مسح البحث", "Clear search")}
            onClick={() => setQuery("")}
            className="-me-3 grid size-11 place-items-center"
          >
            <NishIcon name="close" className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 [scrollbar-width:none]">
        {shownLocal.length > 0 ? (
          <Section title={t("على هذا الجهاز", "On this device")}>
            {shownLocal.map((project) => (
              <LocalRow
                key={pickedProjectKey(project)}
                project={project}
                chosen={request.chosen?.has(pickedProjectKey(project)) ?? false}
                disabled={busy !== null}
                onPick={() => void finish({ project, repository: null })}
              />
            ))}
            {shownLocal.length < local.length ? (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className={`h-11 w-full rounded-xl px-1 text-start text-[13px] text-muted-foreground ${press}`}
              >
                {t(`عرض الكل (${local.length})`, `Show all ${local.length}`)}
              </button>
            ) : null}
          </Section>
        ) : null}

        <Section
          title={t("مستودعاتك على GitHub", "Your repositories on GitHub")}
          end={
            list.data?.status === "ready" ? (
              <button
                type="button"
                aria-label={t("تحديث القائمة", "Refresh the list")}
                disabled={list.isPending}
                onClick={refresh}
                className={`-my-2 -me-2 grid size-11 place-items-center rounded-full text-muted-foreground ${press}`}
              >
                <NishIcon
                  name="restart"
                  className={`size-4 ${list.isPending ? "animate-spin motion-reduce:animate-none" : ""}`}
                />
              </button>
            ) : null
          }
        >
          {list.data === null && !list.error ? (
            <Waiting />
          ) : signedOut ? (
            <>
              <p className="pt-1 pb-2 text-[15px] leading-6 text-muted-foreground">
                {t(
                  "اربط حسابك لتظهر مستودعاتك هنا، ثم اختر منها بلمسة.",
                  "Connect your account and your repositories appear here, one tap away.",
                )}
              </p>
              <NishGitHubRow />
            </>
          ) : list.error || list.data?.status === "unavailable" ? (
            <div className="py-3">
              <p role="alert" className="text-[15px] leading-6 text-muted-foreground">
                {t(
                  "لم يُجب GitHub الآن. تحقق من الاتصال ثم أعد المحاولة.",
                  "GitHub did not answer. Check the connection and try again.",
                )}
              </p>
              <button
                type="button"
                onClick={refresh}
                className={`mt-2 h-11 rounded-full border border-border px-5 text-sm font-medium ${press}`}
              >
                {t("أعد المحاولة", "Try again")}
              </button>
            </div>
          ) : remote.length === 0 ? (
            <p role="status" className="py-3 text-[15px] leading-6 text-muted-foreground">
              {wanted
                ? t("لا يوجد مستودع بهذا الاسم.", "No repository matches.")
                : (list.data?.repositories.length ?? 0) > 0
                  ? t("كل مستودعاتك موجودة على هذا الجهاز.", "All of them are on this device.")
                  : t("لا توجد مستودعات في حسابك بعد.", "Your account has no repositories yet.")}
            </p>
          ) : (
            remote.map((repository) => {
              const key = repositoryKey(repository.url);
              return (
                <RemoteRow
                  key={key}
                  repository={repository}
                  environmentId={environmentId}
                  busy={busy === key}
                  disabled={busy !== null}
                  error={failed?.key === key ? failed.message : null}
                  onPick={() => void clone(repository)}
                />
              );
            })
          )}
          {list.data?.truncated && !wanted ? (
            <p className="py-3 text-[13px] leading-5 text-muted-foreground">
              {t(
                "تظهر أحدث 500 مستودع. لغيرها استخدم رابط Git.",
                "The 500 most recent are shown. Use a Git URL for older ones.",
              )}
            </p>
          ) : null}
        </Section>
      </div>

      <footer className="-mx-4 shrink-0 border-t border-border px-4 pt-1 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => {
            closePicker();
            openCommandPalette({ open: "add-project", draftId: request.draftId ?? null });
          }}
          className={`flex h-12 w-full items-center gap-3.5 rounded-xl px-1 text-start text-[15px] disabled:opacity-40 ${press}`}
        >
          <NishIcon name="plus" className="size-5 shrink-0" />
          <span className="flex-1">
            {t("مشروع جديد، أو مجلد، أو رابط Git", "New project, folder or Git URL")}
          </span>
        </button>
      </footer>
    </>
  );
}

function Section(props: { title: string; end?: ReactNode; children: ReactNode }) {
  return (
    <section className="pt-5">
      <div className="flex items-center">
        <h2 className="flex-1 text-xs text-muted-foreground">{props.title}</h2>
        {props.end}
      </div>
      <div className="pt-1">{props.children}</div>
    </section>
  );
}

const ROW = `flex min-h-[58px] w-full items-center gap-3.5 rounded-xl py-1.5 text-start disabled:opacity-50 aria-busy:opacity-100 ${press}`;
const TILE = "grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--nish-surface)]";

function LocalRow(props: {
  project: SidebarProjectGroupMember;
  chosen: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  const { project } = props;
  return (
    <button
      type="button"
      aria-pressed={props.chosen}
      disabled={props.disabled}
      onClick={props.onPick}
      className={ROW}
    >
      <span className={TILE}>
        {project.projectIcon || project.faviconPath ? (
          <ProjectFavicon project={project} className="size-5" defer />
        ) : (
          <NishIcon name="folder" className="size-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <bdi className="block truncate text-[15px]">{project.title}</bdi>
        <span dir="ltr" className="block truncate text-xs text-muted-foreground rtl:text-end">
          {project.repositoryIdentity?.displayName ?? project.workspaceRoot}
        </span>
      </span>
      {props.chosen ? <CheckIcon aria-hidden className="size-[18px] shrink-0" /> : null}
    </button>
  );
}

function RemoteRow(props: {
  repository: SourceControlOwnRepository;
  environmentId: EnvironmentId | null;
  busy: boolean;
  disabled: boolean;
  error: string | null;
  onPick: () => void;
}) {
  const { repository } = props;
  const [owner, name] = repository.nameWithOwner.split("/");
  const about = [
    owner,
    repository.pushedAt ? agoSince(repository.pushedAt) : null,
    repository.canPush ? null : t("قراءة فقط", "Read only"),
  ].filter(Boolean);
  return (
    <>
      <button
        type="button"
        aria-busy={props.busy}
        disabled={props.disabled}
        onClick={props.onPick}
        className={ROW}
      >
        <span className={TILE}>
          {props.busy ? <Spinner className="size-5" /> : <GitHubIcon className="size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[15px]">
            <bdi className="truncate">{name ?? repository.nameWithOwner}</bdi>
            {repository.visibility === "private" ? (
              <LockIcon
                aria-label={t("خاص", "Private")}
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            ) : null}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {props.busy ? (
              <CloneProgress repository={repository} environmentId={props.environmentId} />
            ) : (
              about.map((part, index) => (
                <bdi key={part}>
                  {index > 0 ? " · " : ""}
                  {part}
                </bdi>
              ))
            )}
          </span>
        </span>
        <NishIcon name="install" className="size-[18px] shrink-0 text-muted-foreground" />
      </button>
      {props.error !== null ? (
        <p
          role="alert"
          dir="auto"
          className="ps-[54px] pb-3 text-[13px] leading-5 text-destructive"
        >
          {props.error}
        </p>
      ) : null}
    </>
  );
}

function CloneProgress(props: {
  repository: SourceControlOwnRepository;
  environmentId: EnvironmentId | null;
}) {
  const projects = useNishProjects().flatMap((group) => group.memberProjects);
  const name = props.repository.nameWithOwner.split("/").at(-1);
  // The project of a running clone has no repository yet, only the name it was made with.
  const started = projects.find(
    (project) => project.environmentId === props.environmentId && project.title === name,
  );
  const clone = useProjectClone(
    started ? scopeProjectRef(started.environmentId, started.id) : null,
  );
  const percent = clone?.phase === "running" ? clone.percent : null;
  return (
    <span role="status" className="tabular-nums">
      {t("جارٍ الاستنساخ", "Cloning")}
      {percent === null ? "…" : ` ${percent}%`}
    </span>
  );
}

function Waiting() {
  return (
    <div role="status" aria-label={t("جارٍ جلب مستودعاتك", "Loading your repositories")}>
      {["w-32", "w-44", "w-24", "w-36", "w-28"].map((width) => (
        <div key={width} className="flex min-h-[58px] items-center gap-3.5" aria-hidden>
          <span className="size-10 shrink-0 animate-pulse rounded-xl bg-[var(--nish-surface)] motion-reduce:animate-none" />
          <span className="flex flex-col gap-2">
            <span
              className={`h-3 animate-pulse rounded-full bg-[var(--nish-surface)] motion-reduce:animate-none ${width}`}
            />
            <span className="h-2.5 w-20 animate-pulse rounded-full bg-[var(--nish-surface)] motion-reduce:animate-none" />
          </span>
        </div>
      ))}
    </div>
  );
}
