import type { EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";

import { useEnvironmentQuery } from "../../state/query";
import { vcsEnvironment } from "../../state/vcs";
import { useMessages } from "gt-react";
import { NishFold } from "./Page";
import { NishIcon } from "./icons";
import { isArabic } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

/** Where the code stands, in one look: branch, what is unsaved, what is unpushed. */
export function NishProjectGlance(props: { environmentId: EnvironmentId; cwd: string }) {
  const [open, setOpen] = useState(false);
  const status = useEnvironmentQuery(
    vcsEnvironment.status({
      environmentId: props.environmentId,
      input: { cwd: props.cwd, omitWorkingTreeFiles: false },
    }),
    useMessages(),
  ).data;
  if (!status?.isRepo) return null;
  const { files, insertions, deletions } = status.workingTree;
  const count = status.workingTree.fileCount ?? files.length;
  const sync = [
    status.aheadCount > 0 ? t(`${status.aheadCount} لم يُرفع`, `${status.aheadCount} to push`) : "",
    status.behindCount > 0 ? t(`${status.behindCount} لم يُنزّل`, `${status.behindCount} to pull`) : "",
  ].filter(Boolean);

  return (
    <div className="mb-4">
      <NishFold
        icon={<NishIcon name="branch" className="size-5" />}
        title={status.refName ?? t("بدون فرع", "No branch")}
        status={
          [
            count > 0 ? t(`${count} ملف متغيّر`, `${count} changed`) : t("لا توجد تغييرات", "No changes"),
            ...sync,
          ].join(" · ")
        }
        done={count === 0 && sync.length === 0}
        open={open}
        onToggle={setOpen}
      >
        {count > 0 ? (
          <p dir="ltr" className="mb-2 font-mono text-xs">
            <span className="text-success">+{insertions}</span>{" "}
            <span className="text-destructive">−{deletions}</span>
          </p>
        ) : null}
        {files.slice(0, 12).map((file) => (
          <p key={file.path} dir="ltr" className="truncate py-1 font-mono text-xs text-muted-foreground">
            {file.path}
          </p>
        ))}
        {status.pr ? (
          <a
            href={status.pr.url}
            target="_blank"
            rel="noreferrer"
            className="mt-1 flex min-h-11 items-center gap-2 text-sm"
          >
            <NishIcon name="branch" className="size-4" />
            <span dir="auto" className="min-w-0 flex-1 truncate">
              #{status.pr.number} {status.pr.title}
            </span>
          </a>
        ) : null}
      </NishFold>
    </div>
  );
}
