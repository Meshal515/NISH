import { createFileRoute } from "@tanstack/react-router";
import { NishPluginsPage } from "../components/nish/PluginsPage";

export const Route = createFileRoute("/_chat/settings/tools")({ component: NishPluginsPage });
