import type {
  EnvironmentId,
  ThreadId,
  NishThreadExperienceRpcRequest,
  NishThreadExperienceView,
} from "@t3tools/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { ThreadExperienceRoute, type ThreadExperienceTransport } from "./ThreadExperienceRoute";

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
function createExperienceFixture() {
  const calls: NishThreadExperienceRpcRequest[] = [];
  let current = notebook;
  let holdNextRead: (() => Promise<void>) | undefined;
  const requestExperience: ThreadExperienceTransport = async ({ input }) => {
    calls.push(input);
    if (input.type === "read") {
      // Capture before blocking and deliberately ignore abort to exercise React's stale-result guard.
      const snapshot = input.threadId === A ? current : empty;
      const hold = holdNextRead;
      holdNextRead = undefined;
      await hold?.();
      return snapshot;
    }
    if (input.threadId !== A) return empty;
    if (input.type === "restore") current = empty;
    else if (input.value !== null) {
      current = { ...current, responses: { ...current.responses, [input.blockId]: input.value } };
    }
    return current;
  };
  return {
    calls,
    requestExperience,
    read: () => current,
    replace: (next: NishThreadExperienceView) => {
      current = next;
    },
    pauseNextRead: () => {
      let waiting = false;
      let release: (() => void) | undefined;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      holdNextRead = () => {
        waiting = true;
        return pending;
      };
      return { waiting: () => waiting, release: () => release?.() };
    },
  };
}

function ConversationFixture({
  requestExperience,
}: {
  readonly requestExperience: ThreadExperienceTransport;
}) {
  const [threadId, setThread] = useState(A);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState(false);
  return (
    <>
      <button onClick={() => setThread(threadId === A ? B : A)}>Switch chat</button>
      <button aria-pressed={working} onClick={() => setWorking(!working)}>
        Toggle agent work
      </button>
      <ThreadExperienceRoute
        isArabic
        dir="rtl"
        requestExperience={requestExperience}
        threadId={threadId}
        environmentId={env}
        working={working}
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
  const fixture = createExperienceFixture();
  await using screen = await render(
    <ConversationFixture requestExperience={fixture.requestExperience} />,
    { locale: false, router: false },
  );
  const region = screen.getByRole("region", { name: "تجربة هذه المحادثة" });
  await expect.element(region).toHaveAttribute("dir", "rtl");
  await expect.element(screen.getByRole("textbox", { name: "Composer" })).toBeVisible();
  await screen.getByRole("textbox", { name: "إجابتك" }).fill("تقارب");
  await screen.getByRole("button", { name: "حفظ الإجابة" }).click();
  await expect.element(screen.getByRole("button", { name: "حفظ الإجابة" })).toBeDisabled();
  expect(fixture.calls).toContainEqual({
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

it("ignores stale refreshes after saving or switching chats and revalidates once after a write", async () => {
  const fixture = createExperienceFixture();
  await using screen = await render(
    <ConversationFixture requestExperience={fixture.requestExperience} />,
    { locale: false, router: false },
  );
  const region = screen.getByRole("region", { name: "تجربة هذه المحادثة" });
  await expect.element(region).toBeVisible();
  const reads = () =>
    fixture.calls.filter((call) => call.type === "read" && call.threadId === A).length;
  const initialReads = reads();

  const stale = fixture.pauseNextRead();
  window.dispatchEvent(new Event("focus"));
  await expect.poll(stale.waiting).toBe(true);
  await screen.getByRole("textbox", { name: "إجابتك" }).fill("إجابة جديدة");
  const save = screen.getByRole("button", { name: "حفظ الإجابة" });
  await save.click();
  await expect.poll(() => fixture.read().responses.answer).toBe("إجابة جديدة");
  await expect.element(save).toBeDisabled();
  stale.release();
  await expect.poll(reads).toBe(initialReads + 2);
  await expect.element(save).toBeDisabled();

  const abandoned = fixture.pauseNextRead();
  window.dispatchEvent(new Event("focus"));
  await expect.poll(abandoned.waiting).toBe(true);
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(region).not.toBeInTheDocument();
  abandoned.release();
  await expect
    .poll(() => fixture.calls.some((call) => call.type === "read" && call.threadId === B))
    .toBe(true);
  await expect.element(region).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Switch chat" }).click();
  await expect.element(screen.getByRole("textbox", { name: "إجابتك" })).toHaveValue("إجابة جديدة");
});

it("revalidates the agent's final revision even when an older poll is pending", async () => {
  const fixture = createExperienceFixture();
  await using screen = await render(
    <ConversationFixture requestExperience={fixture.requestExperience} />,
    { locale: false, router: false },
  );
  await expect.element(screen.getByText(notebook.current.definition!.title)).toBeVisible();
  const oldPoll = fixture.pauseNextRead();
  const toggle = screen.getByRole("button", { name: "Toggle agent work" });
  await toggle.click();
  await expect.poll(oldPoll.waiting).toBe(true);
  const finalTitle = "آخر تعديل للوكيل";
  fixture.replace({
    ...notebook,
    current: {
      ...notebook.current,
      revision: 2,
      definition: { ...notebook.current.definition!, title: finalTitle },
    },
  });
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
  oldPoll.release();
  await expect.element(screen.getByText(finalTitle)).toBeVisible();
});
