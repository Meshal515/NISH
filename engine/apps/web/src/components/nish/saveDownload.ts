/**
 * Only the top-level NISH app accepts a channel. The platform delivers one port
 * to the exact loopback origin after announcing a fresh nonce to that document.
 * The other end gets bounded bytes, never an asset URL, cookie or file path.
 */
// The same web bundle ships in both variants. make-beta.py changes the
// native engine port only; the nonce must name this exact running origin.
const APP_ORIGINS = new Set(["http://127.0.0.1:3773", "http://127.0.0.1:3873"]);
const CHUNK = 48 * 1024;
const MAX_BYTES = 2 * 1024 * 1024 * 1024; // ChatDirectFileAttachment's largest grant
const IDLE_MS = 45_000;
const PICK_MS = 5 * 60_000;
const CANCELLED = Symbol("cancelled");
type EngineWindow = Window & { __nishPrepareSave?: (nonce: string, origin: string) => boolean };
let channel: MessagePort | undefined;
let active: AbortController | undefined;

function trustedPage() {
  return (
    window.top === window &&
    APP_ORIGINS.has(window.location.origin) &&
    !/^\/(api|assets|static)(?:\/|$)/i.test(window.location.pathname) &&
    Boolean((window as Window & { NishNative?: unknown }).NishNative)
  );
}

function failure() {
  const arabic = typeof document !== "undefined" && document.documentElement?.lang.startsWith("ar");
  return new Error(
    arabic
      ? "تعذّر حفظ الملف. تحقّق من الاتصال والمساحة وحاول مجددًا."
      : "Could not save the file. Check your connection and free space, then retry.",
  );
}

export function initNishSave(): () => void {
  if (!trustedPage()) return () => {};
  const page = window as EngineWindow;
  let expected: string | null = null;
  page.__nishPrepareSave = (nonce, origin) => {
    if (!trustedPage() || origin !== window.location.origin || !/^[a-f0-9-]{36}$/.test(nonce))
      return false;
    expected = nonce;
    return true;
  };
  const receive = (event: MessageEvent) => {
    if (
      !trustedPage() ||
      !expected ||
      !event.isTrusted ||
      event.source !== null ||
      event.data !== expected ||
      event.ports.length !== 1 ||
      !event.ports[0]
    )
      return;
    expected = null;
    active?.abort(failure());
    channel?.close();
    channel = event.ports[0];
    channel.start();
  };
  const stop = () => {
    expected = null;
    active?.abort(failure());
    channel?.close();
    channel = undefined;
    delete page.__nishPrepareSave;
    window.removeEventListener("message", receive);
    window.removeEventListener("pagehide", stop);
  };
  window.addEventListener("message", receive);
  window.addEventListener("pagehide", stop);
  return stop;
}

interface Download {
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes?: number;
  readonly source: () => Promise<Blob | string | null>;
  /** Ordinary web chat links hand an authorized URL directly to the browser. */
  readonly direct?: boolean;
}

async function browserDownload(input: Download) {
  const source = await input.source();
  if (!source) throw failure();
  const anchor = document.createElement("a");
  anchor.download = input.name;
  if (typeof source === "string" && input.direct) {
    anchor.href = source;
  } else {
    const blob =
      typeof source === "string"
        ? await fetch(source).then((response) => {
            if (!response.ok || response.status === 206) throw failure();
            return response.blob();
          })
        : source;
    // Desktop's custom scheme must not navigate to an external browser.
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    anchor.href = url;
  }
  anchor.click(); // A hand-off, not proof of a successful save.
}

function encode(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function safeName(name: string) {
  const basename = (name.split(/[\\/]/).at(-1) ?? "")
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, "_")
    .trim()
    .replace(/^[.]+|[. ]+$/g, "");
  const chars = Array.from(basename);
  if (chars.length <= 96) return basename || "download";
  const suffix = /\.[a-z0-9]{1,12}$/i.exec(basename)?.[0] ?? "";
  return chars.slice(0, 96 - suffix.length).join("") + suffix;
}

/** Call from the initiating click, before awaiting a fresh grant. */
export async function saveNishDownload(input: Download): Promise<void> {
  if (!(window as Window & { NishNative?: unknown }).NishNative) return browserDownload(input);
  const port = channel;
  const size = input.sizeBytes ?? 0;
  if (
    !trustedPage() ||
    !port ||
    !window.navigator.userActivation?.isActive ||
    active ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > MAX_BYTES
  )
    throw failure();

  const id = crypto.randomUUID();
  const controller = new AbortController();
  const signal = controller.signal;
  active = controller;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { status: string; offset: number; accept: () => void } | undefined;
  const reset = (ms = IDLE_MS) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(failure()), ms);
  };
  // A long transfer must not retain a Promise.race listener for every chunk.
  const wait = <T>(work: Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      const stop = () => reject(signal.reason);
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
      work.then(
        (value) => {
          signal.removeEventListener("abort", stop);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener("abort", stop);
          reject(error);
        },
      );
    });
  const post = (msg: object) => port.postMessage(JSON.stringify({ id, ...msg }));
  const exchange = (msg: object, status: string, offset: number) => {
    if (signal.aborted) throw failure();
    reset(status === "ready" ? PICK_MS : IDLE_MS);
    const reply = new Promise<void>((accept) => {
      waiting = { status, offset, accept };
      post(msg);
    });
    return wait(reply);
  };

  port.onmessageerror = () => controller.abort(failure());
  port.onmessage = (event) => {
    try {
      if (typeof event.data !== "string" || event.data.length > 256) throw failure();
      const result = JSON.parse(event.data);
      if (result.id !== id) return; // a previous job's late acknowledgement
      if (result.status === "cancelled") return controller.abort(CANCELLED);
      if (!waiting || result.status !== waiting.status || result.offset !== waiting.offset) {
        throw failure();
      }
      const { accept } = waiting;
      waiting = undefined;
      reset();
      accept();
    } catch {
      controller.abort(failure());
    }
  };
  try {
    const mime = input.mimeType.split(";", 1)[0]?.toLowerCase() ?? "";
    const type = /^[a-z0-9.+-]{1,32}\/[a-z0-9.+_-]{1,96}$/.test(mime)
      ? mime
      : "application/octet-stream";
    await exchange({ op: "begin", name: safeName(input.name), mime: type, size }, "ready", 0);
    // Resolve the grant after the picker: long-lived previews may already have expired.
    if (signal.aborted) throw failure();
    const source = await wait(input.source());
    if (!source) throw failure();
    if (typeof source === "string") {
      const url = new URL(source, window.location.href);
      if (!["http:", "https:", "blob:"].includes(url.protocol) || url.username || url.password) {
        throw failure();
      }
      const response = await wait(fetch(source, { signal, redirect: "error" }));
      if (response.status !== 200 || !response.body) throw failure();
      reader = response.body.getReader();
    } else {
      if (source.size > MAX_BYTES) throw failure();
      reader = source.stream().getReader();
    }
    let offset = 0;
    for (;;) {
      const { value, done } = await wait(reader.read());
      if (done) break;
      if (offset + value.byteLength > (size || MAX_BYTES)) throw failure();
      for (let start = 0; start < value.length; start += CHUNK) {
        const part = value.subarray(start, start + CHUNK);
        const next = offset + part.byteLength;
        await exchange({ op: "chunk", offset, data: encode(part) }, "ack", next);
        offset = next;
      }
    }
    if (size && size !== offset) throw failure();
    await exchange({ op: "finish", offset }, "saved", offset);
  } catch {
    try {
      post({ op: "abort" });
    } catch {
      /* the document went away */
    }
    if (signal.reason !== CANCELLED) throw failure();
  } finally {
    clearTimeout(timer);
    port.onmessage = port.onmessageerror = null;
    if (active === controller) active = undefined;
    if (reader) void reader.cancel().catch(() => {});
    if (!signal.aborted) controller.abort();
  }
}
