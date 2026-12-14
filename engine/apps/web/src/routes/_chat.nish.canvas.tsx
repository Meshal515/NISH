import { createFileRoute } from "@tanstack/react-router";

import { NishCanvasPage } from "../components/nish/VaultPage";

export const Route = createFileRoute("/_chat/nish/canvas")({ component: NishCanvasPage });
