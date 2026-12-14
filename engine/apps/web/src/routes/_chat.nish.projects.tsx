import { createFileRoute } from "@tanstack/react-router";

import { NishProjectsPage } from "../components/nish/ProjectsPage";

export const Route = createFileRoute("/_chat/nish/projects")({ component: NishProjectsPage });
