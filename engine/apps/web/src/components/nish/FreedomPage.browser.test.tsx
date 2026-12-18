import type { NishFreedomRpcRequest, NishFreedomStatus } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { coveredControls, settled } from "../../../test/hittable";

const calls: NishFreedomRpcRequest[] = [];
const pending = {
  id: "r1",
  action: "apply" as const,
  summary: "Images through my own subscription, in chat",
  args: { built: "/root/.nish/freedom/builds/images", id: "images-1" },
  askedAt: "2026-12-18T00:00:00.000Z",
  askedBy: null,
};
let current: NishFreedomStatus = {
  source: {
    enabled: true,
    branch: "mine",
    head: "abc",
    baseVersion: "beta-55",
    dirty: false,
    personalRemote: null,
    ownCommits: 3,
  },
  engine: { runningOwnBuild: false, active: null, setAside: null },
  buildCommit: null,
  pending: [pending],
  done: [
    {
      id: "d1",
      action: "apply",
      summary: "Images",
      args: {},
      result: "Build images-1 applied.",
      at: "2026-12-18T00:00:00.000Z",
      by: "claude-haiku-4-5 (claudeAgent)",
      undo: "available",
    },
  ],
};

vi.mock("../../state/environments", () => ({
  usePrimaryEnvironment: () => ({ environmentId: "env-1" }),
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand:
    () =>
    async ({ input }: { input: NishFreedomRpcRequest }) => {
      calls.push(input);
      if (input.type === "approve") current = { ...current, pending: [] };
      return {
        _tag: "Success",
        value: {
          status: current,
          done: input.type === "approve" ? "Build images-1 applied." : null,
        },
      };
    },
}));
vi.mock("./Page", async (original) => {
  const actual = await original<typeof import("./Page")>();
  return {
    ...actual,
    NishPage: ({ children }: { children: unknown }) => <main>{children as never}</main>,
  };
});

const { FreedomPage } = await import("./FreedomPage");

it("shows what a model asked, with its exact arguments, and runs it only when the person approves", async () => {
  await page.viewport(390, 844);
  await using screen = await render(<FreedomPage />);
  await expect
    .element(screen.getByText("Images through my own subscription, in chat"))
    .toBeVisible();
  await expect
    .element(screen.getByText(/built: \/root\/\.nish\/freedom\/builds\/images/))
    .toBeVisible();
  expect(calls).toEqual([{ type: "status" }]);
  await settled();
  expect(coveredControls(document.body)).toEqual([]);

  await screen.getByRole("button", { name: "Approve" }).click();
  expect(calls.at(-1)).toEqual({ type: "approve", requestId: "r1" });
  await expect.element(screen.getByRole("status")).toHaveTextContent("Build images-1 applied.");
  await expect.element(screen.getByText("Nothing right now.")).toBeVisible();
});

it("warns when the copy lives on this device only", async () => {
  await using screen = await render(<FreedomPage />);
  await expect.element(screen.getByText(/on this device only/)).toBeVisible();
});

it("lists what a model changed, with which model, and undoes it from its button", async () => {
  await using screen = await render(<FreedomPage />);
  await expect.element(screen.getByText("claude-haiku-4-5 (claudeAgent)")).toBeVisible();
  await screen.getByRole("button", { name: "Undo" }).click();
  expect(calls.at(-1)).toEqual({ type: "undo", entryId: "d1" });
});
