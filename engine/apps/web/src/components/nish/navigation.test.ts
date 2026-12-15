import { describe, expect, it } from "vite-plus/test";
import { isPhoneChat, phoneDestination } from "./navigation";

describe("phone navigation", () => {
  it.each([
    ["/", 0], ["/draft/example", 0], ["/local/chat-id", 0],
    ["/nish/project", 1], ["/nish/projects", 1], ["/nish/vault", 2], ["/nish/account", 3],
    ["/nish/projector", -1], ["/nish/canvas", -1], ["/settings/appearance", -1], ["/usage", -1],
  ] as const)("selects the correct tab on %s", (path, expected) => {
    expect(phoneDestination(path)).toBe(expected);
  });
  it.each([
    ["/", false], ["/new", false], ["/draft/example", false], ["/local/chat-id", true], ["/threads/a/b", true],
    ["/nish/projects", false], ["/settings/appearance", false], ["/projects/one", false],
  ] as const)("knows whether %s is a chat", (path, expected) => {
    expect(isPhoneChat(path)).toBe(expected);
  });
});
