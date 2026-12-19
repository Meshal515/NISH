import { expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { NishInteractiveBlock } from "./InteractiveBlock";

const code = JSON.stringify({
  kind: "form",
  title: "Study plan",
  fields: [
    { id: "length", kind: "slider", label: "Minutes", min: 0, max: 60, defaultValue: 10 },
    { id: "topic", kind: "text", label: "Topic", defaultValue: "" },
  ],
  submitLabel: "Use this plan",
});

it("retains repeated changes through a source round-trip and hands off final values", async () => {
  const onSubmitToAgent = vi.fn();
  await using screen = await render(
    <NishInteractiveBlock code={code} onSubmitToAgent={onSubmitToAgent} />,
    { router: false },
  );
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!set) throw new Error("Missing native input value setter");
  const change = async (selector: string, value: string) => {
    const input = screen.container.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`Missing input ${selector}`);
    await act(() => {
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  await change('input[type="range"]', "20");
  await change('input[type="range"]', "30");
  await change('input[type="text"]', "Geometry");
  await change('input[type="text"]', "Analytic geometry");
  await screen.getByRole("button", { name: /Show source|عرض المصدر/ }).click();
  await expect.element(screen.getByRole("slider")).not.toBeInTheDocument();
  await screen.getByRole("button", { name: /Show interactive view|عرض البطاقة التفاعلية/ }).click();

  await screen.getByRole("button", { name: "Use this plan" }).click();
  expect(onSubmitToAgent).toHaveBeenCalledExactlyOnceWith(
    "Study plan\n- Minutes: 30\n- Topic: Analytic geometry",
  );
});

it("does not claim draft insertion if there is no available composer", async () => {
  await using screen = await render(<NishInteractiveBlock code={code} />, { router: false });
  await screen.getByRole("button", { name: "Use this plan" }).click();
  await expect
    .poll(() => screen.container.querySelector('[role="status"]')?.textContent)
    .toMatch(/weren’t added|ما أُضيفت اختياراتك/);
  expect(screen.container.querySelector("[data-nish-interactive-sent]")).toBeNull();
});
