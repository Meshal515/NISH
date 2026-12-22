import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { applyDictationPartial, phoneMicKey, type DictationDraftState } from "./MicButton";

describe("phoneMicKey", () => {
  it("never collides with the sibling ComposerFooterPrimaryActions key on active or draft threads", () => {
    const envId = "3f4a7d13-49c9-4bb1-aee9-eae5738cfe89";
    const threadId = "ca183b39-f79e-4866-9d81-93967ca97c28";
    const activePrimaryKey = `${envId}:${threadId}`;
    const draftPrimaryKey = `${envId}:new`;

    expect(phoneMicKey(activePrimaryKey)).not.toBe(activePrimaryKey);
    expect(phoneMicKey(draftPrimaryKey)).not.toBe(draftPrimaryKey);
    expect(phoneMicKey(`draft:${threadId}`)).not.toBe(draftPrimaryKey);
    expect(phoneMicKey(activePrimaryKey)).not.toBe(phoneMicKey(`${envId}:other-thread`));
  });

  it("is used by ChatComposer so NishMicButton and ComposerFooterPrimaryActions stay distinct siblings", () => {
    const composerPath = resolve(import.meta.dirname, "../chat/ChatComposer.tsx");
    const source = readFileSync(composerPath, "utf8");
    expect(source).toContain("key={phoneMicKey(dictationOwnerKey)}");
    expect(source).not.toMatch(/<NishMicButton[\s\S]{0,120}\bkey=\{dictationOwnerKey\}/);
  });
});

describe("applyDictationPartial", () => {
  it("does not duplicate dictated phrases when the editor normalizes whitespace", () => {
    const state: DictationDraftState = { base: "مرحبا", shown: "", skip: "", written: "مرحبا", lastSpoken: "" };
    const first = applyDictationPartial(state, "وبعد فترة", "مرحبا ");
    expect(first).toBe("مرحبا وبعد فترة");
    // Editor strips or adjusts trailing whitespace — must NOT trigger a fake user edit and repeat words.
    const second = applyDictationPartial(state, "وبعد فترة ما يلقط كلام", "مرحبا  وبعد فترة ");
    expect(second).toBe("مرحبا وبعد فترة ما يلقط كلام");
  });

  it("preserves manual edits made while recording without replaying earlier spoken words", () => {
    const state: DictationDraftState = { base: "", shown: "", skip: "", written: "", lastSpoken: "" };
    expect(applyDictationPartial(state, "أول جملة", "")).toBe("أول جملة");
    const afterManual = applyDictationPartial(state, "أول جملة وثاني جملة", "أول جملة (تعديل)");
    expect(afterManual).toBe("أول جملة (تعديل) وثاني جملة");
  });

  it("writes the names the recognizer misses, and keeps following the sentence", () => {
    const state: DictationDraftState = { base: "", shown: "", skip: "", written: "", lastSpoken: "" };
    const first = applyDictationPartial(state, "ارفعه على جيت اب", "");
    expect(first).toBe("ارفعه على GitHub");
    expect(applyDictationPartial(state, "ارفعه على جيت اب الآن", first)).toBe("ارفعه على GitHub الآن");
    expect(applyDictationPartial(state, "ارفعه على جيت اب الآن بسرعة", "ارفعه على GitHub الآن!")).toBe(
      "ارفعه على GitHub الآن! بسرعة",
    );
  });
});
