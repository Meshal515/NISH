import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { NISH_ABILITIES, nishCapabilities } from "./awareness.ts";

// Every tool name the engine defines, read from its sources.
function definedTools(dir: string, found = new Set<string>()): Set<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) definedTools(path, found);
    else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name))
      for (const m of readFileSync(path, "utf8").matchAll(
        /(?:Tool\.make\(\s*|_TOOL_NAME = )"([a-z0-9_]+)"/g,
      ))
        found.add(m[1]!);
  }
  return found;
}

describe("NISH awareness", () => {
  it("names only tools the engine has", () => {
    const defined = definedTools(join(import.meta.dirname, ".."));
    definedTools(join(import.meta.dirname, "../../../../packages/shared/src"), defined);
    const missing = NISH_ABILITIES.flatMap((a) => a.tools).filter((t) => !defined.has(t));
    expect(missing).toEqual([]);
  });

  it("states the approval rule and stays small", () => {
    const text = nishCapabilities();
    expect(text).toContain("tap on NISH's own screen");
    expect(Buffer.byteLength(text)).toBeLessThan(5_000);
  });
});
