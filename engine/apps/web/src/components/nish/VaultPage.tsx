import { NishComingSoon } from "./Page";
import { shellText as t } from "./textShell";

export const NishVaultPage = () => <NishComingSoon icon="vault" name="Vault" line={t.vaultLine} />;

export const NishCanvasPage = () => (
  <NishComingSoon icon="canvas" name="Canvas" line={t.canvasLine} />
);
