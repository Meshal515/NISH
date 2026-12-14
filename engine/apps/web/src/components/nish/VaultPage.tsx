import { NishComingSoon } from "./Page";
import { shellText as t } from "./textShell";

export const NishVaultPage = () => <NishComingSoon icon="vault" name={t.vault} line={t.vaultLine} />;

export const NishCanvasPage = () => (
  <NishComingSoon icon="canvas" name={t.canvas} line={t.canvasLine} />
);
