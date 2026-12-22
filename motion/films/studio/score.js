// The last recording is two sentences: the breath between them is longer here, so that the second one is said while it happens (tools/part.mjs).
// The spoken script. The recordings are untouched; every other time hangs from a word in them.
export const AUDIO = "../freedom/audio";
export const VOICES = [{ id: "NISH_01_Hope", who: "Opus", at: 1.22 }, { id: "USER_02_Daniel", who: "You", at: 4.62 }, { id: "NISH_03_Hope_a", who: "Opus", at: 16.75 }, { id: "NISH_03_Hope_b", who: "Opus", at: 21.08 }];
const U = 4.62, N = 16.75;
export const AT = { click: 0.9, turn: U + 3.9, open: U + 6.0, scenes: U + 6.36, frames: U + 7.44, notes: U + 8.78, second: U + 10.3, back: N - 0.1, steps: [17.35, 17.95, 18.5, 18.95, 19.4], done: 19.45, pill: 19.55, reload: 20.2, live: 20.22, grab: 20.42, drop: 20.93, pick: 23.33 };
export const CUES = { scene: U + 6.74, note: U + 8.95, opens: U + 9.6, exact: U + 10.72 }, TICKS = [7.62, 7.82, 7.98, 8.24].map((t) => U + t);
export const SOUNDS = [{ file: "activation-tone.wav", at: AT.click }, ...[AT.click, AT.reload, AT.pick].map((at) => ({ file: "click.wav", at }))];
export const DUR = 25.75;
