import { describe, expect, it } from "vite-plus/test";
import { parseGhHostsLogin } from "./connectGithubMcp.ts";

describe("parseGhHostsLogin", () => {
  it("extracts the active github.com username from gh hosts.yml", () => {
    const sample = `github.com:\n    git_protocol: https\n    users:\n        Meshal515:\n    user: Meshal515\n`;
    expect(parseGhHostsLogin(sample)).toBe("Meshal515");
  });

  it("returns null when github.com is not signed in", () => {
    expect(parseGhHostsLogin("")).toBeNull();
    expect(parseGhHostsLogin("enterprise.example.com:\n    user: alice\n")).toBeNull();
  });
});
