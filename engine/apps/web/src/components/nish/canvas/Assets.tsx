import {
  isProviderSendTurnSupportedImageMimeType,
  type ChatAttachment,
  type EnvironmentId,
} from "@t3tools/contracts";
import { FileIcon } from "lucide-react";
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

export async function stageFile(environmentId: EnvironmentId, file: File) {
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
  comment,
  update,
  locked,
}: {
  environmentId: EnvironmentId;
  file: ChatAttachment;
  comment: string;
  update: (value: string) => void;
  locked: boolean;
}) {
  const asset = useAssetUrlState(environmentId, { _tag: "attachment", attachmentId: file.id });
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="mt-2 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-muted/50"
        type="button"
        onClick={() => setOpen(true)}
        aria-label={file.name}
      >
        {asset._tag === "Failure" ? (
          <span className="text-sm text-destructive">
            {tr("المرفق غير متاح", "Attachment unavailable")}
          </span>
        ) : file.type === "image" && asset._tag === "Success" ? (
          <img
            className="size-full object-contain"
            alt={file.name}
            src={asset.url}
            draggable={false}
          />
        ) : (
          <span className="flex min-w-0 items-center gap-2 p-2 text-sm">
            <FileIcon size={20} />
            <bdi className="truncate">{file.name}</bdi>
          </span>
        )}
      </button>
      <input
        className="mt-2 text-sm outline-none"
        dir="auto"
        readOnly={locked}
        aria-label={tr("تعليق", "Caption")}
        placeholder={file.name}
        defaultValue={comment}
        onBlur={(e) => update(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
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
