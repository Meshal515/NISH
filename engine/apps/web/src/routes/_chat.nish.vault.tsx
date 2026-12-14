import { createFileRoute } from "@tanstack/react-router";

import { NishVaultPage } from "../components/nish/VaultPage";

export const Route = createFileRoute("/_chat/nish/vault")({ component: NishVaultPage });
