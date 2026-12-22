// Everything the film has shown, as small moving pictures: the ten shapes, the footage, the drawings, the scenes themselves.
// `node tools/gather.mjs` fills cache/all from what exists; whatever is missing is simply not on the wall.
export const SOURCES = { // name: [how many frames it moves for, how it is made]
  ...Object.fromEntries([26, 92, 152, 175, 199, 247, 258, 280, 351, 392, 419, 464, 513, 579, 607, 679, 740].map((k) => [`hf${k}`, [6, "clip", "hf", k]])), ...Object.fromEntries([10, 48, 80, 86, 166, 200, 206, 211, 230].map((k) => [`duel${k}`, [6, "clip", "duel", k]])), ...Object.fromEntries([0, 1, 2, 3].map((i) => [`sketch${i}`, [1, "sketch", i]])),
  ...Object.fromEntries(["street", "ring", "desert-low", "snow", "desert-crane", "desert-top", "desert-crash", "desert-orbit", "desert-wide"].map((k) => [k, [1, "still", `nish/img/${k}.jpg`]])), ...Object.fromEntries(["queue", "study", "write", "design", "repo", "code", "desk", "bots", "look", "film"].map((k) => [k, [6, "page", k]])),
  ...Object.fromEntries([2.2, 7.2, 9.6, 13.2, 17.6, 19.4, 24.4, 27.6].map((t) => [`studio${t}`, [6, "video", "studio2", t]])), ...Object.fromEntries([2.9, 6.6, 8.8, 12.4, 15.2, 20.4, 28.4].map((t) => [`higgs${t}`, [6, "video", "higgsfield", t]])),
};
export const small = (k, i) => `cache/all/${k}-${i}.jpg`;
