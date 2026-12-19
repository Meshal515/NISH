import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthFilesystemReadScope, type EnvironmentId } from "@t3tools/contracts";
import { hostPreviewMimeTypeFromExtension } from "@t3tools/shared/filePreview";
import { useGT } from "gt-react";

import { resolveAssetUrl } from "~/assets/assetUrls";
import { m } from "~/i18n/messages";
import { assetEnvironment } from "~/state/assets";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";

import { downloadMedia } from "../media/mediaContent";
import { saveNishDownload } from "../nish/saveDownload";
import { toastManager } from "../ui/toast";

type WorkspaceFileDownloadTarget =
  | string
  | { readonly name: string; readonly resolvePath: () => Promise<string> };

function downloadName(path: string): string {
  return path.split(/[\\/]/).at(-1) || "download";
}

export function useFileDownload(environmentId: EnvironmentId | null) {
  const gt = useGT();
  const canReadFiles = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const createUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  if (!canReadFiles || environmentId === null) return null;
  return (cwd: string, target: WorkspaceFileDownloadTarget) => {
    const resolvePath = async () => (typeof target === "string" ? target : target.resolvePath());
    const getUrl = async (path: string) => {
      const httpBaseUrl = readPreparedConnection(environmentId)?.httpBaseUrl;
      if (!httpBaseUrl) throw new Error(gt`Reconnect to the environment and try again.`);
      const result = await createUrl({
        environmentId,
        input: { resource: { _tag: "draft-workspace-file", cwd, path, disposition: "attachment" } },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      const url = resolveAssetUrl(httpBaseUrl, result.value.relativeUrl);
      if (!url) throw new Error(gt`The file could not be loaded. Try again.`);
      return url;
    };
    const save = async () => {
      if (typeof window !== "undefined" && (window as Window & { NishNative?: unknown }).NishNative) {
        const name = downloadName(typeof target === "string" ? target : target.name);
        const extension = /\.[^.]+$/.exec(name)?.[0] ?? "";
        const mimeType = hostPreviewMimeTypeFromExtension(extension) ?? "application/octet-stream";
        // Request the Android picker in the click's activation. Resolve the workspace
        // path and issue a short-lived grant only if the user picks a destination.
        await saveNishDownload({
          name,
          mimeType,
          source: async () => getUrl(await resolvePath()),
        });
      } else {
        const path = await resolvePath();
        await downloadMedia(await getUrl(path), downloadName(path));
      }
    };
    void save().catch((cause: unknown) =>
      toastManager.add({
        type: "error",
        title: gt`Could not download file`,
        description: thrownErrorMessage(cause, m) ?? gt`Please try again.`,
      }),
    );
  };
}
