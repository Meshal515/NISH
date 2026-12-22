// The spoken script. The recordings are untouched; every other time hangs from a word in them.
export const AUDIO = "../freedom/audio";
export const VOICES = [{ id: "NISH_01_Hope", who: "Opus", at: 1.22 }, { id: "USER_02_Daniel", who: "You", at: 4.62 }, { id: "NISH_03_Hope", who: "Opus", at: 16.75 }];
const U = 4.62, N = 16.75;
export const AT = { click: 0.9, turn: U + 3.9, open: U + 6.0, scenes: U + 6.36, frames: U + 7.44, notes: U + 8.78, second: U + 10.3, back: N - 0.1, steps: [N + 0.95, N + 1.75, N + 2.5, N + 3.2, N + 3.95], done: N + 4.0, pill: N + 4.12, reload: 21.62, live: 21.64, grab: 21.95, drop: 22.6, pick: 23.85 };
export const CUES = { scene: U + 6.74, note: U + 8.95, opens: U + 9.6, exact: U + 10.72 }, TICKS = [7.62, 7.82, 7.98, 8.24].map((t) => U + t);
export const SOUNDS = [{ file: "activation-tone.wav", at: AT.click }, ...[AT.click, AT.reload, AT.pick].map((at) => ({ file: "click.wav", at }))];
export const DUR = 26.7;
