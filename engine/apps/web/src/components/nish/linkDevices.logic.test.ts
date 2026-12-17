import { describe, expect, it } from "vite-plus/test";

import {
  desktopAddresses,
  isWholeLink,
  linkFailure,
  pairingLink,
  parsePhoneShare,
  readPairing,
  timeLeft,
} from "./linkDevices.logic";

describe("linking a device", () => {
  it("reads a whole link by itself", () => {
    const link = pairingLink("192.168.1.20:3773", "ABCD2345EFGH");
    expect(readPairing(` ${link} `, "")).toEqual({ pairingUrl: link });
    expect(isWholeLink(link)).toBe(true);
  });

  it("reads an address with its code however it was typed", () => {
    expect(readPairing("192.168.1.20", "abcd-2345 efgh")).toEqual({
      host: "http://192.168.1.20:3773",
      pairingCode: "ABCD2345EFGH",
    });
    expect(readPairing("192.168.1.20:4000/", "ABCD2345EFGH")).toEqual({
      host: "http://192.168.1.20:4000",
      pairingCode: "ABCD2345EFGH",
    });
    expect(isWholeLink("192.168.1.20:3773")).toBe(false);
  });

  it("waits until there is enough to connect with", () => {
    expect(readPairing("", "ABCD2345EFGH")).toBeNull();
    expect(readPairing("192.168.1.20", "  ")).toBeNull();
  });

  it("keeps only addresses it can show", () => {
    expect(
      parsePhoneShare(
        '{"on":true,"devices":1,"addresses":[{"kind":"lan","address":"192.168.1.20:3773"},{"kind":"lan","address":"javascript:1"}]}',
      ),
    ).toEqual({ on: true, devices: 1, addresses: [{ kind: "lan", address: "192.168.1.20:3773" }] });
    expect(parsePhoneShare("")).toBeNull();
    expect(parsePhoneShare("{}")).toBeNull();
  });

  it("lists a computer's own ways in once each", () => {
    const endpoint = (httpBaseUrl: string, reachability: string, status = "available") => ({
      httpBaseUrl,
      reachability,
      status,
    });
    expect(
      desktopAddresses([
        endpoint("http://127.0.0.1:3773/", "loopback"),
        endpoint("http://192.168.1.7:3773/", "lan"),
        endpoint("http://192.168.1.7:3773/", "lan"),
        endpoint("http://100.101.1.2:3773/", "private-network"),
        endpoint("https://pc.tail.ts.net/", "private-network"),
        endpoint("http://10.0.0.4:3773/", "lan", "unavailable"),
      ]),
    ).toEqual([
      { kind: "lan", address: "192.168.1.7:3773" },
      { kind: "tailnet", address: "100.101.1.2:3773" },
    ]);
  });

  it("counts a code down to nothing", () => {
    const now = Date.parse("2026-12-17T10:00:00Z");
    expect(timeLeft(Date.parse("2026-12-17T10:04:59Z"), now)).toBe("4:59");
    expect(timeLeft(Date.parse("2026-12-17T10:00:07Z"), now)).toBe("0:07");
    expect(timeLeft(Date.parse("2026-12-17T10:00:00Z"), now)).toBeNull();
  });

  it("tells an unreachable device from a wrong code", () => {
    expect(linkFailure("Failed to fetch remote endpoint (Transport error)")).toBe("unreachable");
    expect(linkFailure("Invalid bootstrap credential.")).toBe("code");
    expect(linkFailure("Something else")).toBeNull();
  });
});
