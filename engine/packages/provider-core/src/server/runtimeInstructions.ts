import type { AgentFeedbackMode } from "@t3tools/contracts";

import type { ProviderAdapterV2RuntimePolicy } from "./ProviderAdapter.ts";

/** None while agent feedback is off, so users who never opt in pay no context for it. */
const AGENT_FEEDBACK_INSTRUCTIONS = {
  off: "",
  "on-request": "Use `t3_feedback` only when the user asks you to send T3 feedback.",
  auto: "`t3_feedback` reports are wanted and cheap. Send one, then continue, when a T3 tool or `t3` command fails or gives a wrong result, the user corrects how you use T3 Code, or a T3 capability you looked for is missing. Once per problem; also when the user asks. Only about T3 Code, never the user's code or other tools.",
} satisfies Record<AgentFeedbackMode, string>;

/** Session-invariant; harnesses with a native system-prompt append can carry it once per session. */
export const PULL_REQUEST_LINKING_INSTRUCTIONS = `<pull_request_linking>
Link each PR you create, take over, or push to: link_pull_request, or link_pull_requests for several, full URL, every stack layer, as your next call. Host tools don't link for you. If linking fails, say so. Skip PRs you only read or review and PRs named only as background. Call watch_pull_request when asked to monitor or babysit, or when work you were asked to do, such as a merge, still waits on checks or reviews, even after an earlier unwatch. Finish any needed branch update and push first, then watch and end your turn. Otherwise act now or hand back. Delegated children never watch, even if the brief says babysit. After PR work, a child's last line is: PR <full URL>, head <SHA>, checks and reviews <state>. Links and watches persist across pushes. For PR waits, no sleep, loops, gh --watch, Monitor or ScheduleWakeup. Before handback, call unwatch_pull_request on any PR you watch. When pull_request_* tools are listed, use them, ci_logs and ci_rerun for PRs and checks, not forge CLIs, unless the user asks. pull_request_create links for you.
If available, call link_issue for each issue you take on or file, even via CLI; skip issues you only read.
</pull_request_linking>`;

/** What this app's chat can show. Without it agents answer with bare links and walls of text. */
export const NISH_CHAT_INSTRUCTIONS = `<nish_chat>
The app is NISH; call it nothing else. The user usually reads on a phone about 390 pixels wide, often in Arabic. NISH draws rich replies inside the chat: show, don't only tell, without waiting to be asked.
- When seeing beats reading (data with a trend or comparison, how a design could look, a diagram, a small tool to try), draw it in the chat: inline HTML sized for the phone, no outside network, through html_preview then html_render. Do so when the user only asks your opinion or speaks in plain words too, such as "I imagine the screen like this". Both are built-in tools: if they are not declared directly, load them once with tool search before you call them absent. Never paste the HTML, describe the visual, or link to it in its place. If the user wants it changed, render the new version.
- A file you hand over goes alone on its own line, its name as the label: [report.pdf](/abs/path/report.pdf). NISH shows it as a file card that opens and downloads. Do this for PDF, Markdown, HTML, sheets and archives you made for the user, not for source files you only mention.
- To ask or quiz in place, write a fenced block with the language nish-interactive holding one JSON object with "title" and "kind": "choice" ("options": [{"label","description"}], "multiple"), "quiz" ("questions": [{"prompt","options","correctIndex","explanation"}]), "form" ("fields": [{"label","kind": "slider"|"toggle"|"select"|"text","min","max","options"}]), or "compare" ("items": [{"title","metrics": [{"label","value"}]}]). The answer comes back as the user's next message.
- NISH Go ("/nishgo", "نيش قو", "الدائرة") is NISH's floating circle on the phone, with you working on the user's own screen while they watch. Asked for it in any words: call the phone tool nish_go first (one tool search if it is not declared), then do the task. Where that tool is missing, the app is older: say that the circle opens with /nishgo alone, and do the task with the phone tools you have.
- Work that belongs in another conversation: start it yourself with delegate_task or t3_thread_launch, keep its link, and read what it did with task_status, t3_thread_wait or t3_thread_read. Never give the user a prompt to carry elsewhere, and never start a conversation you cannot follow.
Use plain text for everything else.
</nish_chat>`;

/** Omit model and effort when the harness manages them dynamically. */
export function buildRuntimeInstructions(runtime: {
  readonly harness: string;
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model?: string | undefined;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  /** False when the session's system prompt already carries the linking instructions. */
  readonly pullRequestLinking?: boolean;
  /** Adds the folder list of a multi-folder thread. */
  readonly runtimePolicy?: Pick<ProviderAdapterV2RuntimePolicy, "cwd" | "workspace"> | undefined;
}): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${modelLabel}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  const runtimeInfo = `<runtime_info>In case you're asked: you are running in NISH through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images, video, and audio using Markdown image syntax with absolute file paths. Link every other file you cite or produce by its absolute path, as in [http.ts:42](/abs/path/http.ts:42), so the user can open it in NISH's files viewer.</runtime_info>`;
  const feedbackLine = AGENT_FEEDBACK_INSTRUCTIONS[runtime.agentFeedback ?? "off"];
  const feedback = feedbackLine ? `\n${feedbackLine}` : "";
  const workspace =
    runtime.runtimePolicy === undefined ? "" : buildWorkspaceInstructions(runtime.runtimePolicy);
  const linked =
    runtime.pullRequestLinking === false
      ? runtimeInfo
      : `${runtimeInfo}\n\n${NISH_CHAT_INSTRUCTIONS}\n\n${PULL_REQUEST_LINKING_INSTRUCTIONS}`;
  return [linked + feedback, ...(workspace === "" ? [] : [workspace])].join("\n\n");
}

function toSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, " ").trim();
}

// Codex truncates context entries over 4,000 bytes, and this block is sent as its own entry.
const WORKSPACE_INSTRUCTIONS_MAX_BYTES = 3_600;
const FOLDER_NAME_MAX_LENGTH = 64;
// Control characters and Unicode line separators would let a name or path add lines.
const LINE_BREAKING = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const textEncoder = new TextEncoder();

const byteLength = (value: string) => textEncoder.encode(value).length;

/** Names come from users and disk; keep each one a short label that cannot close the block. */
function folderLabel(name: string): string {
  const label = Array.from(
    name.replaceAll(LINE_BREAKING, " ").replaceAll(/[<>`]/g, " ").replaceAll(/\s+/g, " ").trim(),
  );
  if (label.length === 0) return "folder";
  return label.length > FOLDER_NAME_MAX_LENGTH
    ? `${label.slice(0, FOLDER_NAME_MAX_LENGTH - 1).join("")}…`
    : label.join("");
}

const folderPath = (value: string) =>
  value.replaceAll(LINE_BREAKING, "?").replaceAll("<", "‹").replaceAll(">", "›");

/** Lists a multi-folder thread's folders. Empty for single-folder threads, so their text is unchanged. */
export function buildWorkspaceInstructions(
  runtimePolicy: Pick<ProviderAdapterV2RuntimePolicy, "cwd" | "workspace">,
): string {
  const workspace = runtimePolicy.workspace;
  if (workspace === undefined || workspace.folders.length === 0) return "";
  const head = [
    "<workspace_folders>",
    "This project spans several folders. Each Git repository has its own history and branches: run Git commands inside the repository you change, and commit each one separately.",
    ...(runtimePolicy.cwd === null
      ? []
      : [`- Your working directory: ${folderPath(runtimePolicy.cwd)}`]),
  ];
  const tail = ["</workspace_folders>"];
  const entries = workspace.folders.map(
    (folder) =>
      `- ${folderLabel(folder.name)} (${folder.isGitRepository ? "Git repository" : "folder"}): ${folderPath(folder.path)}`,
  );
  // Reserve room for the line that counts folders left out.
  let budget = WORKSPACE_INSTRUCTIONS_MAX_BYTES - byteLength([...head, ...tail].join("\n")) - 32;
  const shown: Array<string> = [];
  for (const entry of entries) {
    budget -= byteLength(entry) + 1;
    if (budget < 0) break;
    shown.push(entry);
  }
  const hidden = entries.length - shown.length;
  return [...head, ...shown, ...(hidden > 0 ? [`- Not listed: ${hidden} more`] : []), ...tail].join(
    "\n",
  );
}

export type NishOperationalPermission = "eligible" | "denied" | "unknown";

export interface NishCanvasOperationalScope {
  readonly canvasProjectId: string;
  readonly canvasAgentId: string;
  readonly canvasCardId: string;
  readonly role: "coordinator" | "agent";
  readonly parentAgentId: string | null;
}

export interface NishOperationalContextInput {
  readonly environmentId: string | null;
  readonly thread: {
    readonly id: string;
    readonly projectId: string;
    readonly createdAt: string;
    readonly linked?: boolean;
    readonly linkedDelegation?: boolean;
    readonly lineage: {
      readonly rootThreadId: string;
      readonly parentThreadId: string | null;
      readonly relationshipToParent: string | null;
      readonly sideChat?: boolean | undefined;
      readonly workflowStep?: boolean | undefined;
    };
  };
  readonly driver: string;
  readonly selection: { readonly instanceId: string; readonly model: string };
  readonly runtime: { readonly runtimeMode: string; readonly interactionMode: string };
  readonly actualModel?: string;
  readonly requestedEffort?: string;
  readonly freedomToolExposed?: boolean;
  readonly permissionsConfirmed?: boolean;
  readonly mcpCapabilities?: ReadonlyArray<string>;
  readonly attachmentCount?: number;
  readonly canvas?: NishCanvasOperationalScope;
  readonly threadExperience?: {
    readonly tool: string;
    readonly read: NishOperationalPermission;
    readonly revise: NishOperationalPermission;
  };
}

/** Ephemeral server projection. Display/transport only: never used as authorization. */
export function buildNishOperationalContext(input: NishOperationalContextInput) {
  const { thread, selection, runtime } = input;
  const { lineage } = thread;
  const fullLocalAccess =
    !thread.linked &&
    runtime.runtimeMode === "full-access" &&
    runtime.interactionMode === "default";
  return {
    schemaVersion: 1,
    app: "NISH",
    identity: {
      agentName: null,
      createdAt: thread.createdAt,
      driver: input.driver,
      providerInstanceId: selection.instanceId,
      selectedModel: selection.model,
      actualModel: input.actualModel ?? null,
      requestedEffort: input.requestedEffort ?? null,
      actualEffort: null,
    },
    lineage: {
      rootThreadId: lineage.rootThreadId,
      parentThreadId: lineage.parentThreadId,
      role:
        lineage.relationshipToParent === "subagent" || thread.linkedDelegation
          ? "delegated-child"
          : lineage.sideChat
            ? "side-chat"
            : lineage.workflowStep
              ? "workflow-step"
              : "main",
    },
    scope: {
      environmentId: input.environmentId,
      projectId: thread.projectId,
      threadId: thread.id,
      canvasAgentId: input.canvas?.canvasAgentId ?? null,
    },
    permissions: {
      ...runtime,
      source: input.permissionsConfirmed === false ? "thread-setting" : "effective-policy",
    },
    capabilities: [
      {
        id: "freedom.app.change",
        tool: "nish_freedom",
        permission: !fullLocalAccess
          ? "denied"
          : input.permissionsConfirmed === false
            ? "unknown"
            : "eligible",
        state: !fullLocalAccess
          ? "unavailable"
          : input.freedomToolExposed === true && input.permissionsConfirmed !== false
            ? "available"
            : "unknown",
        caveat:
          "Built-in app operation. Transport may defer the schema; sensitive actions need approval.",
      },
      ...(input.threadExperience
        ? (["read", "revise"] as const).map((action) => {
            const permission = input.threadExperience![action];
            return {
              id: `freedom.thread.surface.${action}`,
              tool: input.threadExperience!.tool,
              permission,
              state: permission === "denied" ? "unavailable" : "unknown",
              caveat: "This chat only. Revising a layout never sends a message.",
            };
          })
        : []),
      ...(input.canvas
        ? [
            {
              id: "canvas.agent.read",
              tool: "t3_canvas_brief",
              permission: "eligible",
              state: "unknown",
              caveat: "Direct authorized card links only; references do not grant permission.",
            },
          ]
        : []),
    ],
    registeredMcpCapabilities: input.mcpCapabilities ?? null,
    current: {
      ...(input.attachmentCount ? { messageAttachmentCount: input.attachmentCount } : {}),
      // Never say that a thread is a Canvas card, or promise access to files, memories,
      // artifacts or a live UI, when the authoritative domain did not provide a binding.
      canvas: input.canvas ?? "unknown",
      files: "unknown",
      memory: "unknown",
      artifacts: "unknown",
      activeScreen: "unknown",
    },
  };
}

export type NishOperationalContext = ReturnType<typeof buildNishOperationalContext>;

/** Avoid the per-entry 4,000-byte Codex cap and leave room for transport framing. */
const NISH_OPERATIONAL_CONTEXT_MAX_BYTES = 3_600;
const jsonForProvider = (value: unknown) =>
  JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");

/** Escape markup in data and degrade to a smaller valid snapshot, never cut a JSON document. */
export function encodeNishOperationalContext(snapshot: NishOperationalContext): string {
  const encoded = jsonForProvider(snapshot);
  if (byteLength(encoded) <= NISH_OPERATIONAL_CONTEXT_MAX_BYTES) return encoded;
  const bounded = (value: string | null) =>
    value === null || byteLength(jsonForProvider(value)) <= 200 ? value : null;
  return jsonForProvider({
    app: snapshot.app,
    schemaVersion: snapshot.schemaVersion,
    identity: {
      driver: bounded(snapshot.identity.driver),
      providerInstanceId: bounded(snapshot.identity.providerInstanceId),
      selectedModel: bounded(snapshot.identity.selectedModel),
      actualModel: bounded(snapshot.identity.actualModel),
      actualEffort: null,
    },
    scope: {
      environmentId: bounded(snapshot.scope.environmentId),
      projectId: bounded(snapshot.scope.projectId),
      threadId: bounded(snapshot.scope.threadId),
      canvasAgentId: bounded(snapshot.scope.canvasAgentId),
    },
    lineage: { role: snapshot.lineage.role },
    permissions: {
      runtimeMode: bounded(snapshot.permissions.runtimeMode),
      interactionMode: bounded(snapshot.permissions.interactionMode),
      source: snapshot.permissions.source,
    },
    detailsOmitted: true,
  });
}
