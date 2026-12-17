import {
  DownloadIcon,
  FileCode2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  Globe2Icon,
  ImageIcon,
  TableIcon,
} from "lucide-react";

import { cn } from "../../lib/utils";
import { isArabic, nishDir } from "./text";

export interface NishFileArtifactCardProps {
  readonly name: string;
  readonly path: string;
  readonly extension?: string;
  readonly sizeLabel?: string;
  readonly status?: "created" | "updated" | "ready" | "missing";
  readonly onOpen?: (() => void) | undefined;
  readonly onDownload?: (() => void) | undefined;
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
 * A file an agent handed over: its name, a tap to open it here, and its download. Made of spans, since it stands
 * where a link stood, inside a paragraph.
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
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const missing = status === "missing";
  const note = missing
    ? isArabic
      ? "الملف غير موجود"
      : "Missing"
    : status === "created"
      ? isArabic
        ? "ملف جديد"
        : "Created"
      : status === "updated"
        ? isArabic
          ? "عُدّل"
          : "Updated"
        : null;

  return (
    <span
      dir={nishDir}
      data-nish-file-card={ext.toLowerCase()}
      className={cn(
        "my-2 flex max-w-md items-center rounded-2xl bg-[var(--nish-surface)] text-start",
        className,
      )}
    >
      <button
        type="button"
        disabled={!onOpen || missing}
        onClick={onOpen}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl px-4 text-start outline-none transition-[background-color,scale] active:scale-[0.99] enabled:hover:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:opacity-60 motion-reduce:transition-none"
      >
        <FileKindIcon ext={ext} />
        <span className="min-w-0 flex-1">
          <bdi className="block truncate text-[15px] leading-6 text-foreground">{name}</bdi>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <bdi>{ext}</bdi>
            {sizeLabel ? <bdi className="tabular-nums">· {sizeLabel}</bdi> : null}
            {note ? <span>· {note}</span> : null}
            {folder ? (
              <>
                <span aria-hidden>·</span>
                <bdi className="truncate">{folder}</bdi>
              </>
            ) : null}
          </span>
        </span>
      </button>
      {onDownload && !missing ? (
        <button
          type="button"
          aria-label={`${isArabic ? "تنزيل" : "Download"} ${name}`}
          onClick={onDownload}
          className="me-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
        >
          <DownloadIcon className="size-[18px]" />
        </button>
      ) : null}
    </span>
  );
}
