import { createFileRoute } from "@tanstack/react-router";

import { LinkDevices } from "../components/nish/LinkDevices";

export const Route = createFileRoute("/_chat/nish/devices")({ component: LinkDevices });
