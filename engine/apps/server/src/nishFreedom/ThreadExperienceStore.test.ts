import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vite-plus/test";
import type { NishThreadExperienceDefinition, ThreadId } from "@t3tools/contracts";
import { ThreadExperienceStore } from "./ThreadExperienceStore.ts";

const A = "chat-a" as ThreadId;
const B = "chat-b" as ThreadId;
const notebook: NishThreadExperienceDefinition = {
  version: 1,
  title: "دفتر التحليل",
  blocks: [
    { id: "answer", kind: "input", label: "إجابتك" },
    { id: "done", kind: "toggle", label: "راجعت" },
  ],
};
const revision = { ...notebook, title: "مراجعة الأخطاء" };
const answer = {
  type: "respond",
  threadId: A,
  baseRevision: 1,
  blockId: "answer",
  previous: null,
  value: "لكل إبسلون موجب",
} as const;
const fixture = (test: (dir: string, store: ThreadExperienceStore) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "nish-thread-surface-"));
  try {
    test(dir, new ThreadExperienceStore(dir));
  } finally {
    rmSync(dir, { recursive: true });
  }
};

it("reopens and restores the actual persisted revision with separate answers without modifying B", () =>
  fixture((dir, store) => {
    assert.equal(store.revise(A, 0, notebook).revision, 1);
    store.operate(answer);
    store.revise(A, 1, revision);
    const reopened = new ThreadExperienceStore(dir);
    assert.equal(reopened.operate({ type: "read", threadId: A }).responses.answer, answer.value);
    const restored = reopened.operate({
      type: "restore",
      threadId: A,
      baseRevision: 2,
      targetRevision: 1,
    });
    assert.equal(restored.current.revision, 3);
    assert.deepEqual(restored.current.definition, notebook);
    assert.equal(restored.responses.answer, answer.value);
    assert.equal(reopened.layout(B).definition, null);
  }));

it("rejects stale layout, stale response, wrong type and duplicate stable IDs", () =>
  fixture((_dir, store) => {
    store.revise(A, 0, notebook);
    store.operate(answer);
    assert.throws(() => store.operate(answer), /another view/);
    assert.throws(
      () => store.operate({ ...answer, previous: answer.value, value: true }),
      /not supported/,
    );
    assert.throws(() => store.revise(A, 0, revision), /changed/);
    assert.throws(
      () => store.revise(A, 1, { ...notebook, blocks: [...notebook.blocks, ...notebook.blocks] }),
      /unique/,
    );
    assert.equal(store.layout(A).revision, 1);
  }));
