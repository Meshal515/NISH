import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import {
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_FULLSCREEN_PARAM,
  htmlRenderFileName,
  htmlRenderFrameHeight,
  type HtmlRenderReference,
} from "@t3tools/shared/htmlRender";
import { T, useGT, Var } from "gt-react";
import { Maximize2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { useAssetUrlRefresh } from "~/assets/assetUrls";
import { useLongLivedAssetUrl } from "~/assets/longLivedAssetUrls";

import { HtmlRenderDocument } from "../files/BrowserDocumentFrame";
import { NishWorkingMark } from "../nish/ActivityIcon";
import { isArabic, nishDir } from "../nish/text";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { HtmlRenderDialog } from "./HtmlRenderDialog";
import { observeResize } from "~/lib/observeResize";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const MIN_URL_LIFE_MS = 5 * 60_000;
const MAX_MEASURED_CONTENT_HEIGHTS = 200;

// The height each render's page last reported, so a remounted frame opens at it before its page loads.
const measuredContentHeights = new Map<string, number>();

function rememberContentHeight(attachmentId: string, height: number) {
  measuredContentHeights.delete(attachmentId);
  measuredContentHeights.set(attachmentId, height);
  if (measuredContentHeights.size > MAX_MEASURED_CONTENT_HEIGHTS) {
    const oldest = measuredContentHeights.keys().next().value;
    if (oldest !== undefined) measuredContentHeights.delete(oldest);
  }
}

export function HtmlRenderFrame(props: {
  readonly environmentId: EnvironmentId;
  readonly htmlRender: HtmlRenderReference;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly onFullscreenChange?: (fullscreen: boolean) => void;
}) {
  const gt = useGT();
  const { attachmentId, title } = props.htmlRender;
  const [width, setWidth] = useState(HTML_RENDER_COLUMN_WIDTH);
  const observeBox = (box: HTMLDivElement) => {
    setWidth(box.clientWidth);
    return observeResize(box, ([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
  };
  // Client fonts can exceed the server-measured height and cause nested scrolling.
  const [contentHeight, setContentHeight] = useState(() =>
    measuredContentHeights.get(attachmentId),
  );
  const height = htmlRenderFrameHeight(props.htmlRender, width, contentHeight);
  const fileName = htmlRenderFileName(title);
  const resource = {
    _tag: "attachment" as const,
    attachmentId,
    fileName,
    mimeType: "text/html",
    disposition: "inline" as const,
  };
  // The frame keeps the first URL it loads, so later mints do not reload the page.
  const [loaded, setLoaded] = useState<{ src: string; expiresAt: number } | null>(null);
  const assetUrl = useLongLivedAssetUrl(loaded === null ? props.environmentId : null, resource);
  if (loaded === null && assetUrl._tag === "Success") {
    setLoaded({ src: assetUrl.url, expiresAt: assetUrl.expiresAt });
  }
  const src = loaded?.src ?? null;
  const failed = loaded === null && assetUrl._tag === "Failure";
  const refresh = useAssetUrlRefresh(props.environmentId, resource);
  const [expandedSrc, setExpandedSrc] = useState<string | null>(null);
  const { onFullscreenChange } = props;
  // Tied to the viewer's lifetime: unmounting while expanded must still release
  // the timeline's follow pin, which a close handler alone never reaches.
  const expanded = expandedSrc !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the parent's fullscreen pin while expanded and releases it on collapse or unmount
  useEffect(() => {
    if (!expanded) return;
    onFullscreenChange?.(true);
    return () => onFullscreenChange?.(false);
  }, [expanded, onFullscreenChange]);

  const openFullscreen = async () => {
    if (src === null) return;
    const url =
      loaded !== null && loaded.expiresAt - Date.now() > MIN_URL_LIFE_MS
        ? src
        : await refresh().catch(() => null);
    if (url !== null) {
      const fullscreenUrl = new URL(url, window.location.href);
      fullscreenUrl.searchParams.set(HTML_RENDER_FULLSCREEN_PARAM, "");
      setExpandedSrc(fullscreenUrl.href);
    } else {
      toastManager.add({
        type: "error",
        title: gt`Page unavailable`,
        description: gt`Reconnect to the environment and try again.`,
      });
    }
  };

  return (
    <div
      data-nish-artifact="html"
      className="group/html-render overflow-hidden rounded-[22px] border border-border/80 bg-[var(--nish-surface)]"
    >
      <div
        dir={nishDir}
        className="flex items-center justify-between gap-2.5 border-b border-border/60 px-3.5 py-2.5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F97316]/14 text-[#C2410C] ring-1 ring-[#F97316]/25 dark:text-[#FB923C]"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-[17px]"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 7l-5 5 5 5" />
              <path d="M16 7l5 5-5 5" />
              <path d="M13.5 5l-3 14" />
            </svg>
          </span>
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[13.5px] font-semibold text-foreground">{title}</span>
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#F97316]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#C2410C] ring-1 ring-[#F97316]/30 dark:text-[#FB923C]">
                HTML
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground">
              {isArabic ? "بطاقة تفاعلية" : "Interactive artifact"}
            </span>
          </div>
        </div>
        {src !== null ? (
          <SharedTooltipTrigger
            render={
              <Button
                aria-label={gt`Open full screen`}
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 rounded-full px-2.5 text-xs"
                onClick={() => void openFullscreen()}
              />
            }
            label={
              <>
                <T>Open full screen</T>
              </>
            }
            side="left"
          >
            <Maximize2Icon className="size-3.5" />
            <span className="max-[340px]:hidden">
              {isArabic ? "ملء الشاشة" : gt`Expand`}
            </span>
          </SharedTooltipTrigger>
        ) : null}
      </div>
      <div ref={observeBox} className="relative w-full bg-background" style={{ height }}>
        {src !== null ? (
          <>
            <HtmlRenderDocument
              src={src}
              title={title}
              threadRef={props.threadRef}
              className="block size-full"
              containScroll
              onContentHeight={(nextHeight) => {
                rememberContentHeight(attachmentId, nextHeight);
                setContentHeight(nextHeight);
              }}
              onFullscreenChange={onFullscreenChange}
            />
            {expandedSrc !== null ? (
              <HtmlRenderDialog
                src={expandedSrc}
                htmlRender={props.htmlRender}
                threadRef={props.threadRef}
                onClose={() => setExpandedSrc(null)}
              />
            ) : null}
          </>
        ) : failed ? (
          <p className="flex size-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
            <T>
              Unable to load <Var>{title}</Var>
            </T>
          </p>
        ) : (
          <div
            dir={nishDir}
            className="flex size-full items-center justify-center gap-2 text-xs text-muted-foreground"
          >
            <NishWorkingMark size="sm" />
            <span>{isArabic ? "جارٍ تجهيز البطاقة…" : "Loading artifact…"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
