// Every time and every curve in the film. The picture code never holds a number that belongs here.
// Edit by hand or in the graph editor (node tools/editor.mjs films/freedom).

// Where each untouched recording starts, in film seconds.
export const VOICES = [
  { id: "NISH_01_Hope", who: "Opus", at: 4.82 },
  { id: "USER_02_Daniel", who: "You", at: 8.02 },
  { id: "NISH_03_Hope", who: "Opus", at: 20.0 },
];
// Sounds that were promised but not delivered. Drop the file in audio/ and it lands on its frame.
export const SOUNDS = [
  { file: "activation-tone.wav", at: 4.5 },
  { file: "click.wav", at: 3.3 },
  { file: "click.wav", at: 4.5 },
  { file: "click.wav", at: 24.2 },
];
export const T = { type: 0.62, typed: 1.92, approve: 3.3, wave: 4.5, turn: 20.98, note: 24.2, end: 27.35 };

export const TRACKS = {
  // the app, seen by the camera: a point in the app, and pixels per app unit
  "cam.x": [
    { t: 0, v: 720 }, { t: 0.1, v: 718, ease: "drift" },
    { t: 0.92, v: 560, ease: { whip: [0.3, 5] } },
    { t: 2.25, v: 722, ease: [0.45, 0, 0.12, 1] }, { t: 3.3, v: 728, ease: "drift" },
    { t: 4.5, v: 812, ease: [0.5, 0, 0.2, 1] }, { t: 5.55, v: 720, ease: { whip: [0.24, 4.6] } },
  ],
  "cam.y": [
    { t: 0, v: 436 }, { t: 0.1, v: 437, ease: "drift" },
    { t: 0.92, v: 580, ease: { whip: [0.3, 5] } }, { t: 3.3, v: 578, ease: "drift" },
    { t: 4.5, v: 580, ease: [0.5, 0, 0.2, 1] }, { t: 5.55, v: 335.3, ease: { whip: [0.24, 4.6] } },
  ],
  "cam.s": [
    { t: 0, v: 1.7 }, { t: 0.1, v: 1.71, ease: "drift" },
    { t: 0.92, v: 3.5, ease: { whip: [0.3, 5] } },
    { t: 2.25, v: 2.3, ease: [0.45, 0, 0.12, 1] }, { t: 3.3, v: 2.36, ease: "drift" },
    { t: 4.5, v: 2.95, ease: [0.5, 0, 0.2, 1] }, { t: 5.55, v: 1.5, ease: { whip: [0.24, 4.6] } },
  ],
  // light: the room steps back, the composer stays
  "room": [{ t: 0, v: 1 }, { t: 3.36, v: 1 }, { t: 3.75, v: 0.22, ease: "land" }, { t: 4.5, v: 0.26, ease: "drift" }, { t: 4.95, v: 0, ease: "land" }],
  "pool": [{ t: 0, v: 0 }, { t: 3.36, v: 0 }, { t: 3.8, v: 0.12, ease: "land" }, { t: 4.5, v: 0.12 }, { t: 5.4, v: 1, ease: "land" }, { t: 20, v: 1 }, { t: 22.6, v: 0.55, ease: "land" }, { t: 27.4, v: 0.55 }, { t: 28.8, v: 0.9, ease: "land" }],

  // the button: send -> Approve -> wave. 44 is the app's own circle, 118 the approval.
  "btn.w": [{ t: 0, v: 44 }, { t: 1.98, v: 44 }, { t: 2.3, v: 118, ease: { strike: [0.13, 0.86, 2.6, 0.4] } }, { t: 3.36, v: 118 }, { t: 3.7, v: 44, ease: { spring: [2.9, 0.6] } }],
  "btn.press": [{ t: 0, v: 1 }, { t: 3.24, v: 1 }, { t: 3.32, v: 0.93, ease: "land" }, { t: 3.4, v: 1, ease: { spring: [4, 0.45] } }, { t: 4.43, v: 1 }, { t: 4.5, v: 0.86, ease: "land" }, { t: 4.6, v: 1, ease: { spring: [3.2, 0.42] } }],
  "btn.ivory": [{ t: 0, v: 0 }, { t: 2.0, v: 0 }, { t: 2.22, v: 1, ease: "linear" }],
  "btn.arrow": [{ t: 0, v: 0 }, { t: 1.98, v: 0 }, { t: 2.2, v: 1, ease: "leave" }],
  "btn.label": [{ t: 0, v: 0 }, { t: 2.1, v: 0 }, { t: 2.42, v: 1, ease: "land" }, { t: 3.34, v: 1 }, { t: 3.46, v: 2, ease: "leave" }],
  "btn.slice": [{ t: 0, v: 0 }, { t: 3.5, v: 0 }, { t: 3.95, v: 1, ease: { spring: [2.3, 0.5] } }],
  "btn.disc": [{ t: 0, v: 0 }, { t: 3.5, v: 0 }, { t: 3.56, v: 1 }],
  "btn.end": [{ t: 0, v: 0 }, { t: 5.0, v: 0 }, { t: 5.4, v: 1, ease: "land" }],

  // the pointer, in app units until the studio, then in pixels
  "ptr.x": [{ t: 0, v: 860 }, { t: 2.2, v: 860 }, { t: 3.12, v: 1022, ease: [0.5, 0, 0.1, 1] }, { t: 3.42, v: 1022 }, { t: 3.78, v: 1042, ease: "land" }, { t: 4.02, v: 1042 }, { t: 4.42, v: 1055, ease: [0.5, 0, 0.1, 1] }],
  "ptr.y": [{ t: 0, v: 720 }, { t: 2.2, v: 720 }, { t: 3.12, v: 593, ease: [0.35, 0, 0.1, 1] }, { t: 3.42, v: 593 }, { t: 3.78, v: 636, ease: "land" }, { t: 4.02, v: 636 }, { t: 4.42, v: 599, ease: [0.4, 0, 0.1, 1] }],
  "ptr.o": [{ t: 0, v: 0 }, { t: 2.2, v: 0 }, { t: 2.4, v: 1 }, { t: 4.62, v: 1 }, { t: 4.8, v: 0 }, { t: 23.2, v: 0 }, { t: 23.4, v: 1 }, { t: 25.5, v: 1 }, { t: 25.8, v: 0 }],
  "ptr2.x": [{ t: 23.2, v: 1300 }, { t: 24.05, v: 1596, ease: [0.5, 0, 0.1, 1] }, { t: 24.6, v: 1596 }, { t: 25.6, v: 1700, ease: "travel" }],
  "ptr2.y": [{ t: 23.2, v: 1010 }, { t: 24.05, v: 402, ease: [0.3, 0, 0.1, 1] }, { t: 24.6, v: 402 }, { t: 25.6, v: 640, ease: "travel" }],

  // what the core is doing: how much each arrangement holds it
  "core.push": [{ t: 5.4, v: 0 }, { t: 19.9, v: 1, ease: "drift" }],
  "core.board": [{ t: 14.8, v: 0 }, { t: 15.05, v: 1, ease: { spring: [2.1, 0.62] } }, { t: 15.62, v: 1 }, { t: 15.95, v: 0, ease: { spring: [2.2, 0.8] } }],
  "core.frames": [{ t: 15.5, v: 0 }, { t: 15.8, v: 1, ease: { spring: [2.4, 0.66] } }, { t: 16.66, v: 1 }, { t: 16.95, v: 0, ease: { spring: [2.0, 0.8] } }],
  "core.step": [{ t: 15.67, v: 0 }, { t: 15.77, v: 1, ease: { spring: [4.2, 0.6] } }, { t: 15.9, v: 1 }, { t: 16.0, v: 2, ease: { spring: [4.2, 0.6] } }, { t: 16.07, v: 2 }, { t: 16.17, v: 3, ease: { spring: [4.2, 0.6] } }],
  "core.note": [{ t: 17.3, v: 0 }, { t: 17.6, v: 1, ease: { spring: [2.1, 0.55] } }, { t: 19.95, v: 1 }, { t: 20.2, v: 0, ease: "land" }],
  "core.grip": [{ t: 20.0, v: 0 }, { t: 20.3, v: 1, ease: { spring: [2.4, 0.7] } }],

  // through the gap, into the studio
  "gap": [{ t: 20.82, v: 0 }, { t: 22.75, v: 1, ease: { whip: [0.3, 4.4] } }],
  "gap.rush": [{ t: 20.95, v: 0 }, { t: 21.42, v: 1, ease: [0.6, 0, 0.6, 1] }, { t: 22.5, v: 0, ease: [0.25, 0, 0.15, 1] }],
  "studio.o": [{ t: 21.05, v: 0 }, { t: 21.4, v: 1 }],

  // the proof
  "note.sel": [{ t: 24.2, v: 0 }, { t: 24.42, v: 1, ease: "land" }],
  "note.press": [{ t: 24.12, v: 1 }, { t: 24.2, v: 0.965, ease: "land" }, { t: 24.3, v: 1, ease: { spring: [3.6, 0.5] } }],
  "head": [{ t: 24.23, v: 0 }, { t: 24.92, v: 12.48, ease: { whip: [0.3, 3.4] } }],

  // the word
  "studio.leave": [{ t: 27.35, v: 0 }, { t: 27.85, v: 1, ease: [0.5, 0, 0.3, 1] }],
  "word.arms": [{ t: 27.98, v: 0 }, { t: 28.75, v: 1 }],
  "mark.end": [{ t: 27.35, v: 0 }, { t: 28.35, v: 1, ease: { whip: [0.32, 4] } }],
};
