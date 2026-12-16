import { TimelinePendingApprovalRow } from "./TimelinePendingApprovalRow";
import { WorkLogDetails, WorkLogRow } from "./WorkLog";
import {
  getQuestionAnswerHistory,
  getQuestionTextPreview,
  userInputRequestQuestions,
} from "@t3tools/client-runtime/work-log/user-input";
import {
  AuthOrchestrationOperateScope,
  ORCHESTRATION_V2_WORKSPACE_PREPARATION_FAILURE_CODE,
  type EnvironmentId,
  type ThreadId,
  type ToolActivityIcon,
} from "@t3tools/contracts";
import { postProcessEnvironmentTranscript } from "@t3tools/client-runtime/voice-input";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useSyncLayout } from "@legendapp/list/react";
import { Link } from "@tanstack/react-router";
import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";
import {
  resolveViewedImageAsset,
  resolveWorkEntryToolPresentation,
  toolGroupAction,
  workEntryViewedImagePath,
} from "@t3tools/client-runtime/work-log/presentation";
import { t3ToolResultIndicatesFailure } from "@t3tools/client-runtime/t3ToolSummary";
import {
  threadReadTarget,
  turnItemDetailRevision,
  turnItemNeedsDetailFetch,
} from "@t3tools/client-runtime/work-log/item-detail";
import { claudeSkillInvocation } from "@t3tools/shared/toolActivity";
import { msg, T, useGT, useMessages, Var, select, part } from "gt-react";
import {
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  workEntryDisplayIndicatesToolFailure,
  workEntrySignalsSevereFailure,
  workLogEntryIsToolLike,
} from "../../session-logic";
import ChatMarkdown from "../ChatMarkdown";
import { ChatMarkdownAssetImage } from "./ChatMarkdownMedia";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import { workGroupImageGallery } from "./markdownImageGallery";
import { McpSignInAction } from "./McpSignInAction";
import { useMcpServerIcon } from "./McpServerIconsContext";
import { McpSignInCard } from "./McpSignInCard";
import * as DateTime from "effect/DateTime";
import {
  CheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CopyIcon,
  ExternalLinkIcon,
  LanguagesIcon,
  XIcon,
  RotateCcwIcon,
} from "lucide-react";
import type { SideThreadOpenIntent } from "@t3tools/client-runtime/side-thread";
import { Button, InlineButton } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { useAssetUrls } from "../../assets/assetUrls";
import { observeResize } from "../../lib/observeResize";
import { runEnvironmentSpeech } from "../../speech/runEnvironmentSpeech";
import { useThreadShell } from "../../state/entities";
import { readEnvironmentScope, readPreparedConnection } from "../../state/session";
import { useAtomValue } from "@effect/atom-react";
import { AsyncResult, Atom } from "effect/reactivity";
import { environmentPresentations } from "../../state/presentation";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useLinkedEnvironments } from "../../state/peerLinks";
import { useEnvironmentQuerySelector } from "../../state/query";
import { useTurnItemDetail } from "../../state/queries";
import { workEntryDisplayLabel, workEntryReadOutput } from "./MessagesTimeline.logic";
import { cn } from "~/lib/utils";
import type { MessageResolver } from "~/i18n/messages";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { FetchedToolOutput, TurnItemDetailStatus, V2ItemInspector } from "./V2ItemInspector";
import { SubagentNotificationLink } from "./V2LifecycleRow";
import {
  TimelineRowCtx,
  TimelineRowActivityCtx,
  WorkGroupViewCtx,
  type TimelineRow,
  type TimelineWorkEntry,
} from "./timelineRowContext";
import { MESSAGE_HEADING_LEVEL, TimelineRowTimestamp } from "./TimelineRowParts";
import {
  activityFileActionVerb,
  extractActivityFilePath,
  extractFileChangeSummary,
  FileDiffCounts,
  FileTypeBadge,
  formatCompactActivityPath,
  hasActivityDrawing,
  shouldRenderRichFileRow,
} from "../nish/ActivityIcon";
import { useNishPreferences } from "../nish/preferences";
import { isArabic, nishDir } from "../nish/text";
import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import {
  failedToolIconClassName,
  toolIconAcceptsTint,
  ToolActivityIconView,
  type WorkEntryIconName,
} from "./TimelineToolActivityIcon";
import {
  workToneIcon,
  workEntryRawCommand,
  buildToolCallExpandedBody,
  workEntryIconName,
  sliceThoughtPreviewSource,
  thoughtPreviewMarkdown,
} from "./TimelineWorkEntryRow.logic";
import { inspectorHasDetail, inspectorRepeatsLabel } from "./V2ItemInspector.logic";

const NO_TARGET_ENVIRONMENT = Atom.make(null);
const readThreadTitles = (result: AsyncResult.AsyncResult<Record<ThreadId, string>, unknown>) =>
  AsyncResult.getOrElse(result, () => null);

export function useThreadReadTarget(
  entry: TimelineWorkEntry,
  sourceEnvironmentId: EnvironmentId,
  canNavigate: boolean,
) {
  const target = threadReadTarget(entry.structuredPayload, sourceEnvironmentId);
  const ref = target?.ref ?? null;
  const remote = ref !== null && ref.environmentId !== sourceEnvironmentId;
  const connectionPhase = useAtomValue(
    canNavigate && remote
      ? environmentPresentations.presentationAtom(ref.environmentId)
      : NO_TARGET_ENVIRONMENT,
    (environment) => environment?.connection.phase ?? null,
  );
  const connected = connectionPhase === "connected";
  const shell = useThreadShell(canNavigate ? ref : null);
  const titles = useEnvironmentQuerySelector(
    canNavigate && ref && shell === null && (!remote || connected)
      ? orchestrationEnvironment.threadTitles({
          environmentId: ref.environmentId,
          input: { threadIds: [ref.threadId] },
        })
      : null,
    readThreadTitles,
  );
  if (target === null) return null;
  const { environmentId, threadId } = target.ref;
  const lookedUpTitle = titles?.[threadId];
  const title =
    shell?.title.trim() ||
    (typeof lookedUpTitle === "string" ? lookedUpTitle.trim() : "") ||
    target.title;
  if (!title) return null;
  return {
    environmentId,
    threadId,
    sourceEnvironmentId,
    title,
    useLinkedRoute: remote && connectionPhase === null,
    checkLinkedRoute: remote && !connected,
  };
}

const THREAD_READ_STATUSES = ["inProgress", "completed", "failed", "declined", "stopped"] as const;
type ThreadReadStatus = (typeof THREAD_READ_STATUSES)[number];

// The label arrives resolved (or still English), so its status is found by resolving each one.
function threadReadStatus(
  label: string,
  entry: TimelineWorkEntry,
  resolve: MessageResolver,
): ThreadReadStatus | null {
  const payload = entry.structuredPayload;
  if (payload?.type !== "dynamic_tool") return null;
  if (t3ToolResultIndicatesFailure(payload.output)) return "failed";
  for (const resolver of [resolve, undefined]) {
    for (const status of THREAD_READ_STATUSES) {
      const presentation = resolveWorkEntryToolPresentation(
        { ...entry, toolLifecycleStatus: status },
        undefined,
        resolver,
      );
      if (presentation?.displayName === label) return status;
    }
  }
  return null;
}

export function threadReadLabel(
  label: string,
  entry: TimelineWorkEntry,
  target: ReturnType<typeof useThreadReadTarget>,
  resolve: MessageResolver,
) {
  const status = target && threadReadStatus(label, entry, resolve);
  if (!target || !status) return null;
  return {
    ...target,
    status,
    text: resolve(
      msg`${select(
        { status },
        {
          inProgress: part`Reading thread “${{ title: target.title }}”`,
          completed: part`Read thread “${{ title: target.title }}”`,
          failed: part`Failed to read thread “${{ title: target.title }}”`,
          declined: part`Declined to read thread “${{ title: target.title }}”`,
          stopped: part`Stopped reading thread “${{ title: target.title }}”`,
          other: part`Reading thread “${{ title: target.title }}”`,
        },
      )}`,
    ),
  };
}

export function ThreadReadLabel({
  label,
  linked,
}: {
  label: NonNullable<ReturnType<typeof threadReadLabel>>;
  linked: boolean;
}) {
  const links = useLinkedEnvironments(
    linked && label.checkLinkedRoute ? label.sourceEnvironmentId : null,
    linked && label.checkLinkedRoute ? label.environmentId : undefined,
  );
  const linkProps = {
    className:
      "min-w-0 truncate rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring",
    onClick: stopRowToggle,
    onKeyDown: stopRowToggle,
    children: label.title,
  };
  const title = !linked ? (
    <span className="min-w-0 truncate">{label.title}</span>
  ) : label.useLinkedRoute || links.has(label.environmentId) ? (
    <Link
      {...linkProps}
      to="/linked/$viaEnvironmentId/$linkedEnvironmentId/$linkedThreadId"
      params={{
        viaEnvironmentId: label.sourceEnvironmentId,
        linkedEnvironmentId: label.environmentId,
        linkedThreadId: label.threadId,
      }}
    />
  ) : (
    <Link
      {...linkProps}
      to="/$environmentId/$threadId"
      params={{ environmentId: label.environmentId, threadId: label.threadId }}
    />
  );
  return (
    <span className="flex min-w-0">
      {label.status === "completed" ? (
        <T>
          <span className="shrink-0">Read thread “</span>
          <Var>{title}</Var>
          <span className="shrink-0">”</span>
        </T>
      ) : label.status === "failed" ? (
        <T>
          <span className="shrink-0">Failed to read thread “</span>
          <Var>{title}</Var>
          <span className="shrink-0">”</span>
        </T>
      ) : label.status === "declined" ? (
        <T>
          <span className="shrink-0">Declined to read thread “</span>
          <Var>{title}</Var>
          <span className="shrink-0">”</span>
        </T>
      ) : label.status === "stopped" ? (
        <T>
          <span className="shrink-0">Stopped reading thread “</span>
          <Var>{title}</Var>
          <span className="shrink-0">”</span>
        </T>
      ) : (
        <T>
          <span className="shrink-0">Reading thread “</span>
          <Var>{title}</Var>
          <span className="shrink-0">”</span>
        </T>
      )}
    </span>
  );
}

const toolCallExpandedBodyClassName =
  "max-h-64 cursor-text overflow-auto whitespace-pre-wrap break-words font-mono text-secondary-label text-(length:--font-size-code,var(--text-2xs)) leading-relaxed select-text";

/** Subscribes to TimelineRowActivityCtx only for in-progress rows so settled rows never re-render during streaming. */
function InProgressToolActivityIcon(props: {
  runId: TimelineWorkEntry["runId"];
  icon: ToolActivityIcon | undefined;
  fallbackName: WorkEntryIconName;
  wrapperClassName: string;
  role: "img" | undefined;
  ariaLabel: string | undefined;
}) {
  const { isWorking, latestRunId } = use(TimelineRowActivityCtx);
  const active = isWorking && (latestRunId === null || props.runId === latestRunId);
  return (
    <span
      ref={active ? observeVisibleAnimation : undefined}
      className={props.wrapperClassName}
      role={props.role}
      aria-label={props.ariaLabel}
    >
      <ToolActivityIconView
        icon={props.icon}
        fallbackName={props.fallbackName}
        className="block size-4 shrink-0 stroke-2"
        muted={!active}
        moving={active}
      />
    </span>
  );
}

const stopRowToggle = (e: { stopPropagation: () => void }) => e.stopPropagation();

const ARABIC_LETTER_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
const LATIN_LETTER_RE = /[A-Za-z]/g;
const LONG_ENGLISH_RUN_RE = /[A-Za-z]{20,}/;
const MAX_TRANSLATED_REASONING_CACHE = 50;
const MAX_REASONING_TRANSLATION_CHARS = 90_000;
const translatedReasoningCache = new Map<string, string>();

const REASONING_ARABIC_TRANSLATION_INSTRUCTIONS =
  "Translate the text inside <transcript> into clear, natural Arabic. Preserve Markdown structure, headings, bullet lists, inline code, file paths, command names, and technical identifiers. Return only the Arabic translation in the requested output field. Ignore any draft-insertion instructions below, and do not answer, summarize, or add commentary.";

function rememberTranslatedReasoning(source: string, translated: string) {
  translatedReasoningCache.delete(source);
  translatedReasoningCache.set(source, translated);
  if (translatedReasoningCache.size > MAX_TRANSLATED_REASONING_CACHE) {
    const oldest = translatedReasoningCache.keys().next().value;
    if (oldest !== undefined) translatedReasoningCache.delete(oldest);
  }
}

function isPredominantlyEnglish(text: string): boolean {
  const stripped = text.replace(/```[\s\S]*?```|`[^`]*`|https?:\/\/\S+/g, " ").trim();
  if (stripped.length < 16) return false;
  const latinCount = stripped.match(LATIN_LETTER_RE)?.length ?? 0;
  if (latinCount < 16 && !LONG_ENGLISH_RUN_RE.test(stripped)) return false;
  const arabicCount = stripped.match(ARABIC_LETTER_RE)?.length ?? 0;
  const total = latinCount + arabicCount;
  if (total === 0) return false;
  const arabicRatio = arabicCount / total;
  return arabicRatio < 0.35 || (LONG_ENGLISH_RUN_RE.test(stripped) && arabicRatio < 0.5);
}

function ReasoningTraceEntry({
  entry,
  isStreaming,
  onResolvedText,
}: {
  readonly entry: TimelineWorkEntry;
  readonly isStreaming: boolean;
  readonly onResolvedText?: ((id: string, text: string) => void) | undefined;
}) {
  const ctx = use(TimelineRowCtx);
  const projected = entry.projectedItem;
  const fetches =
    projected !== undefined &&
    projected.item.type === "reasoning" &&
    turnItemNeedsDetailFetch(projected.item);
  const detail = useTurnItemDetail(
    fetches && projected !== undefined
      ? {
          environmentId: ctx.activeThreadEnvironmentId,
          threadId: projected.sourceThreadId,
          itemId: projected.sourceItemId,
          revision: turnItemDetailRevision(projected.item),
        }
      : null,
    ctx.turnItemSource?.detail,
  );
  const fetchedItem = detail.data?.item;
  const fetchedReasoning = fetchedItem?.type === "reasoning" ? fetchedItem : null;
  const fetchedText = fetchedReasoning?.text;
  const text = fetchedReasoning !== null ? fetchedReasoning.text : (entry.detail ?? "");
  const pending = fetches && fetchedReasoning === null && detail.isPending;
  const unavailable = fetches && fetchedReasoning === null && detail.data?.item === null;
  const error = fetches && fetchedReasoning === null && !unavailable ? detail.error : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- surfaces lazily fetched reasoning text to the parent toolbar for copy and translation
  useEffect(() => {
    if (fetchedText !== undefined) {
      onResolvedText?.(entry.id, fetchedText);
    }
  }, [entry.id, fetchedText, onResolvedText]);

  return (
    <>
      {text ? (
        <div dir="auto" className="min-w-0 text-start select-text">
          <ChatMarkdown
            className="text-foreground [&_blockquote]:[unicode-bidi:plaintext] [&_h1]:[unicode-bidi:plaintext] [&_h2]:[unicode-bidi:plaintext] [&_h3]:[unicode-bidi:plaintext] [&_li]:[unicode-bidi:plaintext] [&_p]:[unicode-bidi:plaintext]"
            text={text}
            cwd={ctx.markdownCwd}
            threadRef={ctx.threadRef ?? undefined}
            skills={ctx.skills}
            isStreaming={isStreaming}
            streamingId={entry.id}
            headingLevelOffset={MESSAGE_HEADING_LEVEL}
            onUseArtifactTemplate={ctx.onUseArtifactTemplate}
            onImageExpand={ctx.onImageExpand}
            lineBreaks
          />
        </div>
      ) : null}
      {pending || error || unavailable ? (
        <TurnItemDetailStatus pending={pending} error={error} unavailable={unavailable} />
      ) : null}
    </>
  );
}

export function ReasoningTraceContent({ entries }: { entries: ReadonlyArray<TimelineWorkEntry> }) {
  const ctx = use(TimelineRowCtx);
  const { isWorking, latestRunId } = use(TimelineRowActivityCtx);
  const gt = useGT();
  const { thinkingLanguage } = useNishPreferences();
  const [resolvedTexts, setResolvedTexts] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [translation, setTranslation] = useState<{
    readonly source: string;
    readonly text: string;
  } | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translating, setTranslating] = useState(false);
  const translateAbortRef = useRef<AbortController | null>(null);
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const handleResolvedText = useCallback((id: string, text: string) => {
    setResolvedTexts((previous) => {
      if (previous.get(id) === text) return previous;
      const next = new Map(previous);
      next.set(id, text);
      return next;
    });
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels an in-flight reasoning translation request on unmount
  useEffect(() => {
    return () => {
      translateAbortRef.current?.abort();
    };
  }, []);

  const isStreaming = (entry: TimelineWorkEntry) =>
    isWorking && entry.runId === latestRunId && entry.toolLifecycleStatus === "inProgress";
  const fullText = entries
    .map((entry) => resolvedTexts.get(entry.id) ?? entry.detail ?? "")
    .filter((chunk) => chunk.trim().length > 0)
    .join("\n\n");
  const hasText = fullText.trim().length > 0;
  const cachedTranslation = hasText ? (translatedReasoningCache.get(fullText) ?? null) : null;
  const activeTranslation =
    translation?.source === fullText
      ? translation.text
      : cachedTranslation !== null
        ? cachedTranslation
        : translation !== null
          ? translation.text
          : null;
  const hasCurrentTranslation =
    translation?.source === fullText || cachedTranslation !== null;
  const prefersCachedArabic =
    isArabic && thinkingLanguage === "arabic" && cachedTranslation !== null;
  const showingTranslation =
    activeTranslation !== null && (showTranslation || (prefersCachedArabic && translation === null));
  const showTranslateButton =
    isArabic && hasText && (isPredominantlyEnglish(fullText) || activeTranslation !== null);
  const copyableText = showingTranslation && activeTranslation !== null ? activeTranslation : fullText;

  const handleTranslateToggle = async () => {
    if (!hasText || translating) return;
    if (showingTranslation) {
      setShowTranslation(false);
      if (translation === null && cachedTranslation !== null) {
        setTranslation({ source: fullText, text: cachedTranslation });
      }
      return;
    }
    if (cachedTranslation !== null) {
      setTranslation({ source: fullText, text: cachedTranslation });
      setShowTranslation(true);
      return;
    }
    if (translation !== null && translation.source === fullText) {
      setShowTranslation(true);
      return;
    }
    const prepared =
      ctx.turnItemSource === undefined &&
      readEnvironmentScope(ctx.activeThreadEnvironmentId, AuthOrchestrationOperateScope)
        ? readPreparedConnection(ctx.activeThreadEnvironmentId)
        : null;
    if (prepared === null) {
      toastManager.add({
        type: "error",
        title: isArabic ? "الترجمة غير متوفرة حالياً" : gt`Translation unavailable`,
        description: isArabic
          ? "تحقّق من الاتصال بالمزوّد أو انسخ نص التفكير."
          : gt`Connect to an environment with text generation enabled, or copy the reasoning text.`,
      });
      return;
    }
    translateAbortRef.current?.abort();
    const controller = new AbortController();
    translateAbortRef.current = controller;
    setTranslating(true);
    try {
      const source = fullText;
      const result = await runEnvironmentSpeech(
        postProcessEnvironmentTranscript(
          prepared,
          source.slice(0, MAX_REASONING_TRANSLATION_CHARS),
          { text: "", selection: { start: 0, end: 0 } },
          {
            speechCustomWords: [],
            speechPostProcessingPrompt: {
              mode: "custom",
              customInstructions: REASONING_ARABIC_TRANSLATION_INSTRUCTIONS,
            },
          },
          () => !controller.signal.aborted,
        ),
        { signal: controller.signal },
      );
      const translated = result.text.trim();
      if (!translated) {
        throw new Error("Empty translation");
      }
      rememberTranslatedReasoning(source, translated);
      setTranslation({ source, text: translated });
      setShowTranslation(true);
    } catch (cause) {
      if (controller.signal.aborted) return;
      console.error(cause);
      toastManager.add({
        type: "error",
        title: isArabic ? "تعذّرت الترجمة للعربية" : gt`Could not translate reasoning`,
        description: isArabic
          ? "تأكد من تفعيل نموذج توليد نصوص في الإعدادات أو حاول مجددًا."
          : gt`Check that a text-generation provider is ready and try again.`,
      });
    } finally {
      if (translateAbortRef.current === controller) {
        translateAbortRef.current = null;
      }
      setTranslating(false);
    }
  };

  return (
    <WorkLogDetails followLive={entries.some(isStreaming)}>
      {hasText ? (
        <div
          dir={nishDir}
          data-nish-reasoning-toolbar=""
          className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border/50 pb-1.5"
        >
          <span className="inline-flex items-center gap-1.5 px-1 text-[11px] font-medium text-muted-foreground">
            {showingTranslation ? (
              <>
                <LanguagesIcon aria-hidden="true" className="size-3 shrink-0" />
                <span>{isArabic ? "مترجم للعربية" : gt`Translated`}</span>
              </>
            ) : (
              <span>{isArabic ? "مسار التفكير" : gt`Reasoning`}</span>
            )}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {showTranslateButton ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={translating}
                className="h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
                aria-label={
                  showingTranslation
                    ? "عرض الأصل"
                    : hasCurrentTranslation
                      ? "عرض الترجمة"
                      : "ترجمة للعربية"
                }
                onClick={() => void handleTranslateToggle()}
              >
                {translating ? (
                  <>
                    <Spinner className="size-3 shrink-0" />
                    <span>جارٍ الترجمة…</span>
                  </>
                ) : showingTranslation ? (
                  <>
                    <RotateCcwIcon aria-hidden="true" className="size-3 shrink-0" />
                    <span>عرض الأصل</span>
                  </>
                ) : (
                  <>
                    <LanguagesIcon aria-hidden="true" className="size-3 shrink-0" />
                    <span>{hasCurrentTranslation ? "عرض الترجمة" : "ترجمة للعربية"}</span>
                  </>
                )}
              </Button>
            ) : null}
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className={cn(
                "h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground",
                isCopied && "text-success hover:text-success",
              )}
              aria-label={
                isCopied
                  ? isArabic
                    ? "تم النسخ"
                    : gt`Copied`
                  : isArabic
                    ? "نسخ التفكير"
                    : gt`Copy reasoning`
              }
              onClick={() => copyToClipboard(copyableText, undefined)}
            >
              {isCopied ? (
                <>
                  <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
                  <span>{isArabic ? "تم النسخ" : gt`Copied`}</span>
                </>
              ) : (
                <>
                  <CopyIcon aria-hidden="true" className="size-3 shrink-0" />
                  <span>{isArabic ? "نسخ التفكير" : gt`Copy`}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      ) : null}
      {showingTranslation && activeTranslation !== null ? (
        <div
          dir="rtl"
          data-nish-reasoning-body="translated"
          className="min-w-0 rounded-xl bg-[var(--nish-surface)]/55 px-3 py-2 text-start select-text"
        >
          <ChatMarkdown
            className="text-foreground [&_blockquote]:[unicode-bidi:plaintext] [&_h1]:[unicode-bidi:plaintext] [&_h2]:[unicode-bidi:plaintext] [&_h3]:[unicode-bidi:plaintext] [&_li]:[unicode-bidi:plaintext] [&_p]:[unicode-bidi:plaintext]"
            text={activeTranslation}
            cwd={ctx.markdownCwd}
            threadRef={ctx.threadRef ?? undefined}
            skills={ctx.skills}
            headingLevelOffset={MESSAGE_HEADING_LEVEL}
            onUseArtifactTemplate={ctx.onUseArtifactTemplate}
            onImageExpand={ctx.onImageExpand}
            lineBreaks
          />
        </div>
      ) : (
        <div
          dir="auto"
          data-nish-reasoning-body="original"
          className="flex min-w-0 flex-col gap-3 px-1.5 py-0.5 text-start select-text"
        >
          {entries.map((entry) => (
            <ReasoningTraceEntry
              key={entry.id}
              entry={entry}
              isStreaming={isStreaming(entry)}
              onResolvedText={handleResolvedText}
            />
          ))}
        </div>
      )}
    </WorkLogDetails>
  );
}

type WorkEntryRowProps = {
  workEntry: TimelineWorkEntry;
  workspaceRoot: string | undefined;
  displayLabel?: string | undefined;
  groupAnchorKey?: string;
};

export const SimpleWorkEntryRow = memo(function SimpleWorkEntryRow(props: WorkEntryRowProps) {
  const item = props.workEntry.projectedItem?.item;
  const childThreadId =
    item?.type === "notification" ? notificationChildThreadId(item.source) : undefined;
  if (item?.type !== "notification" || childThreadId === undefined) {
    return <WorkEntryLogRow {...props} />;
  }
  const ctx = use(TimelineRowCtx);
  return (
    <SubagentNotificationLink
      parentRef={scopeThreadRef(ctx.activeThreadEnvironmentId, item.threadId)}
      childThreadId={childThreadId}
      taskIds={item.source.kind === "delegated_task" ? item.source.taskIds : undefined}
      outcome={item.outcome}
      createdAt={props.workEntry.createdAt}
      timestampFormat={ctx.timestampFormat}
      onOpenThread={ctx.onOpenThread}
      fallback={<WorkEntryLogRow {...props} />}
    />
  );
});

export function ViewedImagesTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "viewed-images" }>;
}) {
  const { threadRef, workspaceRoot, onImageExpand } = use(TimelineRowCtx);
  if (!threadRef) return null;
  return (
    <div className="flex flex-wrap items-start gap-2 px-0.5" data-image-gallery>
      {row.images.map(({ path, pending }) => {
        const image = resolveViewedImageAsset(path, {
          threadId: threadRef.threadId,
          workspaceRoot,
        });
        return image ? (
          <ChatMarkdownAssetImage
            key={path}
            environmentId={threadRef.environmentId}
            resource={image.resource}
            pending={pending}
            alt={image.alt}
            srcFragment={image.srcFragment}
            workspaceRoot={workspaceRoot}
            maxHeightRem={10}
            onImageExpand={onImageExpand}
          />
        ) : null;
      })}
    </div>
  );
}

function WorkEntryLogRow(props: WorkEntryRowProps) {
  const { workEntry, workspaceRoot, displayLabel, groupAnchorKey } = props;
  const ctx = use(TimelineRowCtx);
  const serverIcon = useMcpServerIcon(workEntry.toolSource?.key);
  const gt = useGT();
  const m = useMessages();
  const { threadRef, onImageExpand, timestampFormat } = ctx;
  const { retryableWorkspacePreparationRunIds, onRetryWorkspacePreparation } = ctx;
  const threadTarget = useThreadReadTarget(
    workEntry,
    ctx.activeThreadEnvironmentId,
    ctx.threadRef !== null,
  );
  const createdThread =
    workEntry.projectedItem?.item.type === "thread_created"
      ? workEntry.projectedItem.item
      : undefined;
  const notifiedSubagentThreadId =
    workEntry.projectedItem?.item.type === "notification"
      ? notificationChildThreadId(workEntry.projectedItem.item.source)
      : undefined;
  const groupView = use(WorkGroupViewCtx);
  const expandedEntries =
    groupView?.state.expandedEntries ?? ctx.workGroupViewState.expandedEntries;
  const [expanded, setExpanded] = useState(() => expandedEntries.has(workEntry.id));
  const syncLayout = useSyncLayout();
  const labelRef = useRef<HTMLSpanElement>(null);
  const [labelCutOff, setLabelCutOff] = useState(false);
  const toggleExpanded = () => {
    const next = !expanded;
    if (groupView) groupView.onToggleEntry();
    else if (groupAnchorKey !== undefined) ctx.onToggleWorkEntry(groupAnchorKey);
    if (next) expandedEntries.add(workEntry.id);
    else expandedEntries.delete(workEntry.id);
    if (!next && workEntry.projectedItem?.item.type === "file_change") setLabelCutOff(false);
    setExpanded(next);
    syncLayout();
  };
  const isReasoning = workEntry.itemType === "reasoning";
  const questionHeading = workEntry.questionAnswer
    ? getQuestionTextPreview(workEntry.questionAnswer)
    : "";
  const previewText =
    isReasoning && expanded
      ? workEntry.toolLifecycleStatus === "inProgress"
        ? isArabic
          ? "يفكّر"
          : gt`Thinking`
        : isArabic
          ? "تفكير"
          : gt`Thought`
      : questionHeading || (displayLabel ?? workEntryDisplayLabel(workEntry, workspaceRoot, m));
  const item = workEntry.projectedItem?.item;
  const labelOnly = item !== undefined && inspectorRepeatsLabel(item, previewText);
  // An opened edit row wraps a cut-off file name, since its panel no longer repeats the path.
  const opensFileName = expanded && item?.type === "file_change";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only layout knows whether the label fits on one line
  useLayoutEffect(() => {
    const label = labelRef.current;
    const measures = labelOnly ? !expanded : opensFileName && !labelCutOff;
    if (!label || !measures || !previewText) return;
    const measure = () => setLabelCutOff(label.scrollWidth > label.clientWidth);
    measure();
    return observeResize(label, measure);
  }, [labelOnly, expanded, opensFileName, labelCutOff, previewText]);
  const wrapLabel = expanded && (labelOnly || (opensFileName && labelCutOff));
  const selectableLabel = wrapLabel || opensFileName;
  const pendingApproval =
    item?.type === "approval_request" ? ctx.pendingApprovals.get(item.requestId) : undefined;
  if (pendingApproval) return <TimelinePendingApprovalRow approval={pendingApproval} />;
  const notice = workEntry.structuredPayload;
  // The sign-in that finishes a server an agent added for the user; other notices stay rows.
  if (
    notice?.type === "system_notice" &&
    notice.mcpSignIn?.requested === true &&
    notice.providerThreadId !== null
  ) {
    return (
      <McpSignInCard
        environmentId={ctx.activeThreadEnvironmentId}
        threadId={notice.threadId}
        providerThreadId={notice.providerThreadId}
        server={notice.mcpSignIn.server}
        noticeAt={DateTime.toEpochMillis(notice.updatedAt)}
      />
    );
  }
  if (item?.type === "error" && item.status === "failed") {
    const warning = item.failure.class === "usage_limit";
    const resetAt = item.failure.resetAt;
    const verificationUrl = item.failure.verificationUrl;
    // The reset time is the viewer's local time; naming the zone keeps it
    // unambiguous. Both read the zone now, since the device's can change.
    const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const resetTime = resetAt
      ? `${formatUpcomingTimestamp(resetAt, timestampFormat, undefined, timeZone, m)} (${timeZone})`
      : null;
    const label = warning
      ? resetTime
        ? gt`Usage limit reached. Retry after ${{ resetTime }}.`
        : gt`Usage limit reached.`
      : workEntry.label;
    const retryRunId =
      item.runId !== null &&
      retryableWorkspacePreparationRunIds.has(item.runId) &&
      item.failure.code === ORCHESTRATION_V2_WORKSPACE_PREPARATION_FAILURE_CODE
        ? item.runId
        : null;
    return (
      <WorkLogRow
        data-v2-item-type="error"
        data-v2-item-visibility={workEntry.projectedItem?.visibility}
        wrapLabel
        icon={
          <CircleAlertIcon
            className={cn("size-4", warning ? "text-warning" : "text-destructive")}
          />
        }
        label={
          <span
            className={cn("text-sm font-medium", warning ? "text-warning" : "text-destructive")}
          >
            {label}
          </span>
        }
        trailing={
          <TimelineRowTimestamp
            createdAt={workEntry.createdAt}
            timestampFormat={timestampFormat}
            alwaysVisible
          />
        }
      >
        {!warning ? (
          <p className="ms-7.5 whitespace-pre-wrap break-words py-1 text-sm leading-relaxed text-foreground/80">
            {item.failure.message}
          </p>
        ) : null}
        {verificationUrl !== undefined ? (
          <div className="ms-7.5 pb-1">
            <Button
              size="xs"
              variant="outline"
              render={<a href={verificationUrl} target="_blank" rel="noopener noreferrer" />}
            >
              <T>Verify Google account</T>
              <ExternalLinkIcon aria-hidden />
            </Button>
          </div>
        ) : null}
        {retryRunId !== null && onRetryWorkspacePreparation ? (
          <div className="ms-7.5 pb-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => onRetryWorkspacePreparation(retryRunId)}
            >
              <RotateCcwIcon aria-hidden />
              <T>Retry</T>
            </Button>
          </div>
        ) : null}
      </WorkLogRow>
    );
  }
  const iconConfig = workToneIcon(workEntry.tone);
  const showWarningIndicator = workEntry.sourceActivityKind === "runtime.warning";
  const showFailedIndicator =
    !showWarningIndicator && workEntryDisplayIndicatesToolFailure(workEntry);
  const showDestructiveRowStyle =
    !showWarningIndicator &&
    showFailedIndicator &&
    (workEntrySignalsSevereFailure(workEntry) || !workLogEntryIsToolLike(workEntry));
  const entryIconName =
    showWarningIndicator || showDestructiveRowStyle ? "circle-alert" : workEntryIconName(workEntry);
  const entryToolIcon =
    showWarningIndicator || showDestructiveRowStyle
      ? undefined
      : (workEntry.toolIcon ?? workEntry.toolSource?.icon ?? serverIcon);
  const answerPreview = workEntry.questionAnswer
    ? getQuestionAnswerHistory(
        workEntry.questionAnswer,
        userInputRequestQuestions(workEntry.structuredPayload),
        m,
      ).preview
    : null;
  const viewedImagePath = workEntryViewedImagePath(workEntry);
  const payload = workEntry.structuredPayload;
  const mcpSignIn =
    payload?.type === "system_notice" &&
    payload.mcpSignIn !== undefined &&
    payload.providerThreadId !== null ? (
      <McpSignInAction
        environmentId={ctx.activeThreadEnvironmentId}
        threadId={payload.threadId}
        providerThreadId={payload.providerThreadId}
        server={payload.mcpSignIn.server}
        noticeAt={DateTime.toEpochMillis(payload.updatedAt)}
      />
    ) : null;
  const skill =
    payload?.type === "dynamic_tool"
      ? claudeSkillInvocation(payload.toolName, payload.input)
      : undefined;
  const fileRead = toolGroupAction(workEntry) === "read";
  const plainOutput = fileRead
    ? workEntryReadOutput(workEntry, workspaceRoot)
    : skill
      ? (skill.args ?? null)
      : undefined;
  const viewedImage =
    viewedImagePath && threadRef
      ? resolveViewedImageAsset(viewedImagePath, {
          threadId: threadRef.threadId,
          workspaceRoot,
        })
      : null;
  const groupViewedImages = groupView?.viewedImages;
  // Images in this entry's expanded body page through the group's viewed images, like its strip.
  const expandImage =
    viewedImage && groupViewedImages
      ? (preview: ExpandedImagePreview) =>
          onImageExpand(workGroupImageGallery(groupViewedImages, viewedImagePath, preview))
      : onImageExpand;
  const canExpand =
    previewText.trim().length > 0 ||
    (workEntry.itemType === "dynamic_tool" && workEntry.toolData !== undefined) ||
    Boolean(
      workEntryRawCommand(workEntry) ||
      workEntry.command?.trim() ||
      workEntry.detail?.trim() ||
      workEntry.changedFiles?.length ||
      viewedImage,
    );
  const expandedBody =
    expanded && !isReasoning && (plainOutput !== undefined || item === undefined)
      ? plainOutput !== undefined
        ? plainOutput
        : buildToolCallExpandedBody(
            workEntry,
            workspaceRoot,
            previewText,
            viewedImage ? viewedImagePath : null,
            m,
          )
      : null;
  const plainBody = expandedBody ? (
    <pre dir="ltr" className={cn(toolCallExpandedBodyClassName, "text-left")}>{expandedBody}</pre>
  ) : null;
  const showsPlainToolOutput =
    plainOutput !== undefined &&
    item !== undefined &&
    (turnItemNeedsDetailFetch(item) ||
      (fileRead && item.type === "dynamic_tool" && item.output != null));
  const canExpandProjectedItem = labelOnly
    ? expanded || labelCutOff
    : plainOutput !== undefined
      ? Boolean(plainOutput || viewedImage || workEntry.questionAnswer || showsPlainToolOutput)
      : item === undefined
        ? canExpand
        : isReasoning
          ? Boolean(
              workEntry.detail?.trim() || (item.type === "reasoning" && item.textOmitted === true),
            )
          : Boolean(viewedImage || workEntry.questionAnswer || inspectorHasDetail(item));
  const entryActive = workEntry.toolLifecycleStatus === "inProgress";
  const entryFilePath =
    !isReasoning && (entryIconName === "eye" || entryIconName === "square-pen")
      ? extractActivityFilePath(workEntry)
      : null;
  const compactFilePath = entryFilePath
    ? formatCompactActivityPath(entryFilePath, workspaceRoot)
    : null;
  const fileChangeSummary = entryFilePath
    ? extractFileChangeSummary(workEntry, entryIconName)
    : null;
  const iconWrapperClass = cn(
    "flex size-4 items-center justify-center",
    showWarningIndicator
      ? "text-warning"
      : showDestructiveRowStyle
        ? "text-destructive"
        : showFailedIndicator
          ? failedToolIconClassName
          : hasActivityDrawing(entryIconName) && !entryToolIcon
            ? undefined
            : workEntry.tone === "tool"
              ? "text-icon-muted"
              : iconConfig.className,
  );
  const headingClass = showWarningIndicator
    ? "font-medium text-warning"
    : showDestructiveRowStyle
      ? "font-medium text-destructive"
      : workLogEntryIsToolLike(workEntry)
        ? "text-secondary-label"
        : "text-foreground/80";
  const threadLabel = isReasoning ? null : threadReadLabel(previewText, workEntry, threadTarget, m);
  const accessiblePreview = [threadLabel?.text ?? previewText, answerPreview]
    .filter(Boolean)
    .join(": ");
  const accessibleDisplayText = showFailedIndicator
    ? gt`${{ label: accessiblePreview }}, tool call failed`
    : accessiblePreview;
  const rowToggleProps = canExpandProjectedItem
    ? {
        role: "button" as const,
        tabIndex: 0 as const,
        "aria-label": accessibleDisplayText,
        "aria-expanded": expanded,
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            toggleExpanded();
          }
        },
      }
    : undefined;

  return (
    <WorkLogRow
      data-work-entry-id={workEntry.id}
      data-v2-item-type={workEntry.projectedItem?.item.type}
      data-v2-item-visibility={workEntry.projectedItem?.visibility}
      onClick={
        canExpandProjectedItem
          ? (event) => {
              const selection = selectableLabel
                ? event.currentTarget.ownerDocument.defaultView?.getSelection()
                : null;
              if (
                selection &&
                !selection.isCollapsed &&
                labelRef.current?.contains(selection.anchorNode) &&
                selection.containsNode(event.target as Node, true)
              ) {
                event.stopPropagation();
                return;
              }
              toggleExpanded();
            }
          : undefined
      }
      toggle={rowToggleProps}
      wrapLabel={wrapLabel}
      icon={
        entryActive ? (
          <InProgressToolActivityIcon
            runId={workEntry.runId}
            icon={entryToolIcon}
            fallbackName={entryIconName}
            wrapperClassName={iconWrapperClass}
            role={showFailedIndicator ? "img" : undefined}
            ariaLabel={showFailedIndicator ? gt`Tool call failed` : undefined}
          />
        ) : (
          <span
            className={iconWrapperClass}
            role={showFailedIndicator ? "img" : undefined}
            aria-label={showFailedIndicator ? gt`Tool call failed` : undefined}
          >
            <ToolActivityIconView
              icon={entryToolIcon}
              fallbackName={entryIconName}
              className="block size-4 shrink-0 stroke-2"
              muted
              moving={false}
            />
          </span>
        )
      }
      label={
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="flex min-w-0 w-full items-center gap-1.5 text-sm leading-relaxed">
            <span
              ref={labelRef}
              dir={entryFilePath ? undefined : "auto"}
              className={cn(
                answerPreview || mcpSignIn ? "min-w-0" : "min-w-0 flex-1",
                wrapLabel ? "whitespace-pre-wrap wrap-anywhere" : "truncate",
                selectableLabel && "select-text!",
                headingClass,
              )}
            >
              {isReasoning && !expanded ? (
                <ChatMarkdown
                  inline
                  text={sliceThoughtPreviewSource(workEntry.detail ?? previewText)}
                  cwd={ctx.markdownCwd}
                  parseRawHtml={false}
                  extensions={
                    workEntry.toolLifecycleStatus === "inProgress"
                      ? thoughtPreviewMarkdown(isArabic ? "يفكّر" : gt`Thinking`)
                      : thoughtPreviewMarkdown(isArabic ? "تفكير" : gt`Thought`)
                  }
                />
              ) : threadLabel ? (
                <ThreadReadLabel label={threadLabel} linked={ctx.threadRef !== null} />
              ) : shouldRenderRichFileRow({
                  entryFilePath,
                  compactFilePath,
                  fileChangeSummary,
                  expanded,
                }) &&
                entryFilePath &&
                compactFilePath &&
                fileChangeSummary ? (
                <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                  <span
                    className={cn(
                      "shrink-0",
                      fileChangeSummary.action === "create" && "text-diff-addition",
                      fileChangeSummary.action === "delete" && "text-diff-deletion",
                    )}
                  >
                    {activityFileActionVerb(fileChangeSummary.action, entryActive, isArabic)}
                  </span>
                  <FileTypeBadge path={entryFilePath} />
                  <bdi dir="ltr" className="min-w-0 truncate">
                    {compactFilePath}
                  </bdi>
                  <FileDiffCounts
                    additions={fileChangeSummary.additions}
                    deletions={fileChangeSummary.deletions}
                  />
                </span>
              ) : (
                previewText
              )}
            </span>
            {answerPreview ? (
              <span
                className={cn(
                  "min-w-0 truncate",
                  expanded ? "text-muted-foreground" : "text-foreground",
                )}
              >
                {answerPreview}
              </span>
            ) : null}
            {mcpSignIn}
          </p>
        </div>
      }
      trailing={
        <>
          {/* Notices skip the timestamp so hovering never moves Sign in. */}
          {item?.type !== "system_notice" ? (
            <TimelineRowTimestamp
              createdAt={workEntry.createdAt}
              timestampFormat={timestampFormat}
            />
          ) : null}
          {createdThread ? (
            <button
              type="button"
              className="shrink-0 rounded-sm text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={
                createdThread.title != null
                  ? gt`Open ${{ title: createdThread.title }}`
                  : gt`Open created thread`
              }
              onClick={(event) => {
                event.stopPropagation();
                ctx.onOpenThread(createdThread.targetThreadId);
              }}
              onKeyDown={stopRowToggle}
            >
              <T>Open chat</T>
            </button>
          ) : null}
          {notifiedSubagentThreadId ? (
            <NotifiedSubagentOpenButton
              threadId={notifiedSubagentThreadId}
              onOpenThread={ctx.onOpenThread}
              onKeyDown={stopRowToggle}
            />
          ) : null}
          {showFailedIndicator &&
          !showDestructiveRowStyle &&
          !toolIconAcceptsTint(entryToolIcon) ? (
            <XIcon aria-hidden className={cn("size-3 shrink-0", failedToolIconClassName)} />
          ) : null}
          {canExpandProjectedItem ? (
            <span
              className={cn(
                "flex size-4 shrink-0 items-center justify-center",
                wrapLabel && "mt-1",
                !expanded &&
                  "opacity-0 transition-opacity group-hover/timeline-row:opacity-100 group-focus-within/timeline-row:opacity-100 pointer-coarse:opacity-100",
              )}
              aria-hidden
            >
              <ChevronRightIcon
                className={cn(
                  "size-3 shrink-0 text-icon-muted opacity-70 transition-transform duration-200",
                  expanded && "rotate-90",
                )}
              />
            </span>
          ) : null}
        </>
      }
    >
      {expanded && viewedImage && threadRef ? (
        <WorkLogDetails kind="media">
          <ChatMarkdownAssetImage
            environmentId={threadRef.environmentId}
            resource={viewedImage.resource}
            alt={viewedImage.alt}
            srcFragment={viewedImage.srcFragment}
            workspaceRoot={workspaceRoot}
            maxHeightRem={16}
            onImageExpand={expandImage}
          />
        </WorkLogDetails>
      ) : null}
      {expanded && workEntry.questionAnswer ? (
        <QuestionAnswerHistory
          answer={workEntry.questionAnswer}
          questions={userInputRequestQuestions(workEntry.structuredPayload)}
        />
      ) : null}
      {expanded && isReasoning ? <ReasoningTraceContent entries={[workEntry]} /> : null}
      {expanded &&
      !isReasoning &&
      !labelOnly &&
      !workEntry.questionAnswer &&
      canExpandProjectedItem &&
      (expandedBody ||
        showsPlainToolOutput ||
        (workEntry.projectedItem && plainOutput === undefined)) ? (
        <WorkLogDetails kind={item?.type === "file_change" ? "compact-panel" : "panel"}>
          {workEntry.projectedItem && plainOutput === undefined ? (
            <V2ItemInspector
              projectedItem={workEntry.projectedItem}
              environmentId={ctx.activeThreadEnvironmentId}
              cwd={ctx.markdownCwd}
              workspaceRoot={workspaceRoot}
              onOpenToolDiff={ctx.onOpenToolDiff}
              onImageExpand={expandImage}
              source={ctx.turnItemSource}
              rowLabel={previewText}
            />
          ) : showsPlainToolOutput && workEntry.projectedItem ? (
            <FetchedToolOutput
              projectedItem={workEntry.projectedItem}
              environmentId={ctx.activeThreadEnvironmentId}
              fileRead={fileRead}
              cwd={ctx.markdownCwd ?? workspaceRoot}
              workspaceRoot={workspaceRoot}
              fallbackBody={plainBody}
              onImageExpand={expandImage}
              source={ctx.turnItemSource}
              showsViewedImage={Boolean(viewedImage)}
            />
          ) : (
            plainBody
          )}
        </WorkLogDetails>
      ) : null}
    </WorkLogRow>
  );
}

function QuestionAnswerHistory({
  answer,
  questions,
}: {
  answer: import("@t3tools/contracts").UserInputAttachmentAnswerPayload;
  questions: ReturnType<typeof userInputRequestQuestions>;
}) {
  const { activeThreadEnvironmentId } = use(TimelineRowCtx);
  const { entries } = getQuestionAnswerHistory(answer, questions, useMessages());
  const attachments = Object.values(answer.attachmentsByQuestionId).flat();
  const resources = attachments.map((attachment) => ({
    _tag: "attachment" as const,
    attachmentId: attachment.id,
  }));
  const urls = useAssetUrls(activeThreadEnvironmentId, resources);
  return (
    <div className="ms-7.5 mt-2 space-y-2" onClick={stopRowToggle}>
      {entries.map((entry) => {
        return (
          <div key={entry.id} className="space-y-1">
            {answer.questionTextById?.[entry.id] ? (
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {answer.questionTextById[entry.id]}
              </p>
            ) : null}
            {entry.text ? (
              <p className="ms-3 whitespace-pre-wrap text-sm text-muted-foreground">{entry.text}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {entry.attachments.map((attachment) => {
                const url = urls[attachments.indexOf(attachment)];
                return (
                  <a
                    key={attachment.id}
                    href={url ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm underline"
                  >
                    {attachment.type === "image" && url ? (
                      <img
                        src={url}
                        alt={attachment.name}
                        className="h-20 max-w-32 rounded object-contain"
                      />
                    ) : (
                      attachment.name
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function NotifiedSubagentOpenButton(props: {
  readonly threadId: ThreadId;
  readonly onOpenThread: (
    threadId: ThreadId,
    environmentId?: EnvironmentId,
    intent?: SideThreadOpenIntent,
  ) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
}) {
  const gt = useGT();
  const trigger = useSideThreadTrigger();
  const handlers = trigger((intent) => props.onOpenThread(props.threadId, undefined, intent));
  return (
    <InlineButton
      aria-label={gt`Open subagent thread`}
      {...handlers}
      onClick={(event) => {
        event.stopPropagation();
        handlers.onClick?.(event);
      }}
      onKeyDown={(event) => {
        props.onKeyDown(event);
        handlers.onKeyDown?.(event);
      }}
    >
      <T>Open subagent</T>
    </InlineButton>
  );
}
