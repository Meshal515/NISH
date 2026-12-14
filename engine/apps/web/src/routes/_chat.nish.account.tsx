import { createFileRoute } from "@tanstack/react-router";

import { NishAccountPage } from "../components/nish/AccountPage";

export const Route = createFileRoute("/_chat/nish/account")({ component: NishAccountPage });
