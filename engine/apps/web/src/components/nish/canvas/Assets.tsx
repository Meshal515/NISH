import {
  isProviderSendTurnSupportedImageMimeType,
  type ChatAttachment,
  type EnvironmentId,
} from "@t3tools/contracts";
import { FileIcon, ImageIcon, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useAssetUrlState } from "../../../assets/assetUrls";
import {
  startAttachmentUpload,
  awaitAttachmentUploads,
  getUploadedAttachments,
  releaseAttachmentUpload,
} from "../../../lib/attachmentUploadQueue";
import { AttachmentFilePreview } from "../../files/AttachmentFilePreview";
import { tr, uid } from "./client";

/** The most an agent can open from a board (VaultTools.ts); a camera's photo is often twice that. */
const SEEN_BY_AGENTS = 2_900_000;

export async function stageFile(environmentId: EnvironmentId, given: File) {
  let file = given;
  if (given.type.startsWith("image/") && given.size > SEEN_BY_AGENTS) {
    const { prepareImageForAttachment } = await import("../../../lib/imageCompression");
    const fitted = await prepareImageForAttachment(given, SEEN_BY_AGENTS);
    if (fitted.ok) file = fitted.file;
  }
  const mimeType = file.type || "application/octet-stream";
  const base = { file, id: uid(), name: file.name, sizeBytes: file.size, mimeType };
  const image = isProviderSendTurnSupportedImageMimeType(mimeType)
    ? { ...base, type: "image" as const, previewUrl: "" }
    : { ...base, type: "file" as const };
  startAttachmentUpload({ environmentId, image });
  await awaitAttachmentUploads([base.id]);
  const attachment = getUploadedAttachments({ environmentId, images: [image] })?.[0];
  const release = () => releaseAttachmentUpload(base.id);
  if (!attachment) {
    release();
    return null;
  }
  return { attachment, release, type: image.type };
}
export function AssetCard({
  environmentId,
  file,
  title,
  comment,
  update,
  locked,
}: {
  environmentId: EnvironmentId;
  file: ChatAttachment;
  title?: string | undefined;
  comment: string;
  update: (value: string, title?: string) => void;
  locked: boolean;
}) {
  const asset = useAssetUrlState(environmentId, { _tag: "attachment", attachmentId: file.id });
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {file.type === "image" ? <ImageIcon size={16} /> : <FileIcon size={16} />}
        <button
          type="button"
          className="flex h-full min-w-0 flex-1 items-center justify-between gap-2"
          onClick={() => setOpen(true)}
          aria-label={tr("فتح", "Open") + " " + file.name}
        >
          <bdi className="truncate">{file.name}</bdi>
          <ArrowUpRight size={15} />
        </button>
      </div>
      <input
        className="min-w-0 truncate text-base font-semibold outline-none"
        dir="auto"
        aria-label={tr("عنوان المرفق", "Attachment title")}
        readOnly={locked}
        placeholder={tr("أضف عنوانًا", "Add title")}
        defaultValue={title ?? ""}
        onBlur={(e) => update(comment, e.currentTarget.value.trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <textarea
        className="mt-1 min-h-0 flex-1 resize-none touch-auto select-text text-sm leading-relaxed outline-none"
        dir="auto"
        readOnly={locked}
        aria-label={tr("ملاحظة المرفق", "Attachment note")}
        placeholder={tr("اكتب ملاحظة…", "Add a note…")}
        defaultValue={comment}
        onBlur={(e) => update(e.currentTarget.value)}
      />
      {asset._tag === "Failure" && (
        <span className="text-xs text-destructive">
          {tr("المرفق غير متاح", "Attachment unavailable")}
        </span>
      )}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
            role="dialog"
            aria-modal="true"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
          >
            <AttachmentFilePreview
              name={file.name}
              mimeType={file.mimeType}
              sizeBytes={file.sizeBytes}
              asset={{ environmentId, attachmentId: file.id }}
              onClose={() => setOpen(false)}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
