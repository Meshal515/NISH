import { assert, it } from "@effect/vitest";

import { isSlashCommandMessage } from "../orchestration-v2/ContextHandoffDelivery.ts";
import { isNishGo, nishGoOrder } from "./nishGo.ts";

it("/nishgo is an order for the phone, not a command of the provider", () => {
  assert.isTrue(isNishGo("/nishgo افتح قوقل بلاي"));
  assert.isTrue(isNishGo("  /NishGo"));
  assert.isFalse(isNishGo("/nishgold x"));
  assert.isFalse(isNishGo("اكتب /nishgo"));
  assert.strictEqual(nishGoOrder("/nishgo افتح قوقل بلاي\nثم احذفه"), "افتح قوقل بلاي\nثم احذفه");
  assert.include(nishGoOrder("/nishgo"), "Ask me");
  assert.isFalse(isSlashCommandMessage({ role: "user", text: "/nishgo open" }));
  assert.isTrue(isSlashCommandMessage({ role: "user", text: "/compact" }));
});
