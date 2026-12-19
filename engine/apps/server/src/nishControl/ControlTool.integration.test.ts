import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpSchema, McpServer } from "effect/ai";

import * as ServerConfig from "../config.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as McpToolAccessTestkit from "../mcp/McpToolAccess.testkit.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ControlTool from "./ControlTool.ts";

const environmentId = EnvironmentId.make("environment-nish-control-test");
const threadId = ThreadId.make("thread-nish-control-test");
const providerInstanceId = ProviderInstanceId.make("claudeAgent");

const opusShell = {
  ...McpToolAccessTestkit.liveThreadShell(threadId),
  providerInstanceId,
  modelSelection: { instanceId: providerInstanceId, model: "claude-opus-5-5" },
};

const invocation = {
  environmentId,
  requestNamespace: "provider-session-nish-control-test",
  thread: {
    threadId,
    providerSessionId: "provider-session-nish-control-test",
    providerInstanceId,
  },
  client: undefined,
  capabilities: new Set(["orchestration"] as const),
  issuedAt: 1,
};

const unauthorizedInvocation = {
  ...invocation,
  capabilities: new Set<never>(),
};

const internalClient = McpSchema.McpServerClient.of({
  clientId: 1,
  clientCapabilities: {},
  clientInfo: { name: "t3-code", version: "1.0.56" },
  protocolVersion: "2025-06-18",
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "t3-code", version: "1.0.56" },
  },
  getClient: Effect.die("unused"),
});

const liveLayer = McpHttpServer.toolkitRegistration(
  ControlTool.ControlToolkit,
  ControlTool.layer,
).pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(
    Layer.mock(ThreadManagement.ThreadManagementService)({
      getThreadShell: () => Effect.succeed(opusShell),
    }),
  ),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-nish-control-test-" })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

it.layer(liveLayer)("ControlTool native NISH MCP integration", (it) => {
  it.effect("registers nish_pc_control in McpServer and forwards Claude Opus identity + Bearer token", () =>
    Effect.gen(function* () {
      const server = yield* McpServer.McpServer;
      const registered = server.tools.find((entry) => entry.tool.name === "nish_pc_control");
      expect(registered).toBeDefined();

      let seenAuth = "";
      let seenModel = "";
      let seenRoute = "";
      let seenBody: unknown = null;

      const daemon = createServer((req, res) => {
        seenAuth = String(req.headers.authorization ?? "");
        seenModel = String(req.headers["x-nish-model"] ?? "");
        seenRoute = String(req.url ?? "");
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          seenBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          res.writeHead(200, { "Content-Type": "application/json", Connection: "close" });
          res.end(
            JSON.stringify({
              ok: true,
              route: seenRoute,
              active_model: seenModel,
              state: { freshness_ms: 1.2, catalog_entries: 288 },
            }),
          );
        });
      });

      yield* Effect.promise(
        () => new Promise<void>((resolve) => daemon.listen(0, "127.0.0.1", () => resolve())),
      );
      const addr = daemon.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      const dir = mkdtempSync(join(tmpdir(), "nish-native-tool-"));
      const statePath = join(dir, "nish-pc-runtime.json");
      const prevEnv = process.env.NISH_PC_RUNTIME_STATE;

      try {
        writeFileSync(
          statePath,
          JSON.stringify({
            pid: process.pid,
            host: "127.0.0.1",
            port,
            token: "native-mcp-test-token-999",
          }),
          "utf8",
        );
        process.env.NISH_PC_RUNTIME_STATE = statePath;

        // 1. Missing "control" capability must be denied cleanly by NISH Access guard
        const denied = yield* server
          .callTool({
            name: "nish_pc_control",
            arguments: { route: "state", body: { compact: true } },
          })
          .pipe(
            Effect.provideService(McpInvocationContext.McpInvocationContext, unauthorizedInvocation),
            Effect.provideService(McpSchema.McpServerClient, internalClient),
          );
        expect(denied.isError).toBe(true);

        // 2. Authorized "control" caller invokes nish_pc_control and auto-forwards Claude Opus identity
        const result = yield* server
          .callTool({
            name: "nish_pc_control",
            arguments: { route: "state", body: { compact: true, fresh_ms: 50 } },
          })
          .pipe(
            Effect.provideService(McpInvocationContext.McpInvocationContext, invocation),
            Effect.provideService(McpSchema.McpServerClient, internalClient),
          );

        expect(result.isError, JSON.stringify(result.content)).toBe(false);
        const firstBlock = result.content[0];
        expect(firstBlock?.type).toBe("text");
        const parsed = JSON.parse(firstBlock?.type === "text" ? firstBlock.text : "{}");
        expect(parsed.ok).toBe(true);
        expect(parsed.route).toBe("/state");
        expect(parsed.active_model).toBe("claude-opus-5-5 (claudeAgent)");
        expect(seenAuth).toBe("Bearer native-mcp-test-token-999");
        expect(seenModel).toBe("claude-opus-5-5 (claudeAgent)");
        expect(seenBody).toEqual({ compact: true, fresh_ms: 50 });
      } finally {
        if (prevEnv === undefined) delete process.env.NISH_PC_RUNTIME_STATE;
        else process.env.NISH_PC_RUNTIME_STATE = prevEnv;
        daemon.closeAllConnections();
        daemon.close();
        rmSync(dir, { recursive: true, force: true });
      }
    }),
  );
});
