import { describe, expect, it } from "vite-plus/test";

import { EnvironmentId, McpServerName, ProviderInstanceId, ThreadId } from "@t3tools/contracts";

import { acpFileChangeMetrics, acpMcpContext, acpUnnamedTextEndsInsideCode } from "./adapter.ts";

describe("acpMcpContext", () => {
  it("reaches gateway-routed servers over the stdio bridge when the agent takes no HTTP", () => {
    const endpoint = "http://127.0.0.1:3773/mcp";
    const context = acpMcpContext(
      {
        environmentId: EnvironmentId.make("environment"),
        threadId: ThreadId.make("thread"),
        providerSessionId: "session",
        providerInstanceId: ProviderInstanceId.make("fx"),
        endpoint,
        authorizationHeader: "Bearer session",
        browserToolsAvailable: false,
        tools: {
          servers: [
            {
              name: McpServerName.make("notes"),
              transport: {
                type: "http",
                url: `${endpoint}/up/notes`,
                headers: [{ name: "Authorization", value: "Bearer session", sensitive: true }],
              },
            },
          ],
          disabledSkills: [],
          fingerprint: "",
        },
      },
      { command: "/usr/bin/t3", entrypoint: undefined },
      true,
      undefined,
      undefined,
    );
    const bridged = context.servers.find((server) => server.name === "notes");
    expect(bridged).toMatchObject({
      command: "/usr/bin/t3",
      env: expect.arrayContaining([
        { name: "T3_ACP_MCP_ENDPOINT", value: `${endpoint}/up/notes` },
        { name: "T3_ACP_MCP_AUTHORIZATION", value: "Bearer session" },
      ]),
    });
    // An agent that takes HTTP gets the gateway address directly.
    expect(context.httpServers.find((server) => server.name === "notes")).toMatchObject({
      type: "http",
      url: `${endpoint}/up/notes`,
    });
  });
});

describe("acpUnnamedTextEndsInsideCode", () => {
  it("treats closed code and plain text as safe to split", () => {
    expect(acpUnnamedTextEndsInsideCode("Let me check `config.json`.")).toBe(false);
    expect(acpUnnamedTextEndsInsideCode("Use \\`escaped\\` ticks.")).toBe(false);
    expect(acpUnnamedTextEndsInsideCode("Here is the script:\n```bash\necho ok\n```\n")).toBe(
      false,
    );
    expect(acpUnnamedTextEndsInsideCode("I'll search **/*.ts for usages.")).toBe(false);
    expect(acpUnnamedTextEndsInsideCode("Checking")).toBe(false);
    expect(acpUnnamedTextEndsInsideCode("")).toBe(false);
  });
});

describe("acpFileChangeMetrics", () => {
  it("computes additions/deletions for multi-edit rawInput when diffText is omitted (unpreviewable)", () => {
    expect(
      acpFileChangeMetrics({
        kind: "edit",
        diffText: undefined,
        content: [{ type: "diff", path: "nish.css", patch: { format: "omitted" } }],
        rawInputRecord: {
          Path: "/repo/nish.css",
          Edits: [
            { Target: "a\nb", Replacement: "a\nb1\nb2" },
            { Target: "x\ny\nz", Replacement: "x" },
          ],
        },
      }),
    ).toEqual({ additions: 2, deletions: 3 });
  });

  it("detects create on write_file Content without Overwrite and delete on kind=delete", () => {
    expect(
      acpFileChangeMetrics({
        kind: "edit",
        diffText: undefined,
        content: undefined,
        rawInputRecord: { Path: "/repo/new.ts", Content: "line1\nline2\nline3\n" },
      }),
    ).toEqual({ additions: 3, deletions: 0, operation: "create" });

    expect(
      acpFileChangeMetrics({
        kind: "delete",
        diffText: undefined,
        content: [{ type: "diff", path: "old.ts", oldText: "a\nb\n" }],
        rawInputRecord: undefined,
      }),
    ).toEqual({ additions: 0, deletions: 2, operation: "delete" });
  });
});
