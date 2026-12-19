/**
 * Persistent low-latency native transcribe-cpp worker for NISH PC Real-Time Runtime.
 *
 * Protocol (newline-delimited JSON header + optional raw Float32LE PCM bytes):
 *   Request:  {"id":1,"cmd":"load"|"transcribe"|"stream_begin"|"stream_feed"|"stream_finish"|"stream_reset"|"info"|"quit", ..., "pcmBytes":N}\n
 *             <N raw bytes of 16kHz mono float32 PCM if pcmBytes > 0>
 *   Response: {"id":1,"ok":true,...}\n
 *
 * Uses exact language matching from NISH's `nativeLanguage.ts` so Cohere Arabic,
 * Nemotron Streaming 3.5, and Voxtral Mini 4B Realtime all run with zero mismatch.
 */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import os from "node:os";

function nativeSpeechLanguage(advertised, language) {
  if (!language || language === "auto") return undefined;
  const tag = (v) => String(v).toLowerCase().replaceAll("_", "-");
  const wanted = tag(language);
  return (
    advertised.find((e) => e === language) ??
    advertised.find((e) => tag(e) === wanted) ??
    (wanted.includes("-")
      ? undefined
      : advertised.find((e) => tag(e).split("-", 1)[0] === wanted)) ??
    undefined
  );
}

async function loadTranscribeModule() {
  const candidates = [
    process.env.NISH_TRANSCRIBE_CPP_ENTRY,
    "E:\\nish_phase1_work\\speech_bridge\\node_modules\\transcribe-cpp\\dist\\index.js",
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) {
      const req = createRequire(c);
      return req(c);
    }
  }
  return await import("transcribe-cpp");
}

const speech = await loadTranscribeModule();
const { TranscribeModel, getAvailableBackends } = speech;

let model = null;
let offlineSession = null;
let streamSession = null;
let stream = null;
let loadedPath = "";
let defaultThreads = Math.min(8, Math.max(2, Math.floor(os.availableParallelism() / 2)));

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function resetStream() {
  if (stream) {
    try { stream.reset(); } catch {}
    stream = null;
  }
  if (streamSession) {
    try { streamSession.dispose(); } catch {}
    streamSession = null;
  }
}

function disposeModel() {
  resetStream();
  if (offlineSession) {
    try { offlineSession.dispose(); } catch {}
    offlineSession = null;
  }
  if (model) {
    try { model.dispose(); } catch {}
    model = null;
  }
  loadedPath = "";
}

function buildOpts(req) {
  const caps = model.capabilities;
  const hint = nativeSpeechLanguage(caps.languages ?? [], req.language ?? "ar");
  const opts = { timestamps: "none" };
  if (hint) opts.language = hint;
  if (req.pnc) opts.pnc = req.pnc;
  if (req.prompt && model.supports("context_prompt")) opts.prompt = req.prompt;
  if (Array.isArray(req.vocabulary) && req.vocabulary.length > 0 && model.supports("vocabulary")) {
    opts.vocabulary = req.vocabulary;
  }
  return opts;
}

async function handleRequest(req, pcmBuf) {
  const id = req.id;
  try {
    if (req.cmd === "backends") {
      send({ id, ok: true, backends: getAvailableBackends() });
      return;
    }

    if (req.cmd === "load") {
      disposeModel();
      const t0 = performance.now();
      const backend = req.backend || "auto";
      const nThreads = Number(req.nThreads || defaultThreads);
      defaultThreads = nThreads;
      let usedFallbackCpu = false;
      try {
        model = await TranscribeModel.load(req.path, { backend });
      } catch (loadErr) {
        if (backend !== "auto") throw loadErr;
        usedFallbackCpu = true;
        model = await TranscribeModel.load(req.path, { backend: "cpu" });
      }
      offlineSession = model.createSession({ nThreads });
      loadedPath = req.path;
      const loadMs = +(performance.now() - t0).toFixed(2);
      const dev = model.device ?? {};
      send({
        id,
        ok: true,
        loadMs,
        usedFallbackCpu,
        arch: model.arch,
        variant: model.variant,
        backend: model.backend,
        device: {
          name: dev.name,
          description: dev.description,
          kind: dev.kind,
          deviceType: dev.deviceType,
          memoryTotal: dev.memoryTotal,
          memoryFree: dev.memoryFree,
        },
        capabilities: model.capabilities,
        features: {
          long_form: model.supports("long_form"),
          vocabulary: model.supports("vocabulary"),
          context_prompt: model.supports("context_prompt"),
          pnc: model.supports("pnc"),
        },
      });
      return;
    }

    if (req.cmd === "info") {
      if (!model) {
        send({ id, ok: true, loaded: false });
        return;
      }
      const dev = model.device ?? {};
      send({
        id,
        ok: true,
        loaded: true,
        path: loadedPath,
        arch: model.arch,
        backend: model.backend,
        memoryTotal: dev.memoryTotal,
        memoryFree: dev.memoryFree,
      });
      return;
    }

    if (req.cmd === "transcribe") {
      if (!model) throw new Error("model not loaded");
      const pcm = new Float32Array(pcmBuf.buffer, pcmBuf.byteOffset, Math.floor(pcmBuf.byteLength / 4));
      const opts = buildOpts(req);
      const t0 = performance.now();
      const sess = model.createSession({ nThreads: defaultThreads });
      let res;
      try {
        res = await sess.run(pcm, opts);
      } finally {
        try { sess.dispose(); } catch {}
      }
      const wallMs = +(performance.now() - t0).toFixed(2);
      send({
        id,
        ok: true,
        text: (res.text || "").trim(),
        rawText: (res.rawText || "").trim(),
        language: res.language || "",
        wallMs,
        timings: res.timings || {},
        truncated: Boolean(res.truncated),
      });
      return;
    }

    if (req.cmd === "stream_begin") {
      if (!model) throw new Error("model not loaded");
      resetStream();
      const opts = buildOpts(req);
      const t0 = performance.now();
      streamSession = model.createSession({ nThreads: defaultThreads });
      stream = await streamSession.stream(opts);
      send({ id, ok: true, beginMs: +(performance.now() - t0).toFixed(2) });
      return;
    }

    if (req.cmd === "stream_feed") {
      if (!stream) throw new Error("stream not active");
      const pcm = new Float32Array(pcmBuf.buffer, pcmBuf.byteOffset, Math.floor(pcmBuf.byteLength / 4));
      const t0 = performance.now();
      const upd = await stream.feed(pcm);
      const stepMs = +(performance.now() - t0).toFixed(2);
      const txt = stream.text;
      send({
        id,
        ok: true,
        stepMs,
        committed: (txt.committed || "").trim(),
        tentative: (txt.tentative || "").trim(),
        full: (txt.full || "").trim(),
        committedChanged: Boolean(upd.committedChanged),
        tentativeChanged: Boolean(upd.tentativeChanged),
        revision: upd.revision,
        audioCommittedMs: upd.audioCommittedMs,
        bufferedMs: upd.bufferedMs,
      });
      return;
    }

    if (req.cmd === "stream_finish") {
      if (!stream) throw new Error("stream not active");
      const t0 = performance.now();
      await stream.finalize();
      const finishMs = +(performance.now() - t0).toFixed(2);
      const txt = stream.text;
      const full = (txt.full || "").trim();
      const committed = (txt.committed || "").trim();
      resetStream();
      send({ id, ok: true, finishMs, text: full, committed });
      return;
    }

    if (req.cmd === "stream_reset") {
      resetStream();
      send({ id, ok: true });
      return;
    }

    if (req.cmd === "quit") {
      disposeModel();
      send({ id, ok: true });
      process.exit(0);
    }

    send({ id, ok: false, error: `unknown cmd: ${req.cmd}` });
  } catch (err) {
    send({
      id,
      ok: false,
      error: err instanceof Error ? (err.message || String(err)) : String(err),
    });
  }
}

// Binary-safe framed stdin reader (JSON header line + exact pcmBytes payload)
let buf = Buffer.alloc(0);
let pendingHeader = null;
let processing = false;
const queue = [];

async function drain() {
  if (processing) return;
  processing = true;
  try {
    while (queue.length > 0) {
      const { req, pcm } = queue.shift();
      await handleRequest(req, pcm);
    }
  } finally {
    processing = false;
  }
}

function parseBuffer() {
  while (true) {
    if (pendingHeader === null) {
      const nl = buf.indexOf(10); // '\n'
      if (nl === -1) return;
      const line = buf.subarray(0, nl).toString("utf8").trim();
      buf = buf.subarray(nl + 1);
      if (!line) continue;
      const req = JSON.parse(line);
      const need = Number(req.pcmBytes || 0);
      if (need > 0) {
        pendingHeader = { req, need };
      } else {
        queue.push({ req, pcm: Buffer.alloc(0) });
      }
    } else {
      if (buf.length < pendingHeader.need) return;
      // Copy slice so Float32Array alignment is guaranteed on 4-byte boundary!
      const pcm = Buffer.allocUnsafe(pendingHeader.need);
      buf.copy(pcm, 0, 0, pendingHeader.need);
      buf = buf.subarray(pendingHeader.need);
      queue.push({ req: pendingHeader.req, pcm });
      pendingHeader = null;
    }
  }
}

process.stdin.on("data", (chunk) => {
  buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
  parseBuffer();
  void drain();
});

process.stdin.on("end", () => {
  disposeModel();
  process.exit(0);
});

send({ id: 0, ok: true, ready: true });
