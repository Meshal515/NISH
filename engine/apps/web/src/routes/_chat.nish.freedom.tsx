import { createFileRoute } from "@tanstack/react-router";

import { FreedomPage } from "../components/nish/FreedomPage";

export const Route = createFileRoute("/_chat/nish/freedom")({ component: FreedomPage });
