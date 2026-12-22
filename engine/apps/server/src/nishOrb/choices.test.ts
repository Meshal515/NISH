import { ProviderInstanceId, type ModelSelection, type ServerProvider } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { orbChoices, orbSelection } from "./choices.ts";

const model = (slug: string, more: object = {}) => ({
  slug,
  name: slug,
  isCustom: false,
  capabilities: {
    optionDescriptors: [
      { id: "fast", label: "Fast", type: "boolean" },
      {
        id: "effort",
        label: "Effort",
        type: "select",
        options: [
          { id: "medium", label: "Medium" },
          { id: "high", label: "High", isDefault: true },
        ],
      },
    ],
  },
  ...more,
});
const account = (id: string, more: object = {}) =>
  ({
    instanceId: id,
    driver: "claudeAgent",
    displayName: id,
    enabled: true,
    installed: true,
    auth: { status: "authenticated" },
    models: [model("opus"), model("old", { isLegacy: true })],
    ...more,
  }) as unknown as ServerProvider;
const all = [
  account("first", { accentColor: "#e08a68" }),
  account("off", { enabled: false }),
  account("signed-out", { auth: { status: "unauthenticated" } }),
  account("gemini", { models: [model("flash", { capabilities: null })] }),
];

describe("the circle's picker", () => {
  it("offers only accounts that can answer, with their models and how hard each thinks", () => {
    expect(orbChoices(all).accounts.map((item) => item.id)).toEqual(["first", "gemini"]);
    expect(orbChoices(all).accounts[0]).toEqual({
      id: "first",
      name: "first",
      driver: "claudeAgent",
      color: "#e08a68",
      models: [
        {
          id: "opus",
          name: "opus",
          efforts: [
            { id: "medium", name: "Medium" },
            { id: "high", name: "High" },
          ],
          effort: "high",
        },
      ],
    });
    expect(orbChoices(all).accounts[1]?.models[0]).toMatchObject({ efforts: [], effort: null });
  });

  it("changes the effort and leaves the model's other options", () => {
    const current: ModelSelection = {
      instanceId: ProviderInstanceId.make("first"),
      model: "opus",
      options: [
        { id: "fast", value: true },
        { id: "effort", value: "high" },
      ],
    };
    expect(
      orbSelection(all, { account: "first", model: "opus", effort: "medium" }, current),
    ).toEqual({
      ...current,
      options: [
        { id: "fast", value: true },
        { id: "effort", value: "medium" },
      ],
    });
    // Another model starts from its own defaults.
    expect(orbSelection(all, { account: "gemini", model: "flash" }, current)).toEqual({
      instanceId: "gemini",
      model: "flash",
    });
  });

  it("refuses what is not offered", () => {
    expect(orbSelection(all, { account: "off", model: "opus" }, null)).toBeNull();
    expect(orbSelection(all, { account: "first", model: "gone" }, null)).toBeNull();
    expect(
      orbSelection(all, { account: "gemini", model: "flash", effort: "high" }, null),
    ).toBeNull();
  });
});
