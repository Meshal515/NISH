// oxlint-disable effecttsgo/node-builtin-import -- Reads the Android app's own file and counts node:http's sockets.
import * as NodeFS from "node:fs";
import type * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";

/**
 * NISH's engine on the phone, opened to the user's own computers (`--lan`). Android does not let the engine list the
 * phone's network interfaces, so the app keeps the addresses that may be reached in a file, one `interface address`
 * a line, and leaves mobile data out: on a carrier's network, strangers share the same private range.
 */
export const NISH_SHARE_FILE_ENV = "NISH_SHARE_FILE";

type NetworkInterfacesMap = ReturnType<typeof NodeOS.networkInterfaces>;

export function parseShareFile(text: string): ReadonlyArray<{ name: string; address: string }> {
  return text.split("\n").flatMap((line) => {
    const [name, address] = line.trim().split(/\s+/);
    return name && address && NodeNet.isIPv4(address) ? [{ name, address }] : [];
  });
}

function readShareFile(path: string) {
  try {
    return parseShareFile(NodeFS.readFileSync(path, "utf8"));
  } catch {
    return [];
  }
}

/** This machine's interfaces, or the ones the phone's app named. Empty where Android refuses to say. */
export function networkInterfaces(path = process.env[NISH_SHARE_FILE_ENV]): NetworkInterfacesMap {
  if (path !== undefined) {
    const found: NetworkInterfacesMap = {};
    for (const { name, address } of readShareFile(path)) {
      (found[name] ??= []).push({
        address,
        netmask: "255.255.255.0",
        family: "IPv4",
        mac: "00:00:00:00:00:00",
        internal: false,
        cidr: null,
      });
    }
    return found;
  }
  try {
    return NodeOS.networkInterfaces();
  } catch {
    return {};
  }
}

const ipv4 = (address: string) => address.replace(/^::ffff:/i, "");

/** Whether a connection came in through an address the phone's app opened. Always true anywhere but on the phone. */
export function reachedThroughSharedAddress(
  localAddress: string | undefined,
  path = process.env[NISH_SHARE_FILE_ENV],
): boolean {
  if (path === undefined) return true;
  if (localAddress === undefined) return false;
  const local = ipv4(localAddress);
  return local.startsWith("127.") || readShareFile(path).some(({ address }) => address === local);
}

/**
 * Tells the app how many connections other devices hold, in a file beside the addresses: while there is one, the app
 * keeps the phone awake enough to answer it.
 */
export function reportOtherDevices(
  server: Pick<NodeHttp.Server, "on">,
  path = process.env[NISH_SHARE_FILE_ENV],
): void {
  if (path === undefined) return;
  const open = new Set<NodeNet.Socket>();
  const tell = () => {
    try {
      NodeFS.writeFileSync(`${path}.devices`, String(open.size));
    } catch {
      // The app then counts none, and only lets the phone sleep sooner.
    }
  };
  tell();
  server.on("connection", (socket: NodeNet.Socket) => {
    const remote = socket.remoteAddress;
    if (socket.destroyed || remote === undefined || ipv4(remote).startsWith("127.")) return;
    open.add(socket);
    tell();
    socket.once("close", () => {
      open.delete(socket);
      tell();
    });
  });
}
