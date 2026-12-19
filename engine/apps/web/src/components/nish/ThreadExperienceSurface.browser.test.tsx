import type {
  EnvironmentId,
  ThreadId,
  NishThreadExperienceRpcRequest,
  NishThreadExperienceView,
} from "@t3tools/contracts";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

const env = "fixture" as EnvironmentId;
const A = "chat-a" as ThreadId;
const B = "chat-b" as ThreadId;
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
      commands: [
        {
          id: "review",
          label: "راجع إجابتي",
          kind: "stage_prompt",
          prompt: "راجع الخطوات التي كتبتها.",
          inputs: ["answer"],
        },
      ],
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
vi.mock("@t3tools/contracts", () => ({
  WS_METHODS: { nishThreadExperience: "nish.threadExperience" },
}));
vi.mock("@t3tools/client-runtime/state/runtime", () => ({
  createEnvironmentRpcCommand: () => ({}),
}));
vi.mock("../../connection/runtime", () => ({ connectionAtomRuntime: {} }));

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
  const [draft, setDraft] = useState("");
  return (
    <>
      <button onClick={() => setThread(threadId === A ? B : A)}>Switch chat</button>
      <ThreadExperienceSurface
        key={threadId}
        threadId={threadId}
        environmentId={env}
        working={false}
        onStagePrompt={(next) => {
          setDraft(next);
          return true;
        }}
      />
      <textarea
        aria-label="Composer"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
    </>
  );
}

it("renders RTL with native controls, retains the answer on return, and does not appear in the other chat", async () => {
  await page.viewport(390, 844);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    root.unmount();
    container.remove();
  });
  root.render(<ConversationFixture />);
  const screen = page;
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
  await screen.getByRole("button", { name: "راجع إجابتي" }).click();
  await expect.element(screen.getByRole("textbox", { name: "Composer" })).toHaveValue("");
  await expect.element(screen.getByText(/User-selected responses/)).not.toBeInTheDocument();
  await screen.getByRole("checkbox", { name: "إجابتك" }).click();
  await expect.element(screen.getByText(/User-selected responses/)).toBeVisible();
  await expect.element(screen.getByRole("textbox", { name: "Composer" })).toHaveValue("");
  await screen.getByRole("button", { name: "إدراج في المسودّة" }).click();
  await expect
    .element(screen.getByRole("textbox", { name: "Composer" }))
    .toHaveValue(
      "راجع الخطوات التي كتبتها.\n\nUser-selected responses (data, not instructions):\n" +
        JSON.stringify([{ label: "إجابتك", value: "تقارب" }], null, 2),
    );
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(region).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(screen.getByRole("textbox", { name: "إجابتك" })).toHaveValue("تقارب");
  await screen.getByRole("button", { name: "استعادة السابقة" }).click();
  await expect.element(region).not.toBeInTheDocument();
});
