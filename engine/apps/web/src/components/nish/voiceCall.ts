/**
 * A spoken conversation inside an ordinary chat: the phone hears the person, a pause sends what it heard through the
 * chat's own composer (draft, attachments and all), the agent's replies are read aloud, and it listens again.
 * This file holds the turn taking alone; the microphone, the voice and the composer are handed to it.
 */
export type CallPhase =
  | "listening"
  | "sending"
  /** The composer kept the message (an upload, a notice): it goes out from there. */
  | "held"
  | "working"
  | "speaking"
  | "muted";

export interface CallSnapshot {
  readonly threadId: string | null;
  readonly phase: CallPhase;
  readonly startedAt: number;
  /** The agent waits for an approval or an answer in the chat. */
  readonly attention: boolean;
  /** False when nothing on this device can read aloud: replies are then only written. */
  readonly voice: boolean;
  readonly notice: string;
}

export interface CallMic {
  start(key: string): void;
  finish(): void;
  cancel(): void;
}
export interface CallVoice {
  available(): boolean;
  /** Settles when the text was read, or stopped. Rejects when it could not be read. */
  speak(text: string): Promise<void>;
  stop(): void;
}
export interface CallComposer {
  readDraft(): string;
  writeDraft(text: string): void;
  submit(): boolean;
  stopRun(): void;
}
export interface CallMessage {
  readonly id: string;
  readonly role: string;
  readonly text: string;
  readonly streaming: boolean;
}
export interface CallMicEvent {
  readonly type: string;
  readonly text: string;
  readonly session?: string;
}

/** A pause this long after the last new word ends the person's turn. */
export const CALL_PAUSE_MS = 1600;
/** Engines that show no words while they listen are ended by the loudness falling instead. */
const QUIET_MS = 2200;
const VOICED = 0.3;
/** Replies longer than this are read up to a paragraph's end; the rest stays written in the chat. */
const SPOKEN_LIMIT = 1100;

const IDLE: CallSnapshot = {
  threadId: null,
  phase: "muted",
  startedAt: 0,
  attention: false,
  voice: true,
  notice: "",
};

const join = (base: string, words: string) =>
  !base || /\s$/.test(base) ? `${base}${words}` : `${base} ${words}`;

/** What of a reply is worth hearing: prose without code, tables, addresses and marks. */
export function spokenReply(markdown: string, rest: string): string {
  const prose = markdown
    .replace(/(```|~~~)[\s\S]*?(\1|$)/g, "\n\n")
    .replace(/^\s*\|.*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`~]+/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (prose.length <= SPOKEN_LIMIT) return prose;
  const head = prose.slice(0, SPOKEN_LIMIT);
  const end = Math.max(
    head.lastIndexOf("\n"),
    ...[". ", "؟ ", "? ", "! ", "، "].map((mark) => head.lastIndexOf(mark) + 1),
  );
  return `${head.slice(0, end > SPOKEN_LIMIT / 3 ? end : SPOKEN_LIMIT).trim()}\n${rest}`;
}

const phaseIsFree = (phase: CallPhase, heard: string) => phase === "listening" && !heard;

export class VoiceCall {
  private snapshot = IDLE;
  private readonly listeners = new Set<() => void>();
  private composer: CallComposer | null = null;
  private seen = new Set<string>();
  private queue: string[] = [];
  private running = false;
  /** Sent, and no run or reply seen for it yet. */
  private awaiting = false;
  /** Interrupted: what the stopped run still says is not read. */
  private skipping = false;
  private key = "";
  private count = 0;
  private empty = 0;
  private base = "";
  private heard = "";
  private voiced = false;
  private pause: ReturnType<typeof setTimeout> | undefined;
  private next: ReturnType<typeof setTimeout> | undefined;
  private gone: ReturnType<typeof setTimeout> | undefined;
  private speech = 0;
  /** The newest loudness, 0..1, for the waves; not part of the snapshot, so it never renders the page. */
  level = 0;
  private readonly mic: CallMic;
  private readonly voice: CallVoice;
  private readonly rest: string;

  constructor(mic: CallMic, voice: CallVoice, rest: string) {
    this.mic = mic;
    this.voice = voice;
    this.rest = rest;
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private set(patch: Partial<CallSnapshot>) {
    const next = { ...this.snapshot, ...patch };
    if (
      (Object.keys(next) as Array<keyof CallSnapshot>).every(
        (name) => next[name] === this.snapshot[name],
      )
    )
      return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
  private get active() {
    return this.snapshot.threadId !== null;
  }

  /** The chat's composer, for as long as it is on screen. */
  attach(composer: CallComposer) {
    this.composer = composer;
    clearTimeout(this.gone);
    if (this.snapshot.phase === "working") this.after(0);
    return () => {
      if (this.composer !== composer) return;
      this.composer = null;
      // a new chat's first message remounts the composer; leaving the chat for good ends the call
      this.gone = setTimeout(() => this.end(), 2500);
    };
  }

  start(threadId: string) {
    if (this.active) return;
    this.queue = [];
    this.awaiting = this.skipping = false;
    this.empty = 0;
    this.set({
      threadId,
      phase: "working",
      startedAt: Date.now(),
      attention: false,
      voice: this.voice.available(),
      notice: "",
    });
    this.after(0);
  }

  end() {
    if (!this.active) return;
    this.speech++;
    this.queue = [];
    this.hush();
    clearTimeout(this.next);
    if (this.snapshot.phase === "speaking") this.voice.stop();
    this.set(IDLE);
  }

  toggleMute() {
    if (!this.active) return;
    if (this.snapshot.phase === "muted") {
      this.empty = 0;
      this.set({ phase: "working", notice: "" });
      this.after(0);
    } else this.mute();
  }

  private mute(notice = "") {
    this.hush();
    clearTimeout(this.next);
    if (this.snapshot.phase === "speaking") {
      this.speech++;
      this.voice.stop();
    }
    this.queue = [];
    this.set({ phase: "muted", notice });
  }

  /** The person takes the floor: the voice stops, and so does a reply still being made. */
  interrupt() {
    if (!this.active) return;
    this.queue = [];
    this.speech++;
    if (this.snapshot.phase === "speaking") this.voice.stop();
    if (this.running) {
      this.skipping = true;
      this.composer?.stopRun();
    }
    this.awaiting = false;
    this.set({ phase: "working" });
    this.after(0);
  }

  /** The chat as it stands now. Called on every change of it, also before a call, so old replies are never read. */
  feed(
    threadId: string,
    messages: ReadonlyArray<CallMessage>,
    running: boolean,
    attention: boolean,
  ) {
    if (!this.active) {
      this.seen = new Set(messages.map((message) => message.id));
      this.running = running;
      return;
    }
    if (threadId !== this.snapshot.threadId) {
      this.end();
      this.feed(threadId, messages, running, attention);
      return;
    }
    for (const message of messages) {
      if (message.role !== "assistant" || message.streaming || this.seen.has(message.id)) continue;
      if (!message.text.trim()) continue;
      this.seen.add(message.id);
      this.awaiting = false;
      if (this.skipping || this.snapshot.phase === "muted") continue;
      const text = spokenReply(message.text, this.rest);
      if (text) this.queue.push(text);
    }
    const started = running && !this.running;
    const ended = !running && this.running;
    this.running = running;
    if (started) {
      this.awaiting = this.skipping = false;
      // typed and sent by hand, or a held message that went out: the turn is the agent's now
      if (this.snapshot.phase === "listening") this.hush();
      if (this.snapshot.phase === "listening" || this.snapshot.phase === "held")
        this.set({ phase: "working" });
    }
    this.set({ attention });
    // a reply that landed just after the microphone opened is still read, unless the person already talks
    if (this.queue.length > 0 && this.snapshot.voice && phaseIsFree(this.snapshot.phase, this.heard)) {
      this.hush();
      this.set({ phase: "working" });
    }
    if (this.snapshot.phase !== "working") return;
    // the last message may land a moment after the run ends
    if (ended) this.after(700);
    else if (this.queue.length > 0) this.after(0);
  }

  hear(event: CallMicEvent) {
    const { phase } = this.snapshot;
    if (!this.active || (phase !== "listening" && phase !== "sending")) return;
    if (event.session && event.session !== this.key) return;
    const { type, text } = event;
    if (type === "level") {
      this.level = Math.max(0, Math.min(1, Number(text) || 0));
      if (phase === "listening" && !this.heard && this.level > VOICED) {
        this.voiced = true;
        this.endAfter(QUIET_MS);
      }
    } else if (type === "partial" && text.trim()) {
      if (text.trim() === this.heard) return;
      this.heard = text.trim();
      this.empty = 0;
      this.composer?.writeDraft(join(this.base, this.heard));
      if (phase === "listening") this.endAfter(CALL_PAUSE_MS);
    } else if (type === "final") {
      this.level = 0;
      clearTimeout(this.pause);
      const said = text.trim() || this.heard;
      if (!said) return this.nothingHeard();
      this.composer?.writeDraft(join(this.base, said));
      this.set({ phase: "sending" });
      // the draft settles in the editor before it is sent
      clearTimeout(this.next);
      this.next = setTimeout(() => this.send(), 60);
    } else if (type === "end") {
      this.level = 0;
      clearTimeout(this.pause);
      if (text) this.mute(text);
      else this.nothingHeard();
    }
  }

  private endAfter(ms: number) {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => {
      if (this.snapshot.phase !== "listening" || (!this.heard && !this.voiced)) return;
      this.set({ phase: "sending" });
      this.mic.finish();
    }, ms);
  }

  private nothingHeard() {
    // a microphone nobody talks into is closed rather than opened for ever
    if (++this.empty >= 3) return this.mute();
    this.set({ phase: "working" });
    this.after(300);
  }

  private send() {
    if (this.snapshot.phase !== "sending") return;
    if (this.composer?.submit()) {
      this.awaiting = true;
      this.set({ phase: "working" });
      this.after(20_000); // nothing came of it: listen again rather than wait for ever
    } else this.set({ phase: "held" });
  }

  private hush() {
    clearTimeout(this.pause);
    this.level = 0;
    const { phase } = this.snapshot;
    if (phase === "listening" || phase === "sending") this.mic.cancel();
    this.key = "";
  }

  private after(ms: number) {
    if (ms === 0 && this.awaiting) return;
    clearTimeout(this.next);
    this.next = setTimeout(() => {
      this.awaiting = false;
      this.go();
    }, ms);
  }

  /** Whoever's turn it is now gets it. */
  private go() {
    if (!this.active || this.snapshot.phase !== "working") return;
    const text = this.queue.shift();
    if (text !== undefined && this.snapshot.voice) {
      const speech = ++this.speech;
      this.set({ phase: "speaking" });
      const done = (notice?: string) => {
        if (speech !== this.speech || !this.active) return;
        this.set({ phase: "working", ...(notice === undefined ? {} : { voice: false }) });
        this.after(this.running ? 0 : 250);
      };
      this.voice.speak(text).then(
        () => done(),
        () => done("failed"),
      );
      return;
    }
    this.queue = [];
    if (this.running || !this.composer) return;
    this.base = this.composer.readDraft().trimEnd();
    this.heard = "";
    this.voiced = false;
    this.key = `call-${Date.now()}-${++this.count}`;
    this.set({ phase: "listening", notice: "" });
    this.mic.start(this.key);
  }
}
