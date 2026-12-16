import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileCode2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  Globe2Icon,
  ImageIcon,
  TableIcon,
} from "lucide-react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { isArabic, nishDir } from "./text";

export interface NishFileArtifactCardProps {
  readonly name: string;
  readonly path: string;
  readonly extension?: string;
  readonly sizeLabel?: string;
  readonly status?: "created" | "updated" | "ready" | "missing";
  readonly onOpen?: () => void;
  readonly onDownload?: () => void;
  readonly className?: string;
}

function extensionOf(name: string, explicit?: string): string {
  if (explicit && explicit.trim().length > 0) return explicit.trim().replace(/^\./, "").toUpperCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : "FILE";
}

function FileKindIcon({ ext }: { readonly ext: string }) {
  const lower = ext.toLowerCase();
  if (["html", "htm"].includes(lower)) return <Globe2Icon className="size-5 shrink-0 text-sky-400" />;
  if (["csv", "tsv", "xlsx", "xls"].includes(lower)) {
    return <FileSpreadsheetIcon className="size-5 shrink-0 text-emerald-400" />;
  }
  if (["json", "yaml", "yml", "toml"].includes(lower)) {
    return <TableIcon className="size-5 shrink-0 text-amber-400" />;
  }
  if (["png", "jpg", "jpeg", "webp", "gif", "svg"].includes(lower)) {
    return <ImageIcon className="size-5 shrink-0 text-violet-400" />;
  }
  if (["ts", "tsx", "js", "jsx", "py", "java", "kt", "go", "rs", "css", "sh"].includes(lower)) {
    return <FileCode2Icon className="size-5 shrink-0 text-cyan-400" />;
  }
  if (lower === "pdf") return <FileTextIcon className="size-5 shrink-0 text-rose-400" />;
  return <FileTextIcon className="size-5 shrink-0 text-foreground/80" />;
}

/**
 * Clean NISH card for a real verified workspace file: direct colored SVG icon (no circular
 * container clutter), LTR path isolation, open preview into FilePreviewPanel, copy path, download.
 */
export function NishFileArtifactCard({
  name,
  path,
  extension,
  sizeLabel,
  status = "ready",
  onOpen,
  onDownload,
  className,
}: NishFileArtifactCardProps) {
  const ext = extensionOf(name, extension);
  const { copyToClipboard, isCopied } = useCopyToClipboard({ timeout: 1400 });
  const statusLabel =
    status === "created"
      ? isArabic
        ? "ملف جديد"
        : "Created"
      : status === "updated"
        ? isArabic
          ? "تم التعديل"
          : "Updated"
        : status === "missing"
          ? isArabic
            ? "الملف غير موجود"
            : "Missing"
          : null;

  return (
    <div
      dir={nishDir}
      data-nish-file-card={ext.toLowerCase()}
      className={cn(
        "my-2 flex items-center gap-3 rounded-2xl bg-[var(--nish-surface)] px-3.5 py-2.5 text-start transition-colors",
        onOpen && status !== "missing" && "hover:bg-[var(--nish-raised)]",
        className,
      )}
    >
      <button
        type="button"
        disabled={!onOpen || status === "missing"}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-start outline-none disabled:cursor-default disabled:opacity-60"
      >
        <FileKindIcon ext={ext} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span dir="ltr" className="truncate text-[14px] font-medium text-foreground">
              {name}
            </span>
            <span dir="ltr" className="shrink-0 font-mono text-[10.5px] font-semibold text-muted-foreground">
              {ext}
            </span>
            {statusLabel ? (
              <span
                className={cn(
                  "shrink-0 text-[11px] font-medium",
                  status === "missing" ? "text-rose-400" : "text-emerald-400",
                )}
              >
                {statusLabel}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <span dir="ltr" className="truncate font-mono">
              {path}
            </span>
            {sizeLabel ? (
              <span dir="ltr" className="shrink-0 tabular-nums">
                · {sizeLabel}
              </span>
            ) : null}
          </div>
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-0.5">
        {onOpen && status !== "missing" ? (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={isArabic ? "فتح المعاينة" : "Open preview"}
            className="text-muted-foreground hover:text-foreground"
            onClick={onOpen}
          >
            <ExternalLinkIcon className="size-3.5" />
          </Button>
        ) : null}
        {onDownload && status !== "missing" ? (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={isArabic ? "تنزيل الملف" : "Download file"}
            className="text-muted-foreground hover:text-foreground"
            onClick={onDownload}
          >
            <DownloadIcon className="size-3.5" />
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={isArabic ? "نسخ المسار" : "Copy path"}
          className={cn(
            "text-muted-foreground hover:text-foreground",
            isCopied && "text-emerald-400",
          )}
          onClick={() => void copyToClipboard(path)}
        >
          {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
        </Button>
      </div>
    </div>
  );
}
