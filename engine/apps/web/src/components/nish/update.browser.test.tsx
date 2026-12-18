import { describe, expect, it } from "vite-plus/test";
import "~/index.css";

import { render } from "../../../test/render";
import { NishUpdateMark, startNishUpdate, useNishUpdate } from "./update";

function Probe() {
  const version = useNishUpdate();
  return version ? (
    <button type="button" onClick={startNishUpdate}>
      {`Update to ${version}`}
      <NishUpdateMark />
    </button>
  ) : (
    <span>up to date</span>
  );
}

describe("NISH update mark", () => {
  it("appears when the app reports a newer version, and a tap opens its update sheet", async () => {
    let pending = "";
    let opened = 0;
    const w = window as unknown as { NishNative?: unknown };
    w.NishNative = { updateVersion: () => pending, update: () => (opened += 1) };
    try {
      await using screen = await render(<Probe />);
      await expect.element(screen.getByText("up to date")).toBeVisible();
      pending = "1.0.56";
      window.dispatchEvent(new Event("nish-update"));
      const button = screen.getByRole("button", { name: /Update to 1\.0\.56/ });
      await expect.element(button).toBeVisible();
      await button.click();
      expect(opened).toBe(1);
    } finally {
      delete w.NishNative;
    }
  });
});
