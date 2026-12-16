import { VaultNotes } from "./VaultNotes";
import { useNavigate } from "@tanstack/react-router";
import { type EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { ago, isRunning, needsYou, threadKey, threadStatus, useNishProjects, useNishThreads, useOpenThread } from "./data";
import { NishHead, NishPage, NishRow, NishTitle, press } from "./Page";
import { NishIcon } from "./icons";
import { isArabic } from "./text";
import { shellText as t } from "./textShell";

function ChatLinks({ items }: { items: ReadonlyArray<EnvironmentThreadShell> }) {
  const open = useOpenThread();
  return items.map((thread) => (
    <button
      key={threadKey(thread)}
      type="button"
      onClick={() => open(thread)}
      className={`flex min-h-14 w-full items-center gap-3 rounded-xl py-2 text-start ${press}`}
    >
      <NishIcon name={needsYou(thread) ? "tasks" : isRunning(thread) ? "auto" : "newchat"} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]"><bdi>{thread.title}</bdi></span>
        <span className="block text-xs text-muted-foreground">{threadStatus(thread)}</span>
      </span>
      <span className="text-xs text-muted-foreground">{ago(thread)}</span>
    </button>
  ));
}

function Empty({ board = false }: { board?: boolean }) {
  const navigate = useNavigate();
  return (
    <section className="flex flex-col items-center px-3 py-12 text-center">
      <NishIcon name={board ? "tasks" : "vault"} className="mb-4 size-12 text-muted-foreground [&>path]:[stroke-width:1.3]" />
      <h2 className="text-lg font-medium">{board ? t.nothingRunning : isArabic ? "لا توجد عناصر مثبّتة" : "Nothing pinned yet"}</h2>
      <p className="mt-2 max-w-64 text-sm leading-relaxed text-muted-foreground">
        {board ? (isArabic ? "تابع المحادثات الجارية والطلبات التي تنتظر ردّك هنا." : "Follow active chats and requests waiting for your reply here.")
          : (isArabic ? "ثبّت مشروعًا من صفحته، أو اضغط مطوّلًا على محادثة في القائمة لتثبيتها." : "Pin a project from its page, or hold a chat in the sidebar to pin it.")}
      </p>
      <button type="button" className="mt-5 min-h-11 rounded-full bg-foreground px-5 text-sm font-medium text-background active:opacity-80"
        onClick={() => void navigate({ to: board ? "/" : "/nish/projects" })}>
        {board ? (isArabic ? "العودة للمحادثة" : "Back to chat") : (isArabic ? "تصفّح المشاريع" : "Browse projects")}
      </button>
    </section>
  );
}

/** A view of existing pins and the archive. No extra copy of projects or conversations. */
export function NishVaultPage() {
  const projects = useNishProjects().filter((project) => project.pinned);
  const chats = useNishThreads().filter((thread) => thread.pinnedAt != null);
  const navigate = useNavigate();
  return (
    <NishPage>
      <NishTitle title={t.vault} />
      <VaultNotes />
      {projects.length + chats.length === 0 && <Empty />}
      {projects.length > 0 && <NishHead>{t.projects}</NishHead>}
      {projects.map((project) => (
        <NishRow key={project.projectKey} icon="folder" label={project.displayName}
          onClick={() => void navigate({ to: "/nish/project", search: { key: project.projectKey } })} />
      ))}
      {chats.length > 0 && <NishHead>{t.chats}</NishHead>}
      <ChatLinks items={chats} />
      <div className="mt-5 border-t border-[var(--nish-line)] pt-2">
        <NishRow icon="archive" label={isArabic ? "المحادثات المؤرشفة" : "Archived chats"}
          onClick={() => void navigate({ to: "/settings/archived" })} />
      </div>
    </NishPage>
  );
}

/** Use the existing board route for live work. Pending requests take priority over running status. */
export function NishCanvasPage() {
  const threads = useNishThreads();
  const waiting = threads.filter(needsYou);
  const running = threads.filter((thread) => isRunning(thread) && !needsYou(thread));
  return (
    <NishPage>
      <NishTitle title={t.canvas} back />
      {waiting.length + running.length === 0 && <Empty board />}
      {waiting.length > 0 && <NishHead>{t.needsYou}</NishHead>}
      <ChatLinks items={waiting} />
      {running.length > 0 && <NishHead>{t.running}</NishHead>}
      <ChatLinks items={running} />
    </NishPage>
  );
}
