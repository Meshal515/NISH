import type { ProviderOptionDescriptor } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { buildTraitsTriggerDisplay, getDescriptorStringValue } from "./modelTraits.ts";

describe("buildTraitsTriggerDisplay", () => {
  it.each([
    { currentValue: undefined, defaultValue: undefined, value: null, label: "Thinking" },
    { currentValue: undefined, defaultValue: "high", value: "high", label: "High" },
    { currentValue: "low", defaultValue: undefined, value: "low", label: "Low" },
    { currentValue: "max", defaultValue: "high", value: "max", label: "Max" },
    { id: "effort", currentValue: undefined, defaultValue: undefined, value: null, label: "" },
  ])("labels Pi thinking without inventing a selection: $label ($value)", (input) => {
    const descriptor: Extract<ProviderOptionDescriptor, { type: "select" }> = {
      id: input.id ?? "thinking",
      label: "Thinking",
      type: "select",
      options: ["low", "high", "max"].map((id) => ({
        id,
        label: id[0]!.toUpperCase() + id.slice(1),
        ...(id === input.defaultValue ? { isDefault: true } : {}),
      })),
      ...(input.currentValue ? { currentValue: input.currentValue } : {}),
    };

    expect(
      buildTraitsTriggerDisplay({
        descriptors: [descriptor],
        primarySelectDescriptorId: descriptor.id,
        ultrathinkPromptControlled: false,
      }).label,
    ).toBe(input.label);
    expect(getDescriptorStringValue(descriptor)).toBe(input.value);
  });
});

describe("service speed selected in the composer", () => {
  const select = (id: string, label: string, currentValue: string): ProviderOptionDescriptor => ({
    id: "serviceTier",
    type: "select",
    label: "Speed",
    currentValue,
    options: [{ id: "default", label: "Standard", isDefault: true }, { id, label }],
  });
  const input = { primarySelectDescriptorId: null, ultrathinkPromptControlled: false };
  it.each([
    ["priority", "Priority", "priority", "Fast"],
    ["priority", "Fast", "fast", "Fast"],
    ["rapid", "Fast", "rapid", "Fast"],
    ["ultrafast", "Ultrafast", "ultrafast", "Ultrafast"],
    ["breakfast", "Breakfast", "breakfast", null],
    ["priority", "Fast", "default", null],
  ] as const)("maps %s (%s), selected %s", (id, label, selected, expected) => {
    const descriptors = [select(id, label, selected)];
    expect(buildTraitsTriggerDisplay({ ...input, descriptors }).speedLabel).toBe(expected);
  });
  it("keeps reported speed within its account and model, and respects an explicit override", () => {
    const descriptors = [select("priority", "Fast", "default")];
    const modelSelection = { instanceId: "account-a" as never, model: "small" };
    const reportedModelSelection = { ...modelSelection, options: [{ id: "serviceTier", value: "priority" }] };
    const settings = { ...input, descriptors, modelSelection, reportedModelSelection };
    expect(buildTraitsTriggerDisplay(settings).speedLabel).toBe("Fast");
    for (const change of [{ instanceId: "account-b" as never }, { model: "large" },
      { options: [{ id: "serviceTier", value: "default" }] }]) {
      expect(buildTraitsTriggerDisplay({ ...settings, modelSelection: { ...modelSelection, ...change } }).speedLabel).toBeNull();
    }
  });
});
