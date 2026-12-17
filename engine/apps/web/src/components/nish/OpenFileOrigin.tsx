import type { EnvironmentId, ProjectId } from "@t3tools/contracts";

import { NishFileOrigin } from "./FileLibrary";
import { useLedgerFiles } from "./ledger";

/** The open file's own line: whichever chat of the project made it. */
export function NishOpenFileOrigin(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly path: string;
}) {
  const ledger = useLedgerFiles([props.environmentId], props.projectId ? { projectId: props.projectId } : {});
  return <NishFileOrigin files={ledger.files} path={props.path} environmentId={props.environmentId} />;
}
