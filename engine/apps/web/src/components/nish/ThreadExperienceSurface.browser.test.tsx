import {
  EnvironmentId,
  ThreadId,
  type NishThreadExperienceRpcRequest,
  type NishThreadExperienceView,
} from "@t3tools/contracts";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";

const env = EnvironmentId.make("fixture");
const A = ThreadId.make("chat-a");
const B = ThreadId.make("chat-b");
const empty: NishThreadExperienceView = {
  current: { revision: 0, definition: null, source: "restore" },
  history: [],
  responses: {},
};
const notebook: NishThreadExperienceView = {
  current: {
    revision: 1,
    source: "model",
    definition: {
      version: 1,
      title: "مراجعة التحليل",
      blocks: [
        { kind: "input", id: "answer", label: "إجابتك" },
        { kind: "toggle", id: "done", label: "راجعت الإجابة" },
      ],
    },
  },
  history: [{ revision: 0, label: "Chat" }],
  responses: {},
};
const calls: NishThreadExperienceRpcRequest[] = [];
let current = notebook;
vi.mock("./text", () => ({
  useNishText: () => ({ isArabic: true, dir: "rtl" }),
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand:
    () =>
    async ({ input }: { input: NishThreadExperienceRpcRequest }) => {
      calls.push(input);
      if (input.threadId === A && input.type === "respond")
        current = {
          ...current,
          responses: { ...current.responses, [input.blockId]: input.value as string | boolean },
        };
      if (input.threadId === A && input.type === "restore") current = empty;
      return { _tag: "Success", value: input.threadId === A ? current : empty };
    },
}));

const { ThreadExperienceSurface } = await import("./ThreadExperienceSurface");

function ConversationFixture() {
  const [threadId, setThread] = useState(A);
  return (
    <>
      <button onClick={() => setThread(threadId === A ? B : A)}>Switch chat</button>
      <ThreadExperienceSurface
        key={threadId}
        threadId={threadId}
        environmentId={env}
        working={false}
      />
      <textarea aria-label="Composer" />
    </>
  );
}

it("renders RTL with native controls, retains the answer on return, and does not appear in the other chat", async () => {
  await page.viewport(390, 844);
  await using screen = await render(<ConversationFixture />);
  const region = screen.getByRole("region", { name: "تجربة هذه المحادثة" });
  await expect.element(region).toHaveAttribute("dir", "rtl");
  await expect.element(screen.getByRole("textbox", { name: "Composer" })).toBeVisible();
  await screen.getByRole("textbox", { name: "إجابتك" }).fill("تقارب");
  await screen.getByRole("button", { name: "حفظ الإجابة" }).click();
  await expect.element(screen.getByRole("button", { name: "حفظ الإجابة" })).toBeDisabled();
  expect(calls).toContainEqual({
    type: "respond",
    threadId: A,
    baseRevision: 1,
    blockId: "answer",
    previous: null,
    value: "تقارب",
  });
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(region).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(screen.getByRole("textbox", { name: "إجابتك" })).toHaveValue("تقارب");
  await screen.getByRole("button", { name: "استعادة السابقة" }).click();
  await expect.element(region).not.toBeInTheDocument();
});
