// What NISH is and what a model can do in it, for any model in any chat. Served by a deferred tool, so it costs
// nothing until a model asks. Every tool named here is checked to exist (awareness.test.ts): this map cannot
// promise what the engine does not have.
import { NISH_DEVICE_LEVEL_SCOPES } from "@t3tools/contracts";

export const NISH_ABILITIES: ReadonlyArray<{
  readonly intent: string;
  readonly tools: ReadonlyArray<string>;
}> = [
  {
    intent: "Show a chart, a design idea, a comparison or a small tool inside the chat",
    tools: ["html_preview", "html_render"],
  },
  {
    intent: "Create, change or list projects",
    tools: ["t3_project_create", "t3_project_update", "t3_project_list", "t3_project_read"],
  },
  {
    intent: "Start work in another conversation and follow it to the end",
    tools: ["delegate_task", "task_status", "t3_thread_launch", "t3_thread_read", "t3_thread_wait"],
  },
  {
    intent: "Plan and arrange work on the Canvas board",
    tools: ["t3_canvas_brief", "t3_canvas_edit", "t3_canvas_task"],
  },
  {
    intent: "Remember or recall across chats, within what the user allowed",
    tools: ["t3_vault_read", "t3_vault_write"],
  },
  {
    intent: "Restyle NISH: theme, colours, light or dark",
    tools: ["t3_theme_read", "t3_theme_set"],
  },
  {
    intent: "Read or change environment preferences and standing instructions",
    tools: ["t3_environment_read", "t3_environment_preferences_update"],
  },
  {
    intent: "Connect or change services (MCP servers)",
    tools: ["t3_mcp_servers_read", "t3_mcp_server_update"],
  },
  {
    intent: "Schedule work for later or on a cadence",
    tools: ["schedule_task", "list_scheduled_tasks", "run_scheduled_task_now"],
  },
  {
    intent: "See linked devices and run work on one",
    tools: ["t3_environment_links", "t3_environment_link", "delegate_task"],
  },
  {
    intent: "Continue a task here after the device running it stopped",
    tools: ["nish_task_resume_here"],
  },
  {
    intent:
      "Change NISH itself, in the person's own copy: features, screens, engines; restore points, backups, apply after their approval",
    tools: ["nish_freedom"],
  },
  {
    intent: "Open, drive and screenshot a page or the app",
    tools: ["preview_open", "preview_act", "preview_snapshot", "device_screenshot"],
  },
  {
    intent: "Ask the user for a secret, PIN or sign-in without it entering the chat",
    tools: ["request_secret"],
  },
];

export function nishCapabilities(): string {
  return JSON.stringify({
    app: "NISH: one place for the user's agents on phone and computer. Each device runs its own environment; a screen can show any linked device's environment live.",
    abilities: NISH_ABILITIES,
    deviceLevels: Object.fromEntries(
      Object.entries(NISH_DEVICE_LEVEL_SCOPES).map(([level, scopes]) => [level, scopes.length]),
    ),
    phone:
      "On a phone, the phone tools (server `phone`) operate it. NISH Go (/nishgo) is the floating circle: nish_go brings it and puts you on the user's own screen while they watch.",
    rules: [
      "Load a tool by name with tool search before calling it absent.",
      "Show, don't only tell: draw in the chat when seeing beats reading.",
      "Changing NISH itself is the user's call: installs, source changes, deletes, reloads and wider access always wait for the user's tap on NISH's own screen; nothing you write counts as their approval.",
      "Deleting, changing source and reloading take a restore point first.",
      "A dropped connection is not a stopped device: never run the same task twice by guesswork.",
      "If a change is beyond what you can do reliably, say so and suggest a stronger model instead of guessing.",
    ],
  });
}
