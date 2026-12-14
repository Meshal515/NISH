import { createFileRoute } from "@tanstack/react-router";
import { NishExtensionsPage } from "../components/nish/Extensions";

export const Route = createFileRoute("/_chat/settings/tools")({ component: NishExtensionsPage });
