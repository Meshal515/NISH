import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { make } from "./McpToolExposure.ts";

it.effect("resolves Arabic app terms without listing a disabled tool", () =>
  Effect.gen(function* () {
    const exposure = make(
      () => [
        { name: "nish_freedom", description: "Personal app customization", inputSchema: {} },
        { name: "t3_canvas_brief", description: "Read your linked project board", inputSchema: {} },
        {
          name: "t3_canvas_edit",
          description: "Change the project board",
          inputSchema: {},
          isEnabled: () => false,
        },
      ],
      () => Effect.void,
    );
    expect((yield* exposure.search("session", "حُرِّيّة")).map((tool) => tool.name)).toEqual([
      "nish_freedom",
    ]);
    expect((yield* exposure.search("session", "اعرض الكانفاس")).map((tool) => tool.name)).toEqual([
      "t3_canvas_brief",
    ]);
    expect((yield* exposure.search("session", "canvas")).map((tool) => tool.name)).toEqual([
      "t3_canvas_brief",
    ]);
    expect(exposure.isListed("session", "t3_canvas_edit")).toBe(false);
    expect(exposure.isListed("other-account-session", "nish_freedom")).toBe(false);
  }),
);
