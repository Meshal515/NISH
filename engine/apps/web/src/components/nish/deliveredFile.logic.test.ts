import { describe, expect, it } from "vite-plus/test";

import { standsAlone } from "./deliveredFile.logic";

const at = (text: string) => {
  const start = text.indexOf("[");
  return standsAlone(text, start, text.indexOf(")") + 1);
};

describe("a delivered file", () => {
  it("is a link alone on its line", () => {
    expect(at("Here it is:\n\n[demo.pdf](/w/demo.pdf)\n\nDone")).toBe(true);
    expect(at("- **[demo.md](demo.md)**")).toBe(true);
    expect(at("1. [demo.md](demo.md)")).toBe(true);
  });
  it("is not a file named in a sentence or a table", () => {
    expect(at("See [demo.md](demo.md) for details")).toBe(false);
    expect(at("| [demo.md](demo.md) | 3 KB |")).toBe(false);
  });
});
