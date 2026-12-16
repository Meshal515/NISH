import { grouped, toggleProvider } from "./accountView";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vite-plus/test";
import { AccountQuota } from "./AccountQuota";
import { usageText } from "./usageText";
it("keeps both account figures separate and follows the bar preference", () => {
  function row(remaining: number, showUsed: boolean) {
    return renderToStaticMarkup(createElement(AccountQuota, { remaining, showUsed })).replace(
      /<[^>]+>/g,
      "",
    );
  }
  expect(row(80, true)).toBe(`20% ${usageText.used}80% ${usageText.left}`);
  expect(row(35, true)).toBe(`65% ${usageText.used}35% ${usageText.left}`);
  expect(row(35, false)).toBe(`35% ${usageText.left}65% ${usageText.used}`);
});

it("remembers grouping independently for each provider", () => {
  const all = { full: false, exceptions: [] };
  const claude = toggleProvider(all, "claudeAgent");
  expect(grouped(claude, "claudeAgent")).toBe(true);
  expect(grouped(claude, "antigravity")).toBe(false);
  expect(toggleProvider(claude, "claudeAgent")).toEqual(all);
  const full = toggleProvider({ full: true, exceptions: [] }, "antigravity");
  expect(grouped(full, "antigravity")).toBe(false);
  expect(grouped(full, "claudeAgent")).toBe(true);
});
