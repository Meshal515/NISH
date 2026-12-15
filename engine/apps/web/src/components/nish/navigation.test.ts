import { describe, expect, it } from "vite-plus/test";
import { phoneDestination } from "./navigation";

describe("phone navigation", () => {
  it.each([
    ["/", 0], ["/draft/example", 0], ["/local/chat-id", 0],
    ["/nish/project", 1], ["/nish/projects", 1], ["/nish/vault", 2], ["/nish/account", 3],
    ["/nish/projector", -1], ["/nish/canvas", -1], ["/settings/appearance", -1], ["/usage", -1],
  ] as const)("selects the correct tab on %s", (path, expected) => {
    expect(phoneDestination(path)).toBe(expected);
  });
});
