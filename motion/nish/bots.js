// NISH's bots. The mark is a folded strip, so each bot's sign is one sheet folded into the thing it does. No faces: it is a tool's sign.
// A sign is a list of facets on a 100 x 100 field: points, then how much light that side of the fold gets.
const B = {
  cleo: { n: "Cleo", job: "Travel", c: [86, 142, 255], f: [["50,4 4,88 40,74", 0.2], ["50,4 40,74 50,96", -0.22], ["50,4 60,74 50,96", -0.38], ["50,4 60,74 96,88", 0]] },
  otto: { n: "Otto", job: "Money", c: [240, 182, 52], f: [["18,10 50,4 50,96 42,89 34,96 26,89 18,96", 0.18], ["50,4 82,10 82,96 74,89 66,96 58,89 50,96", -0.1]] },
  juno: { n: "Juno", job: "Calendar", c: [242, 104, 76], f: [["10,8 90,8 90,28 10,28", -0.3], ["10,34 90,34 90,72 70,92 10,92", 0.08], ["90,72 70,72 70,92", -0.36]] },
  pip: { n: "Pip", job: "Mail", c: [232, 128, 178], f: [["8,34 50,4 92,34", -0.3], ["8,34 50,62 8,92", 0.04], ["92,34 50,62 92,92", -0.1], ["8,92 50,62 92,92", 0.2]] },
  rey: { n: "Rey", job: "Code", c: [72, 184, 140], f: [["28,10 2,50 28,90", -0.24], ["34,10 66,10 66,90 34,90", 0.12], ["72,10 98,50 72,90", -0.34]] },
  moss: { n: "Moss", job: "Reading", c: [150, 124, 240], f: [["50,20 6,8 6,80 50,94", 0.16], ["50,20 94,8 94,80 50,94", -0.18]] },
  noor: { n: "Noor", job: "Nights", c: [132, 150, 178], f: [["44,14 2,88 62,88", 0.12], ["44,14 62,88 98,88", -0.3]] },
};
const tone = (k, v = 0, a = 1) => { const c = B[k].c.map((x) => Math.round(v > 0 ? x + (255 - x) * v : x * (1 + v))); return a < 1 ? `rgba(${c},${a})` : `rgb(${c})`; };
const bot = (k, s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100" style="flex:none;display:block">${B[k].f.map(([p, v]) => `<polygon points="${p}" fill="${tone(k, v)}"/>`).join("")}</svg>`;
