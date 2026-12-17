import { getPairingTokenFromUrl } from "@t3tools/shared/remote";

/** Where another device can reach this one. `address` is what a person types: host and port, no scheme. */
export interface ReachableAddress {
  readonly kind: "lan" | "tailnet" | "vpn";
  readonly address: string;
}

export interface PhoneShareState {
  readonly on: boolean;
  readonly devices: number;
  readonly addresses: ReadonlyArray<ReachableAddress>;
}

const ADDRESS = /^[0-9.]+:\d+$/;

/** What the Android app says about opening this phone to the user's computers, or null when it says nothing usable. */
export function parsePhoneShare(json: string): PhoneShareState | null {
  try {
    const value = JSON.parse(json) as Partial<PhoneShareState> | null;
    if (value === null || typeof value.on !== "boolean") return null;
    return {
      on: value.on,
      devices: typeof value.devices === "number" ? value.devices : 0,
      addresses: (value.addresses ?? []).filter(
        (entry) =>
          (entry.kind === "lan" || entry.kind === "tailnet" || entry.kind === "vpn") &&
          ADDRESS.test(entry.address),
      ),
    };
  } catch {
    return null;
  }
}

/** The desktop app's endpoints as addresses a person can type; its own loopback and HTTPS names are left out. */
export function desktopAddresses(
  endpoints: ReadonlyArray<{
    readonly httpBaseUrl: string;
    readonly reachability: string;
    readonly status: string;
  }>,
): ReadonlyArray<ReachableAddress> {
  const seen = new Set<string>();
  return endpoints.flatMap((endpoint) => {
    if (endpoint.status === "unavailable") return [];
    if (endpoint.reachability !== "lan" && endpoint.reachability !== "private-network") return [];
    let url: URL;
    try {
      url = new URL(endpoint.httpBaseUrl);
    } catch {
      return [];
    }
    if (url.protocol !== "http:" || seen.has(url.host)) return [];
    seen.add(url.host);
    return [
      {
        kind: endpoint.reachability === "lan" ? ("lan" as const) : ("tailnet" as const),
        address: url.host,
      },
    ];
  });
}

export const pairingLink = (address: string, code: string) =>
  `http://${address}/pair#${new URLSearchParams([["token", code]]).toString()}`;

/**
 * What was typed or pasted, ready to connect: a whole link carries its own code; an address goes with the code beside
 * it, which may have been typed with spaces, dashes or small letters. Addresses without a port get NISH's.
 */
export function readPairing(
  where: string,
  code: string,
): { readonly pairingUrl: string } | { readonly host: string; readonly pairingCode: string } | null {
  const typed = where.trim();
  if (typed === "") return null;
  if (/^https?:\/\//i.test(typed)) {
    try {
      if (getPairingTokenFromUrl(new URL(typed))) return { pairingUrl: typed };
    } catch {
      return null;
    }
  }
  const pairingCode = code.replace(/[\s-]/g, "").toUpperCase();
  if (pairingCode === "") return null;
  const host = typed.replace(/\/+$/, "");
  // A bare number is a device on the user's own network, which answers over http.
  const number = /^([0-9]+(?:\.[0-9]+){3})(:[0-9]+)?$/.exec(host);
  return { host: number ? `http://${number[1]}${number[2] ?? ":3773"}` : host, pairingCode };
}

export const isWholeLink = (where: string) => {
  const read = readPairing(where, "");
  return read !== null && "pairingUrl" in read;
};

/** `4:59`, or null once the code has expired. */
export function timeLeft(expiresAt: number, now: number): string | null {
  const seconds = Math.floor((expiresAt - now) / 1000);
  if (!(seconds > 0)) return null;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Why linking failed, as far as the user can do something about it. */
export function linkFailure(message: string): "unreachable" | "code" | null {
  if (/transport|failed to fetch|timed? ?out|network/i.test(message)) return "unreachable";
  if (/credential|pairing (code|token|link)|unauthori[sz]ed|\b401\b|expired/i.test(message)) return "code";
  return null;
}
