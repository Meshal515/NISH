import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { phoneMicKey } from "./MicButton";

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
