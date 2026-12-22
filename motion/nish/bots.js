// NISH's bots are paper. The mark is a folded strip, so each of them is one sheet, folded into the thing it does.
// A body is a list of facets on a 100 x 110 field: points, then how much light that side of the fold gets.
const B = {
  cleo: { n: "Cleo", c: [63, 124, 240], eye: [[44.5, 57], [55.5, 57]], hip: [44, 56, 84], f: [["50,2 6,82 41,72", 0.14], ["50,2 41,72 50,92", -0.2], ["50,2 59,72 50,92", -0.34], ["50,2 59,72 94,82", 0]] }, // the way there: a paper plane
  otto: { n: "Otto", c: [240, 178, 38], eye: [[41, 36], [58, 36]], hip: [40, 60, 88], f: [["22,14 50,8 50,92 43,86 36,92 29,86 22,92", 0.16], ["50,8 78,14 78,92 71,86 64,92 57,86 50,92", -0.06]], x: '<path d="M30 58H43M57 58H70M30 67H40M61 67H70M30 76H43M64 76H70" stroke="#7a5200" stroke-width="3" opacity=".55"/>' }, // money: a receipt
  juno: { n: "Juno", c: [236, 91, 62], eye: [[39, 56], [60, 56]], hip: [40, 60, 90], f: [["14,20 86,20 86,36 14,36", -0.24], ["14,36 86,36 86,74 70,90 14,90", 0.08], ["86,74 70,74 70,90", -0.34]], x: '<path d="M32 12V26M68 12V26" stroke="#1c1512" stroke-width="5"/>' }, // the days: a calendar page with its corner turned
  pip: { n: "Pip", c: [231, 120, 171], eye: [[40, 66], [60, 66]], hip: [40, 60, 86], f: [["10,38 50,8 90,38", -0.26], ["10,38 90,38 90,88 10,88", 0.12], ["10,38 50,62 10,88", -0.02], ["90,38 50,62 90,88", -0.1]] }, // the post: an open envelope
  rey: { n: "Rey", c: [47, 158, 115], eye: [[41, 50], [59, 50]], hip: [40, 60, 88], f: [["28,14 4,51 28,88", -0.2], ["28,14 72,14 72,88 28,88", 0.12], ["72,14 96,51 72,88", -0.32]] }, // code: two brackets and what is between them
  moss: { n: "Moss", c: [125, 98, 217], eye: [[33, 50], [67, 50]], hip: [42, 58, 88], f: [["50,24 8,12 8,78 50,92", 0.14], ["50,24 92,12 92,78 50,92", -0.14]] }, // reading: an open book
  noor: { n: "Noor", c: [86, 104, 132], eye: [[37, 74], [54, 74]], hip: null, asleep: 1, f: [["46,34 2,92 66,92", 0.1], ["46,34 66,92 98,92", -0.24]] }, // the night: a tent, asleep
};
const lit = ([r, g, b], v) => `rgb(${[r, g, b].map((c) => Math.round(v > 0 ? c + (255 - c) * v : c * (1 + v))).join(",")})`, tone = (k, v = 0) => lit(B[k].c, v);
/** look: where the eyes go, -1 to 1. step: a walk, in radians, or null when it stands. hop: up, in units. */
const bot = (k, s, { look = [0, 0], blink = 0, mouth = 0, tilt = 0, hop = 0 } = {}) => {
  const b = B[k], eye = ([x, y]) => (b.asleep || blink > 0.5 ? `<path d="M${x - 4} ${y}q4 4 8 0" fill="none" stroke="#120f0c" stroke-width="3" stroke-linecap="round"/>` : `<rect x="${x + look[0] * 3 - 2.4}" y="${y + look[1] * 3 - 5}" width="4.8" height="10" rx="2.4" fill="#120f0c"/>`), [[ax, y], [bx]] = b.eye, m = (ax + bx) / 2 + look[0] * 3, g = 110 - hop;
  const leg = b.hip ? [b.hip[0], b.hip[1]].map((x) => `<path d="M${x} ${b.hip[2]}V${g - 1.5}h5" fill="none" stroke="#120f0c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join("") : "";
  return `<svg width="${s}" height="${s * 1.1}" viewBox="0 0 100 110" style="flex:none;overflow:visible;display:block"><g transform="translate(0 ${-hop + (b.hip ? 0 : 17)})">${leg}<g transform="rotate(${tilt} 50 90)" stroke-linejoin="round">${b.f.map(([p, v]) => `<polygon points="${p}" fill="${tone(k, v)}" stroke="${tone(k, v)}" stroke-width=".7"/>`).join("")}${b.x ?? ""}${b.eye.map(eye).join("")}${b.asleep || k === "moss" ? "" : `<path d="M${m - 3.5} ${y + 10}q3.5 ${mouth ? 7 : 3} 7 0${mouth ? "z" : ""}" fill="${mouth ? "#120f0c" : "none"}" stroke="#120f0c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`}</g></g></svg>`;
};
