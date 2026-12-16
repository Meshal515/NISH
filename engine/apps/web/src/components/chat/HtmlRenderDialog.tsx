import type { ScopedThreadRef } from "@t3tools/contracts";
import {
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_FULLSCREEN_PARAM,
  htmlRenderFileName,
  htmlRenderFrameHeight,
  type HtmlRenderReference,
} from "@t3tools/shared/htmlRender";
import { useGT } from "gt-react";
import { DownloadIcon, MinusIcon, PlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { observeResize } from "~/lib/observeResize";

import { HtmlRenderDocument } from "../files/BrowserDocumentFrame";
import { isArabic, nishDir } from "../nish/text";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";

function cleanDownloadUrl(src: string): string {
  const withoutHash = src.split("#", 1)[0] ?? src;
  if (!/^https?:/i.test(withoutHash) && !withoutHash.startsWith("/")) return withoutHash;
  try {
    const parsed = new URL(withoutHash, window.location.href);
    parsed.searchParams.delete(HTML_RENDER_FULLSCREEN_PARAM);
    return parsed.href;
  } catch {
    return withoutHash;
  }
}

export function HtmlRenderDialog(props: {
  readonly src: string;
  readonly htmlRender: HtmlRenderReference;
  readonly threadRef?: ScopedThreadRef | undefined;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { title } = props.htmlRender;
  const fileName = htmlRenderFileName(title);
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(HTML_RENDER_COLUMN_WIDTH);
  // A callback ref, since the popup can mount after this component's first commit.
  const measureBox = (box: HTMLDivElement) => {
    setWidth(box.clientWidth);
    return observeResize(box, ([entry]) => {
      // Rounded like clientWidth, so the two writes agree at fractional widths.
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
  };
  const [contentHeight, setContentHeight] = useState<number>();
  // Zoom divides the page's layout width, so the page reflows to fill the card
  // at every level, and the frame is as tall as the page so only the card scrolls.
  const height = htmlRenderFrameHeight(props.htmlRender, width / zoom, contentHeight);

  const downloadHtml = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const response = await fetch(cleanDownloadUrl(props.src));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = blobUrl;
        anchor.download = fileName;
        anchor.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
      }
    } catch {
      toastManager.add({
        type: "error",
        title: isArabic ? "تعذّر تنزيل الملف" : gt`Could not download HTML`,
        description: isArabic
          ? "تحقّق من الاتصال وحاول مجددًا."
          : gt`Reconnect to the environment and try again.`,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup
        variant="media"
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="row-start-1"
        initialFocus={previewRef}
      >
        <DialogTitle className="sr-only">{gt`Expanded ${{ title }} preview`}</DialogTitle>
        {/* 1144px is the widest the server measures a page; pages are written for the reply column and stretch badly beyond it. */}
        <div
          data-nish-artifact-dialog="html"
          className="relative flex w-[min(95vw,1176px)] max-h-[92dvh] flex-col overflow-hidden rounded-[22px] border border-border/80 bg-[var(--nish-surface)] shadow-2xl"
        >
          <div
            dir={nishDir}
            className="flex shrink-0 items-center justify-between gap-2.5 border-b border-border/60 px-3.5 py-2.5 sm:px-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#F97316]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#C2410C] ring-1 ring-[#F97316]/30 dark:text-[#FB923C]">
                HTML
              </span>
              <span className="truncate text-[13.5px] font-semibold text-foreground">{title}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <div
                dir="ltr"
                className="flex items-center gap-0.5 rounded-full border border-border/70 bg-background/80 p-0.5"
              >
                <Button
                  aria-label={gt`Zoom out`}
                  size="icon-xs"
                  variant="ghost"
                  className="rounded-full"
                  disabled={zoom === 0.5}
                  onClick={() => setZoom((value) => value - 0.25)}
                >
                  <MinusIcon className="size-3.5" />
                </Button>
                <Button
                  aria-label={gt`Reset zoom`}
                  size="xs"
                  variant="ghost"
                  className="min-w-11 rounded-full px-1.5 font-mono text-[11px] tabular-nums"
                  onClick={() => setZoom(1)}
                >
                  {Math.round(zoom * 100)}%
                </Button>
                <Button
                  aria-label={gt`Zoom in`}
                  size="icon-xs"
                  variant="ghost"
                  className="rounded-full"
                  disabled={zoom === 2}
                  onClick={() => setZoom((value) => value + 0.25)}
                >
                  <PlusIcon className="size-3.5" />
                </Button>
              </div>
              <SharedTooltipTrigger
                render={
                  <Button
                    aria-label={isArabic ? "تنزيل HTML" : gt`Download HTML`}
                    size="icon-sm"
                    variant="outline"
                    className="rounded-full"
                    disabled={downloading}
                    onClick={() => void downloadHtml()}
                  />
                }
                label={isArabic ? "تنزيل .html" : gt`Download .html`}
                side="bottom"
              >
                <DownloadIcon className="size-3.5" />
              </SharedTooltipTrigger>
              <Button
                aria-label={isArabic ? "إغلاق" : gt`Close`}
                size="icon-sm"
                variant="outline"
                className="rounded-full"
                onClick={props.onClose}
              >
                <XIcon className="size-4" />
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background p-3 sm:p-4">
            <div ref={measureBox}>
              <div style={{ zoom, height }}>
                <HtmlRenderDocument
                  frameRef={previewRef}
                  src={props.src}
                  title={title}
                  threadRef={props.threadRef}
                  className="block size-full outline-none"
                  onContentHeight={setContentHeight}
                  onUnhandledEscape={props.onClose}
                />
              </div>
            </div>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
