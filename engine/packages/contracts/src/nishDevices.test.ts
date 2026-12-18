import { describe, expect, it } from "vite-plus/test";

import { AuthGrantScope } from "./auth.ts";
import {
  NISH_DEVICE_LEVEL_SCOPES,
  NishDeviceLevel,
  narrowScopes,
  nishDeviceLevelOf,
} from "./nishDevices.ts";

describe("NISH device levels", () => {
  it("each level holds every scope of the one below", () => {
    const levels = NishDeviceLevel.literals;
    for (let i = 1; i < levels.length; i++) {
      const below = NISH_DEVICE_LEVEL_SCOPES[levels[i - 1]!];
      const above = new Set(NISH_DEVICE_LEVEL_SCOPES[levels[i]!]);
      for (const scope of below) expect(above.has(scope), `${levels[i]} lacks ${scope}`).toBe(true);
    }
  });

  it("full is every grantable scope, so a new T3 scope fails here until it is placed", () => {
    expect([...NISH_DEVICE_LEVEL_SCOPES.full].toSorted()).toEqual(
      [...AuthGrantScope.literals].toSorted(),
    );
  });

  it("view cannot write, run, or change access", () => {
    for (const scope of NISH_DEVICE_LEVEL_SCOPES.view) expect(scope).toMatch(/:read$/);
  });

  it("only full may change who can reach the environment", () => {
    for (const level of ["view", "chat", "files", "agents"] as const)
      expect(NISH_DEVICE_LEVEL_SCOPES[level]).not.toContain("access:write");
  });

  it("reads a grant as the highest whole level, never higher", () => {
    expect(nishDeviceLevelOf(NISH_DEVICE_LEVEL_SCOPES.files)).toBe("files");
    const partial = [...NISH_DEVICE_LEVEL_SCOPES.files, "terminal:operate"];
    expect(nishDeviceLevelOf(partial)).toBe("files");
    expect(nishDeviceLevelOf([])).toBeNull();
    expect(nishDeviceLevelOf(["terminal:operate"])).toBeNull();
  });

  it("a move keeps only what both sides allow", () => {
    const moved = narrowScopes(NISH_DEVICE_LEVEL_SCOPES.full, NISH_DEVICE_LEVEL_SCOPES.chat);
    expect(nishDeviceLevelOf(moved)).toBe("chat");
    expect(narrowScopes(NISH_DEVICE_LEVEL_SCOPES.chat, NISH_DEVICE_LEVEL_SCOPES.full)).toEqual(
      NISH_DEVICE_LEVEL_SCOPES.chat,
    );
  });
});
