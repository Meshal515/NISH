/* oxlint-disable shadcn/no-unknown-classes -- Shared NISH document and workspace styles. */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { Maximize2, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";

import { ComposerHandleContext } from "../../composerHandleContext";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { newThreadId } from "../../lib/utils";
import {
  resolveDefaultProviderModelSelection,
  resolveProjectDefaultProviderModelSelection,
} from "../../providerInstances";
import { useAllEnvironmentShellsBootstrapped, useThreadShell } from "../../state/entities";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import ChatView from "../ChatView";
import { BackgroundThreadContext } from "../chat/backgroundThread";
import type { ChatComposerHandle } from "../chat/ChatComposer";
import { Spinner } from "../ui/spinner";
import { Tool } from "./canvas/Board";
import { tr } from "./canvas/client";
import { nishDir } from "./text";

const storeKey = (environmentId: string, pageId: string) =>
  `nish.pageChat.v1.${environmentId}.${pageId}`;

/**
 * The vault's second bar: one ordinary chat per page, in the scratch project, shown beside the page.
 * The page goes in as a Markdown file on the first message and whenever Attach is pressed, so any
 * model the composer offers reads it, and nothing is shared with other chats.
 */
export function NishPageChat(props: {
  readonly environmentId: EnvironmentId;
  readonly pageId: string;
  readonly title: string;
  readonly page: () => string;
  readonly wide: boolean;
  readonly close: () => void;
}) {
  const key = storeKey(props.environmentId, props.pageId);
  const [threadId, setThreadId] = useState(() => localStorage.getItem(key) as ThreadId | null);
  const ref = threadId === null ? null : scopeThreadRef(props.environmentId, threadId);
  const shell = useThreadShell(ref);
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const settings = useEnvironmentSettings(props.environmentId);
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(props.environmentId)) ??
    EMPTY_SERVER_PROVIDERS;
  const { openScratchProject } = useScratchProject();
  const create = useAtomCommand(threadEnvironment.create, { reportFailure: false });
  const composer = useRef<ChatComposerHandle | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "failed">("idle");
  const navigate = useNavigate();
  const missing = threadId === null || (bootstrapped && shell === null);

  const attach = async (target: ThreadId, wait: boolean) => {
    const file = new File([props.page()], `${props.title.trim() || "page"}.md`, {
      type: "text/markdown",
    });
    const threadRef = scopeThreadRef(props.environmentId, target);
    // The composer registers itself once the new chat has rendered; give it a few frames.
    for (let frame = 0; frame < (wait ? 120 : 1); frame++) {
      const staged = composer.current?.attachFilesToThread(threadRef, [file]);
      if (staged) return void (await staged);
      await new Promise((done) => requestAnimationFrame(done));
    }
  };

  const start = async () => {
    setState("starting");
    const selection =
      resolveDefaultProviderModelSelection(providers, settings.defaultModelSelection) ??
      resolveProjectDefaultProviderModelSelection(providers, settings, null);
    const project = selection ? await openScratchProject(props.environmentId) : null;
    const id = newThreadId();
    const result =
      project && selection
        ? await create({
            environmentId: props.environmentId,
            input: {
              threadId: id,
              projectId: project.id,
              title: tr("عن: ", "About: ") + props.title,
              modelSelection: selection,
              runtimeMode: settings.defaultRuntimeMode,
              interactionMode: "default",
              branch: null,
              worktreePath: null,
            },
          })
        : null;
    if (result?._tag !== "Success") return setState("failed");
    localStorage.setItem(key, id);
    setThreadId(id);
    setState("idle");
    await attach(id, true);
  };

  const expand = () => {
    if (threadId === null) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: props.environmentId, threadId },
    });
  };

  return (
    <aside
      dir={nishDir}
      data-nish-page-chat=""
      aria-label={tr("محادثة الصفحة", "Page chat")}
      className={
        props.wide
          ? "flex w-[24rem] shrink-0 flex-col border-s border-border bg-background"
          : "fixed inset-0 z-[80] flex flex-col bg-background"
      }
    >
      <header className="nc-top flex shrink-0 items-center gap-1 border-b border-border px-2 pb-1">
        <h2 className="min-w-0 flex-1 truncate px-1 text-sm font-medium">
          {tr("محادثة الصفحة", "Page chat")}
        </h2>
        <Tool
          name={tr("أرفق الصفحة بالرسالة", "Attach the page")}
          click={() => {
            if (threadId !== null && !missing) void attach(threadId, false);
          }}
        >
          <Paperclip />
        </Tool>
        <Tool name={tr("افتح في العرض الرئيسي", "Open in main view")} click={expand}>
          <Maximize2 />
        </Tool>
        <Tool name={tr("إغلاق", "Close")} click={props.close}>
          <X />
        </Tool>
      </header>
      {state === "failed" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {tr(
              "تعذّر بدء المحادثة. فعّل حسابًا واحدًا على الأقل من الإعدادات.",
              "Could not start the chat. Turn on at least one account in Settings.",
            )}
          </p>
          <button type="button" className="nc-action px-3 text-sm" onClick={() => void start()}>
            {tr("أعد المحاولة", "Try again")}
          </button>
        </div>
      ) : threadId !== null && !bootstrapped && shell === null ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner size="sm" />
        </div>
      ) : missing || threadId === null ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="max-w-64 text-sm leading-6 text-muted-foreground">
            {tr(
              "اسأل أي نموذج عن هذه الصفحة. تُرفق الصفحة بأول رسالة، وتبقى المحادثة هنا.",
              "Ask any model about this page. The page goes with your first message, and the chat stays here.",
            )}
          </p>
          <button
            type="button"
            data-nish-page-chat-start=""
            disabled={state === "starting"}
            onClick={() => void start()}
            className="flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background disabled:opacity-60"
          >
            {state === "starting" ? <Spinner size="xs" /> : null}
            {tr("ابدأ المحادثة", "Start the chat")}
          </button>
        </div>
      ) : (
        <div data-side-chat-pane={threadId} className="flex min-h-0 flex-1 flex-col">
          <BackgroundThreadContext value>
            <ComposerHandleContext value={composer}>
              <ChatView
                environmentId={props.environmentId}
                threadId={threadId}
                routeKind="server"
                embedded={{
                  hostRef: scopeThreadRef(props.environmentId, threadId),
                  openToolDiff: expand,
                  runShellCommand: expand,
                }}
              />
            </ComposerHandleContext>
          </BackgroundThreadContext>
        </div>
      )}
    </aside>
  );
}
