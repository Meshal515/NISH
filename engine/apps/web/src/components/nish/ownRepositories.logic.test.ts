import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { checkoutOf, matchesQuery, repositoryKey } from "./ownRepositories.logic";

const phone = EnvironmentId.make("phone");
const project = (remoteUrl: string, environmentId = phone) => ({
  environmentId,
  repositoryIdentity: {
    canonicalKey: "github.com/me/fork-parent",
    locator: { source: "git-remote" as const, remoteName: "origin", remoteUrl },
  },
});

describe("own repositories", () => {
  it("names a repository the same way however its address is written", () => {
    for (const url of [
      "https://github.com/Me/App.git",
      "https://token@github.com/me/app/",
      "git@github.com:me/app.git",
      "ssh://git@github.com/me/app",
    ])
      expect(repositoryKey(url)).toBe("github.com/me/app");
  });

  it("finds the checkout on this machine only", () => {
    const here = project("git@github.com:me/app.git");
    const there = project("git@github.com:me/app.git", EnvironmentId.make("pc"));
    const wanted = { url: "https://github.com/me/app.git" };
    expect(checkoutOf(wanted, [there, here], phone)).toBe(here);
    expect(checkoutOf(wanted, [there], phone)).toBeNull();
    expect(checkoutOf({ url: "https://github.com/me/app-2.git" }, [here], phone)).toBeNull();
  });

  it("matches words in any order", () => {
    expect(matchesQuery(["me/desert-run", "A camel game"], "camel run")).toBe(true);
    expect(matchesQuery(["me/desert-run", null], "camel")).toBe(false);
    expect(matchesQuery(["me/desert-run"], "")).toBe(true);
  });
});
