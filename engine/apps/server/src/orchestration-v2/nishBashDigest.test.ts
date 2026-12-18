import { describe, expect, it } from "vite-plus/test";
import { digestBashOutput, DIGEST_MIN_CHARS } from "./nishBashDigest.ts";

const log = (lines: string[]) => ({ stdout: lines.join("\n"), stderr: "", interrupted: false, isImage: false });
const testRun = () => {
  const lines = Array.from({ length: 1300 }, (_, i) => `  ✓ case ${i} passes quietly with a long enough description line`);
  for (const at of [100, 400, 800, 1200]) lines[at] = `  ✗ case ${at} FAIL: expected 2 to equal 3`;
  lines.push(" Test Files  1 failed (1)", "      Tests  4 failed | 1296 passed (1300)");
  return log(lines);
};

describe("digestBashOutput", () => {
  it("keeps every failure, the start and the summary of a long test log, and points to the full log", () => {
    const out = digestBashOutput("npm test", testRun(), "/tmp/nish-command-logs/x.log")!;
    expect(out).not.toBeNull();
    for (const at of [100, 400, 800, 1200]) expect(out.stdout).toContain(`case ${at} FAIL`);
    expect(out.stdout).toContain("4 failed | 1296 passed");
    expect(out.stdout).toContain("/tmp/nish-command-logs/x.log");
    expect(out.stdout.length).toBeLessThan(testRun().stdout.length / 5);
  });
  it("never shortens a file printed or a search, however long", () => {
    expect(digestBashOutput("cat src/report.js", testRun(), "p")).toBeNull();
    expect(digestBashOutput("grep -rn add src", testRun(), "p")).toBeNull();
  });
  it("leaves short logs and images alone", () => {
    expect(digestBashOutput("npm test", log(["ok"]), "p")).toBeNull();
    expect(digestBashOutput("npm test", { ...testRun(), isImage: true }, "p")).toBeNull();
    expect("x".repeat(DIGEST_MIN_CHARS - 1).length).toBeLessThan(DIGEST_MIN_CHARS);
  });
  it("recognises the usual runners", () => {
    for (const c of ["vp test run src", "pnpm run build", "cargo test", "go test ./...", "pytest -q", "./gradlew check", "npx tsc --noEmit"])
      expect(digestBashOutput(c, testRun(), "p"), c).not.toBeNull();
  });
});
