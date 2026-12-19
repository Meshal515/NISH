import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CALL_PAUSE_MS, spokenReply, VoiceCall, type CallMessage } from "./voiceCall";

const reply = (id: string, text: string, streaming = false): CallMessage => ({
  id,
  role: "assistant",
  text,
  streaming,
});

function setup(options: { voice?: boolean; accept?: boolean } = {}) {
  let key = "";
  let finishSpeech = () => {};
  const state = { draft: "", sent: [] as string[], spoken: [] as string[], accept: options.accept ?? true };
  const mic = { start: vi.fn((next: string) => void (key = next)), finish: vi.fn(), cancel: vi.fn() };
  const voice = {
    available: () => options.voice ?? true,
    speak: (text: string) => {
      state.spoken.push(text);
      return new Promise<void>((resolve) => void (finishSpeech = resolve));
    },
    stop: vi.fn(() => finishSpeech()),
  };
  const stopRun = vi.fn();
  const call = new VoiceCall(mic, voice, "(more)");
  call.attach({
    readDraft: () => state.draft,
    writeDraft: (text) => void (state.draft = text),
    submit: () => {
      if (!state.accept) return false;
      state.sent.push(state.draft);
      state.draft = "";
      return true;
    },
    stopRun,
  });
  const hear = (type: string, text = "") => call.hear({ type, text, session: key });
  const say = async (text: string) => {
    hear("partial", text);
    await vi.advanceTimersByTimeAsync(CALL_PAUSE_MS + 1);
    hear("final", text);
    await vi.advanceTimersByTimeAsync(80);
  };
  const phase = () => call.getSnapshot().phase;
  return { call, mic, voice, state, stopRun, hear, say, phase, endSpeech: () => finishSpeech() };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("VoiceCall", () => {
  it("hears, sends after a pause, reads the reply, and listens again", async () => {
    const t = setup();
    const old = reply("old", "Before the call");
    t.call.feed("a", [old], false, false);
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    expect(t.phase()).toBe("listening");
    t.hear("partial", "check the");
    await vi.advanceTimersByTimeAsync(CALL_PAUSE_MS - 100);
    expect(t.mic.finish).not.toHaveBeenCalled();
    await t.say("check the build");
    expect(t.state.sent).toEqual(["check the build"]);
    expect(t.phase()).toBe("working");
    t.call.feed("a", [old], true, false);
    t.call.feed("a", [old, reply("r", "It pas", true)], true, false);
    t.call.feed("a", [old, reply("r", "It passed.")], false, false);
    await vi.advanceTimersByTimeAsync(800);
    expect(t.state.spoken).toEqual(["It passed."]);
    expect(t.phase()).toBe("speaking");
    t.endSpeech();
    await vi.advanceTimersByTimeAsync(300);
    expect(t.phase()).toBe("listening");
    expect(t.mic.start).toHaveBeenCalledTimes(2);
  });

  it("keeps what was typed before talking, and sends both", async () => {
    const t = setup();
    t.state.draft = "About the photo:";
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    await t.say("what is this");
    expect(t.state.sent).toEqual(["About the photo: what is this"]);
  });

  it("leaves a message the composer holds in the draft, and goes on once it is sent", async () => {
    const t = setup({ accept: false });
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    await t.say("see the file");
    expect(t.phase()).toBe("held");
    expect(t.state.draft).toBe("see the file");
    t.call.feed("a", [], true, false);
    expect(t.phase()).toBe("working");
  });

  it("stops the voice and the run when interrupted, and does not read what the stopped run still says", async () => {
    const t = setup();
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    await t.say("go");
    t.call.feed("a", [], true, false);
    t.call.feed("a", [reply("1", "First")], true, false);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.phase()).toBe("speaking");
    t.call.interrupt();
    expect(t.voice.stop).toHaveBeenCalled();
    expect(t.stopRun).toHaveBeenCalled();
    t.call.feed("a", [reply("1", "First"), reply("2", "Second")], false, false);
    await vi.advanceTimersByTimeAsync(800);
    expect(t.state.spoken).toEqual(["First"]);
    expect(t.phase()).toBe("listening");
  });

  it("closes a microphone nobody talks into, and one that failed, with the reason", async () => {
    const t = setup();
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    for (let i = 0; i < 3; i++) {
      t.hear("end");
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(t.phase()).toBe("muted");
    expect(t.mic.start).toHaveBeenCalledTimes(3);
    t.call.toggleMute();
    await vi.advanceTimersByTimeAsync(1);
    t.hear("end", "No permission");
    expect(t.call.getSnapshot()).toMatchObject({ phase: "muted", notice: "No permission" });
  });

  it("ends when another chat is opened, and closes the microphone", async () => {
    const t = setup();
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    t.call.feed("b", [reply("x", "Other")], false, false);
    expect(t.call.getSnapshot().threadId).toBeNull();
    expect(t.mic.cancel).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.mic.start).toHaveBeenCalledTimes(1);
  });

  it("goes on listening without a voice", async () => {
    const t = setup({ voice: false });
    t.call.start("a");
    await vi.advanceTimersByTimeAsync(1);
    await t.say("hi");
    t.call.feed("a", [], true, false);
    t.call.feed("a", [reply("1", "Hello")], false, false);
    await vi.advanceTimersByTimeAsync(800);
    expect(t.state.spoken).toEqual([]);
    expect(t.phase()).toBe("listening");
  });
});

describe("spokenReply", () => {
  it("reads prose, not code, tables or addresses", () => {
    expect(
      spokenReply("## Done\n\n**Two** files: [a](https://x.y)\n\n```js\ncode()\n```\n| a | b |\n", "(more)"),
    ).toBe("Done\n\nTwo files: a");
  });
  it("reads the start of a long reply and says the rest is written", () => {
    const text = spokenReply("A sentence here. ".repeat(200), "(more)");
    expect(text.length).toBeLessThan(1200);
    expect(text.endsWith("here.\n(more)")).toBe(true);
  });
});
