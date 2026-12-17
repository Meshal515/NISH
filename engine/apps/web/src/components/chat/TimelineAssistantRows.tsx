import { ReadAloudButton, toastReadAloudError } from "./ReadAloudButton";
import {
  clearReadAloudHover,
  hoverReadAloudWord,
  jumpReadAloudOnClick,
  readAloudHighlightRoot,
} from "../../speech/readAloudHighlight";
import { shouldPreserveAssistantLineBreaks } from "@t3tools/shared/assistantInsights";
import {
  AuthOrchestrationReadScope,
  MessageId,
  type EnvironmentId,
  type TurnItemId,
} from "@t3tools/contracts";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { filePreviewKind } from "@t3tools/shared/filePreview";
import { canForkProjectedAssistantItem } from "@t3tools/client-runtime/state/thread-workflows";
import { agentWorkingDirectories } from "@t3tools/client-runtime/workspace-basename-lookup";
import { T, useGT, useMessages } from "gt-react";
import { use, useState, type ReactNode } from "react";
import { isFileAttachment, type ChatFileAttachment, type ChatMessage } from "../../types";
import ChatMarkdown from "../ChatMarkdown";
import { DownloadIcon, FileTextIcon, GitForkIcon, ReplyIcon } from "lucide-react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { useEnvironmentScope } from "../../state/session";
import { captureAssistantMessageOpening } from "~/lib/assistantTextSelection";
import { responseContextRecord } from "~/lib/composerContextRecords";
import { Button } from "../ui/button";
import { ProposedPlanCard } from "./ProposedPlanCard";
import { HtmlRenderFrame } from "./HtmlRenderFrame";
import { McpAppFrame } from "./McpAppFrame";
import { readResponseSubagents, useAssistantMessageText } from "../../state/entities";
import { MessageCopyButton } from "./MessageCopyButton";
import { AssistantCitationSource } from "./AssistantCitationSource";
import { resolveAssistantMessageCopyState } from "./MessagesTimeline.logic";
import { cn } from "~/lib/utils";
import { formatChatTimestampTooltip, formatDayAwareTimestamp } from "../../timestampFormat";
import { readThreadTurnItems } from "../../state/entities";
import { useV2ItemSupport } from "../../state/v2ItemSupport";
import {
  TimelineRowCtx,
  TimelineRowActivityCtx,
  type TimelineRow,
  type TimelineRowSharedState,
} from "./timelineRowContext";
import { MESSAGE_HEADING_LEVEL, MessageAuthorHeading } from "./TimelineRowParts";
import { TurnHeader } from "../nish/TurnHeader";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export function AssistantTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "message" }> }) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  // The timeline holds a streaming message's row while only its text grows.
  const liveText = useAssistantMessageText(
    row.message.streaming ? ctx.threadRef : null,
    row.projectedItem?.item.id,
  );
  const text = liveText ?? row.message.text;
  const readAloudId = `${ctx.routeThreadKey}:${row.message.id}`;
  const fileReceipts = readOwnedFileReceipts(row, ctx);
  const showEmptyResponse =
    !row.message.streaming && !row.suppressEmptyResponse && text.trim().length === 0;
  const messageText = showEmptyResponse ? gt`(empty response)` : text;
  const messageBody = (
    <ChatMarkdown
      text={messageText}
      renderInsights
      previewMarkdownFences
      cwd={ctx.markdownCwd}
      agentDirectories={() =>
        ctx.threadRef && row.projectedItem
          ? agentWorkingDirectories(readThreadTurnItems(ctx.threadRef), row.projectedItem)
          : []
      }
      threadRef={ctx.threadRef ?? undefined}
      isStreaming={Boolean(row.message.streaming)}
      streamingId={row.message.id}
      lineBreaks={shouldPreserveAssistantLineBreaks(messageText)}
      skills={ctx.skills}
      headingLevelOffset={MESSAGE_HEADING_LEVEL}
      onUseArtifactTemplate={ctx.onUseArtifactTemplate}
      onRunShellCommand={ctx.onRunShellCommand}
      onImageExpand={ctx.onImageExpand}
    />
  );

  return (
    <>
      <div className="relative min-w-0 px-1 py-0.5">
        <MessageAuthorHeading>T3 Code</MessageAuthorHeading>
        {row.leadsReply ? <TurnHeader message={row.message} /> : null}
        <div
          data-thread-find-text="true"
          ref={readAloudHighlightRoot(readAloudId)}
          onMouseMove={(event) => hoverReadAloudWord(readAloudId, event.nativeEvent)}
          onMouseLeave={() => clearReadAloudHover(readAloudId)}
          onClick={(event) => {
            const reading = jumpReadAloudOnClick(readAloudId, text, event.nativeEvent);
            if (reading)
              void reading.then(() => toastReadAloudError(readAloudId, gt`Could not read aloud`));
          }}
        >
          <AssistantCitationSource
            messageId={row.message.id}
            {...(ctx.threadRef ? { threadRef: ctx.threadRef } : {})}
            itemKey={row.id}
            request={ctx.citationRequest}
            listRef={ctx.listRef}
          >
            {showEmptyResponse && fileReceipts ? (
              <FileReceiptEmptyFallback environmentId={fileReceipts.environmentId}>
                {messageBody}
              </FileReceiptEmptyFallback>
            ) : (
              messageBody
            )}
          </AssistantCitationSource>
        </div>
        {fileReceipts ? <OwnedFileReceipts {...fileReceipts} /> : null}
        {!row.showAssistantMeta &&
        !row.assistantMetaBelow &&
        row.projectedItem?.item.status === "interrupted" ? (
          <div className="mt-1.5 flex">
            <AssistantStatusBadge status="interrupted" />
          </div>
        ) : null}
        {row.showAssistantMeta ? (
          <AssistantMessageMeta
            className="mt-1.5"
            projectedItem={row.projectedItem}
            message={row.message}
            showCopyButton={row.showAssistantCopyButton}
            copyStreaming={row.assistantCopyStreaming}
            copyText={row.assistantCopyText}
          />
        ) : null}
      </div>
    </>
  );
}

type FileReceipt = { readonly file: ChatFileAttachment; readonly kind: "pdf" | "md" };

type FileReceipts = {
  readonly environmentId: EnvironmentId;
  readonly files: ReadonlyArray<FileReceipt>;
  readonly onPreview: (file: ChatFileAttachment) => void;
  readonly onDownload: (file: ChatFileAttachment) => void;
};

// AssetAccess assigns inline MIME from the canonical stored ID suffix, not the
// reported MIME or display name. Match only supported finalized same-thread IDs.
// Markdown remains a download-only HTTP asset; its existing viewer fetches and parses
// bounded text. This is a UI eligibility check, not an authorization or byte check.
const STORED_FILE_RECEIPT_ID =
  /^([a-z0-9_]+(?:-[a-z0-9_]+)*)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(pdf|md)$/i;

function storedThreadSegment(threadId: string) {
  // Mirrors the storage name transform in server attachmentStore, without a
  // server dependency. An unknown or non-canonical ID keeps its old UI.
  const segment = threadId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 80)
    .replace(/[-_]+$/g, "");
  return segment === "pending" ? "_pending" : segment;
}

/** The owning thread is the authority, not a filename in Markdown or a preview override. */
function readOwnedFileReceipts(
  row: Extract<TimelineRow, { kind: "message" }>,
  ctx: TimelineRowSharedState,
): FileReceipts | null {
  const thread = ctx.threadRef;
  const projected = row.projectedItem;
  if (
    thread === null ||
    ctx.activeThreadEnvironmentId !== thread.environmentId ||
    !ctx.canOperateThread ||
    ctx.renderHtmlRender !== undefined ||
    typeof ctx.onFileOpen !== "function" ||
    typeof ctx.onFileDownload !== "function" ||
    projected?.visibility !== "local" ||
    projected.sourceThreadId !== thread.threadId ||
    projected.item.type !== "assistant_message" ||
    projected.item.threadId !== thread.threadId ||
    projected.item.messageId !== row.message.id ||
    !projected.item.attachments?.length
  ) {
    return null;
  }
  const segment = storedThreadSegment(thread.threadId);
  if (!segment) return null;
  const files = new Map<string, FileReceipt>();
  for (const file of projected.item.attachments) {
    if (
      !isFileAttachment(file) ||
      file.id !== file.id.trim() ||
      !Number.isSafeInteger(file.sizeBytes) ||
      file.sizeBytes <= 0 ||
      files.has(file.id)
    ) continue;
    const stored = STORED_FILE_RECEIPT_ID.exec(file.id);
    if (stored?.[1]?.toLowerCase() !== segment) continue;
    const mimeType = file.mimeType.split(";", 1)[0]?.trim().toLowerCase();
    const kind = stored[2]?.toLowerCase();
    if (kind === "pdf" && mimeType === "application/pdf" && filePreviewKind(file) === "pdf") {
      files.set(file.id, { file, kind });
    } else if (
      kind === "md" && mimeType === "text/markdown" && filePreviewKind(file) === "markdown"
    ) {
      files.set(file.id, { file, kind });
    }
  }
  if (files.size === 0) return null;
  return {
    environmentId: thread.environmentId,
    files: [...files.values()],
    onPreview: ctx.onFileOpen,
    onDownload: ctx.onFileDownload,
  };
}

function FileReceiptEmptyFallback({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  // Mounts only for a terminal empty reply with at least one eligible receipt.
  // Match the actual receipt list's read scope; denied/unknown keeps fallback.
  return useEnvironmentScope(environmentId, AuthOrchestrationReadScope) ? null : children;
}

function OwnedFileReceipts({ environmentId, files, onPreview, onDownload }: FileReceipts) {
  const canReadAttachments = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const gt = useGT();
  const messages = useMessages();
  const locale = useFormattingLocale();
  if (!canReadAttachments) return null;
  return (
    <ul aria-label={gt`Files`} className="my-2 grid max-w-sm list-none gap-1.5 p-0">
      {files.map(({ file, kind }) => (
        <li
          key={file.id}
          data-nish-assistant-pdf={kind === "pdf" ? "" : undefined}
          data-nish-assistant-markdown={kind === "md" ? "" : undefined}
          className="flex min-w-0 items-center gap-1 rounded-xl border border-border/60 bg-[var(--nish-surface)] px-1.5 py-0.5"
        >
          <button
            type="button"
            aria-label={gt`Preview ${{ label: file.name }}`}
            onClick={() => onPreview(file)}
            className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-start focus-visible:outline-2 focus-visible:outline-ring"
          >
            <FileTextIcon
              aria-hidden="true"
              className={cn(
                "size-[18px] shrink-0",
                kind === "pdf" ? "text-rose-700 dark:text-rose-300" : "text-blue-700 dark:text-blue-300",
              )}
            />
            <span className="min-w-0">
              <bdi className="block truncate text-sm font-medium text-foreground">{file.name}</bdi>
              <span className="block text-xs text-muted-foreground tabular-nums">
                <bdi dir="ltr">{kind === "pdf" ? "PDF" : "MD"}</bdi> ·{" "}
                <bdi dir="auto">{formatAttachmentSize(file.sizeBytes, messages, locale)}</bdi>
              </span>
            </span>
          </button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={gt`Download ${{ label: file.name }}`}
            onClick={() => onDownload(file)}
            className="size-11 shrink-0"
          >
            <DownloadIcon aria-hidden="true" className="size-[17px]" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Text an agent sent with `send_to_user`, shown as its own words. */
export function SentMessageTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "sent-message" }>;
}) {
  const ctx = use(TimelineRowCtx);

  return (
    <div className="min-w-0 px-1 py-0.5">
      <MessageAuthorHeading>T3 Code</MessageAuthorHeading>
      {/* Sent messages have no message id; citations name their turn item instead. */}
      <AssistantCitationSource
        messageId={MessageId.make(row.id)}
        {...(ctx.threadRef ? { threadRef: ctx.threadRef } : {})}
        itemKey={row.id}
        request={ctx.citationRequest}
        listRef={ctx.listRef}
      >
        <ChatMarkdown
          text={row.text}
          previewMarkdownFences
          cwd={ctx.markdownCwd}
          threadRef={ctx.threadRef ?? undefined}
          lineBreaks={shouldPreserveAssistantLineBreaks(row.text)}
          skills={ctx.skills}
          headingLevelOffset={MESSAGE_HEADING_LEVEL}
          onUseArtifactTemplate={ctx.onUseArtifactTemplate}
          onRunShellCommand={ctx.onRunShellCommand}
          onImageExpand={ctx.onImageExpand}
        />
      </AssistantCitationSource>
    </div>
  );
}

function AssistantForkButton({
  projectedItem,
}: {
  readonly projectedItem: NonNullable<Extract<TimelineRow, { kind: "message" }>["projectedItem"]>;
}) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const support = useV2ItemSupport({
    environmentId: ctx.activeThreadEnvironmentId,
    sourceThreadId: projectedItem.sourceThreadId,
    sourceItemId: projectedItem.sourceItemId,
  });
  const canFork = canForkProjectedAssistantItem({
    projectedItem,
    capabilities: support.providerSession?.capabilities,
  });

  const onForkFromRun = ctx.onForkFromRun;
  if (!canFork || onForkFromRun === undefined || projectedItem.item.runId === null) return null;
  const runId = projectedItem.item.runId;

  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onForkFromRun({ sourceThreadId: projectedItem.sourceThreadId, runId }).finally(
              () => setBusy(false),
            );
          }}
          aria-label={gt`Fork from this response`}
        />
      }
      label={
        <>
          <T>Fork from this response</T>
        </>
      }
    >
      <GitForkIcon className={cn("size-3", busy && "motion-safe:animate-pulse")} />
    </SharedTooltipTrigger>
  );
}

export function AssistantMetaTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "assistant-meta" }>;
}) {
  return (
    <div className="px-1">
      <AssistantMessageMeta
        className="mt-0.5"
        projectedItem={row.projectedItem}
        message={row.message}
        showCopyButton={row.showAssistantCopyButton}
        copyStreaming={row.assistantCopyStreaming}
        copyText={row.assistantCopyText}
        alwaysVisible
      />
    </div>
  );
}

function AssistantMessageMeta({
  className,
  projectedItem,
  message,
  showCopyButton,
  copyStreaming,
  copyText,
  alwaysVisible = false,
}: {
  className?: string;
  projectedItem?: Extract<TimelineRow, { kind: "message" }>["projectedItem"];
  message: ChatMessage;
  showCopyButton: boolean;
  copyStreaming: boolean;
  copyText: string | undefined;
  alwaysVisible?: boolean;
}) {
  const ctx = use(TimelineRowCtx);
  const m = useMessages();

  return (
    <div
      className={cn(
        "flex items-center gap-2 text-xs tabular-nums transition-opacity duration-200",
        alwaysVisible
          ? "opacity-100"
          : "opacity-0 pointer-coarse:opacity-100 focus-within:opacity-100 group-hover/assistant:opacity-100",
        className,
      )}
    >
      {projectedItem && projectedItem.item.status !== "completed" ? (
        <AssistantStatusBadge status={projectedItem.item.status} />
      ) : null}
      <AssistantCopyButton
        message={message}
        showCopyButton={showCopyButton}
        streaming={copyStreaming}
        reply={copyText}
      />
      {projectedItem?.item.type === "assistant_message" ? (
        <AssistantForkButton projectedItem={projectedItem} />
      ) : null}
      {!message.streaming && projectedItem ? (
        <AssistantReplyButton message={message} itemId={projectedItem.sourceItemId} />
      ) : null}
      {!copyStreaming && message.text?.trim() && (
        <ReadAloudButton id={`${ctx.routeThreadKey}:${message.id}`} text={message.text} />
      )}
      {!message.streaming && (
        <SharedTooltipTrigger
          render={<p className="text-muted-foreground text-xs tabular-nums" />}
          label={formatChatTimestampTooltip(message.updatedAt, ctx.timestampFormat, m)}
        >
          {formatDayAwareTimestamp(message.updatedAt, ctx.timestampFormat, undefined, undefined, m)}
        </SharedTooltipTrigger>
      )}
    </div>
  );
}

function AssistantReplyButton({ message, itemId }: { message: ChatMessage; itemId: TurnItemId }) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const { threadRef, onReplyToResponse } = ctx;
  if (!threadRef || !onReplyToResponse || !message.text.trim()) return null;

  const reply = () => {
    // The meta row can sit below trailing tool rows, so the message may be virtualized away.
    const source = [
      ...document.querySelectorAll<HTMLElement>("[data-assistant-citation-source]"),
    ].find(
      (element) =>
        element.dataset.assistantCitationSource === message.id &&
        element.dataset.assistantCitationThread === threadRef.threadId &&
        element.dataset.assistantCitationEnvironment === threadRef.environmentId,
    );
    const opening = captureAssistantMessageOpening(source ?? null, message.text);
    if (!opening) return;
    onReplyToResponse(
      responseContextRecord({
        citation: { version: 1, ...threadRef, messageId: message.id, ...opening },
        itemId,
        subagents: readResponseSubagents(threadRef, itemId),
      }),
    );
  };

  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          onClick={reply}
          aria-label={gt`Reply to this response`}
        />
      }
      label={
        <>
          <T>Reply to this response</T>
        </>
      }
    >
      <ReplyIcon className="size-3" />
    </SharedTooltipTrigger>
  );
}

function AssistantStatusBadge({ status }: { status: string }) {
  return (
    <span className="rounded-full border border-border/70 px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
      {status}
    </span>
  );
}

function AssistantCopyButton({
  message,
  showCopyButton,
  streaming,
  reply,
}: {
  message: ChatMessage;
  showCopyButton: boolean;
  streaming: boolean;
  reply: string | undefined;
}) {
  const assistantCopyState = resolveAssistantMessageCopyState({
    text: reply ?? message.text ?? null,
    showCopyButton,
    streaming,
  });

  if (!assistantCopyState.visible) {
    return null;
  }

  return <MessageCopyButton text={assistantCopyState.text ?? ""} variant="ghost" />;
}

export function ProposedPlanTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "proposed-plan" }>;
}) {
  const ctx = use(TimelineRowCtx);

  return (
    <div className="min-w-0 px-1 py-0.5">
      <ProposedPlanCard
        planMarkdown={row.proposedPlan.planMarkdown}
        environmentId={ctx.activeThreadEnvironmentId}
        threadRef={ctx.threadRef ?? undefined}
        cwd={ctx.markdownCwd}
        workspaceRoot={ctx.workspaceRoot}
        findActive={ctx.findActive}
        citationSource={{
          messageId: MessageId.make(row.id),
          ...(ctx.threadRef ? { threadRef: ctx.threadRef } : {}),
          itemKey: row.id,
          request: ctx.citationRequest,
          listRef: ctx.listRef,
        }}
      />
    </div>
  );
}

export function HtmlRenderTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "html-render" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const { onAppFullscreenChange } = ctx;
  const onFullscreenChange = (fullscreen: boolean) => onAppFullscreenChange(row.id, fullscreen);

  if (ctx.renderHtmlRender) {
    return <div className="min-w-0 px-1">{ctx.renderHtmlRender(row)}</div>;
  }
  return (
    <div className="html-preview-lane min-w-0 px-1">
      <HtmlRenderFrame
        key={row.htmlRender.attachmentId}
        environmentId={ctx.activeThreadEnvironmentId}
        htmlRender={row.htmlRender}
        threadRef={ctx.threadRef ?? undefined}
        onFullscreenChange={onFullscreenChange}
      />
    </div>
  );
}

export function McpAppTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "mcp-app" }> }) {
  const ctx = use(TimelineRowCtx);
  const { awaitingUser } = use(TimelineRowActivityCtx);

  return (
    <div className="min-w-0 px-1">
      <McpAppFrame
        key={row.mcpApp.attachmentId}
        environmentId={ctx.activeThreadEnvironmentId}
        threadId={row.sourceThreadId}
        conversationThreadId={ctx.threadRef?.threadId ?? row.sourceThreadId}
        itemId={row.itemId}
        revision={row.revision}
        app={row.mcpApp}
        onSendMessage={ctx.onSendAppMessage}
        awaitingUser={awaitingUser}
        onFullscreenChange={(fullscreen) => ctx.onAppFullscreenChange(row.id, fullscreen)}
      />
    </div>
  );
}
