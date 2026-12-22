import { expect, it } from "vite-plus/test";

import { entryOf, isStale } from "./freshPage";

it("a page made by the engine before this one loads itself again, once for each build", () => {
  const old = entryOf(
    '<script type="module" src="http://127.0.0.1:3873/assets/index-CkJv1Bzl.js">',
  );
  const next = entryOf('<script type="module" crossorigin src="/assets/index-xQTwVhjL.js">');
  expect(old).toBe("/assets/index-CkJv1Bzl.js");
  expect(isStale(old, next, null)).toBe(true);
  expect(isStale(old, next, next)).toBe(false);
  expect(isStale(next, next, old)).toBe(false);
  expect(isStale(old, entryOf("<html></html>"), null)).toBe(false);
  expect(isStale(null, next, null)).toBe(false);
});
