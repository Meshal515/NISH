// oxlint-disable effecttsgo/node-builtin-import
import * as NodeFS from "node:fs";
import { EventEmitter } from "node:events";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import {
  networkInterfaces,
  parseShareFile,
  reachedThroughSharedAddress,
  reportOtherDevices,
} from "./nishShare.ts";

let dir: string;
let file: string;
beforeEach(() => {
  dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "nish-share-"));
  file = NodePath.join(dir, "share");
});
afterEach(() => NodeFS.rmSync(dir, { recursive: true, force: true }));

describe("the phone's shared addresses", () => {
  it("reads one interface and address a line and drops anything else", () => {
    expect(parseShareFile("wlan0 192.168.1.20\n\nbroken\ntun0 not-an-address\ntun0 100.101.1.2\n")).toEqual([
      { name: "wlan0", address: "192.168.1.20" },
      { name: "tun0", address: "100.101.1.2" },
    ]);
  });

  it("lists them as the machine's interfaces", () => {
    NodeFS.writeFileSync(file, "wlan0 192.168.1.20\n");
    expect(networkInterfaces(file).wlan0?.[0]).toMatchObject({
      address: "192.168.1.20",
      family: "IPv4",
      internal: false,
    });
    expect(networkInterfaces(NodePath.join(dir, "missing"))).toEqual({});
  });

  it("refuses a connection that came through an address the app did not name", () => {
    NodeFS.writeFileSync(file, "wlan0 192.168.1.20\n");
    expect(reachedThroughSharedAddress("::ffff:192.168.1.20", file)).toBe(true);
    expect(reachedThroughSharedAddress("127.0.0.1", file)).toBe(true);
    expect(reachedThroughSharedAddress("10.44.3.9", file)).toBe(false);
    expect(reachedThroughSharedAddress(undefined, file)).toBe(false);
  });

  it("changes nothing on a computer", () => {
    expect(reachedThroughSharedAddress("10.44.3.9", undefined)).toBe(true);
  });

  it("counts other devices' connections, not the phone's own", () => {
    const server = new EventEmitter();
    const socket = (remoteAddress: string) =>
      Object.assign(new EventEmitter(), { remoteAddress, destroyed: false });
    const count = () => NodeFS.readFileSync(`${file}.devices`, "utf8");
    reportOtherDevices(server as never, file);
    expect(count()).toBe("0");
    server.emit("connection", socket("127.0.0.1"));
    expect(count()).toBe("0");
    const computer = socket("::ffff:192.168.1.7");
    server.emit("connection", computer);
    expect(count()).toBe("1");
    computer.emit("close");
    expect(count()).toBe("0");
  });
});
