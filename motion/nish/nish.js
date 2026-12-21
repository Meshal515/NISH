// NISH's own parts, shared by its six shapes: the app's icons, its mark, its composer, and time.
// Every shape is a page that runs by itself; the film asks for a moment with seek(t).
const ICONS = {
  menu: "M4 9h16M4 15h10",
  close: "M6 6l12 12M18 6L6 18",
  panel: "M7 4h10l3 3v10l-3 3H7l-3-3V7zM15 4v16",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20 20",
  newchat: "M12 4H7L4 7v10l3 3h10l3-3v-5M9 15l1-4 8-8 3 3-8 8z",
  tasks: "M7 4h10l3 3v10l-3 3H7l-3-3V7zM7 13l3 0 2-5 2 8 1-3h2",
  canvas: "M4 4h6v6H4zM14 14h6v6h-6zM10 7h4l3 3v4",
  plugins: "M12 3l4 4-4 4-4-4zM4 14h6v6H4zM14 14h6v6h-6z",
  auto: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l4 2",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  home: "M4 10l8-7 8 7v8l-2 2h-3v-6H9v6H6l-2-2z",
  folder: "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2z",
  vault: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 8l4 4-4 4-4-4z",
  library: "M4 5h4v15H4zM8 5h4v15H8zM14.2 6.6l3.8-1.1 3.6 13.4-3.8 1.1z",
  user: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 20v-1l3-4h10l3 4v1z",
  chev: "M7 10l5 5 5-5",
  fwd: "M10 7l5 5-5 5",
  back: "M14 7l-5 5 5 5",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.01",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  plus: "M12 5v14M5 12h14",
  send: "M12 19V6M6.5 11.5L12 6l5.5 5.5",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v4",
  usage: "M5 19v-6M12 19V5M19 19v-9",
  pin: "M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5",
  gear: "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M5 12l5 5 9-10",
  term: "M5 8l5 4-5 4M13 17h6",
  file: "M6 3h8l4 4v14H6zM14 3v5h4",
  shield: "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6z",
  shieldoff: "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6zM4 3l16 18",
  branch: "M7 4v16M17 4v3l-4 5H7",
  globe: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18c-3-3-3-15 0-18",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  paint: "M4 4h16v7H4zM12 11v4M10 15h4v5h-4z",
  info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v6M12 7h.01",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  archive: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  pr: "M7 6v12M17 18V9l-3-3h-2M14 3l-3 3 3 3",
  issue: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 12h.01",
  flow: "M4 4h6v6H4zM14 14h6v6h-6zM7 10v4l3 3h4",
  lang: "M4 6h10M9 4v2c0 5-2 8-5 10M6 10c2 3 4 5 7 6M13 20l4-9 4 9M14.5 17h5",
  phone: "M8 3h8l1 1v16l-1 1H8l-1-1V4zM11 18h2",
  install: "M12 4v10M8 10l4 4 4-4M4 15v3l2 2h12l2-2v-3",
  hidden:
    "M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5M4 4l16 16",
  battery: "M4 8h14l1 1v6l-1 1H4l-1-1V9zM21 11v2M7 11v2M10 11v2",
  ask: "M4 7l3-3h10l3 3v6l-3 3H7l-3-3zM10 8.5a2 2 0 1 1 2.5 2c-.5.2-.5.5-.5 1M12 13.5h.01",
  bell: "M6 16v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21h4",
  pulse: "M3 12h4l2-5 4 10 2-5h6",
  restart: "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5",
  link: "M10 14l4-4M8 11l-3 3 5 5 3-3M16 13l3-3-5-5-3 3",
};
const CLAUDE = "m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z";
const MARK = ["M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z", "M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z", "M490 571L537 540L765 695V744L730 766L490 609Z"];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, p) => a + (b - a) * p;
const bez = (x1, y1, x2, y2) => (x) => { x = clamp(x); let lo = 0, hi = 1, s = x; for (let i = 0; i < 22; i++) { s = (lo + hi) / 2; 3 * s * (1 - s) ** 2 * x1 + 3 * s * s * (1 - s) * x2 + s ** 3 < x ? (lo = s) : (hi = s); } return 3 * s * (1 - s) ** 2 * y1 + 3 * s * s * (1 - s) * y2 + s ** 3; };
const land = bez(0.16, 1, 0.3, 1), travel = bez(0.6, 0, 0.1, 1), span = (t, at, d = 0.5) => clamp((t - at) / d);
const spring = (t, f = 2, z = 0.6) => { if (t <= 0) return 0; const w = f * 2 * Math.PI, d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t)); };
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const icon = (n, size = 18, w = 1.8) => `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${n === "more" ? 2.8 : w}" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n]}"/></svg>`;
const mark = (h = 20, cls = "") => `<svg class="mark ${cls}" height="${h}" width="${(h * 530) / 618}" viewBox="362 327 530 618" fill="currentColor" style="overflow:visible">${MARK.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
const claude = (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 257 257"><path fill="#d97757" d="${CLAUDE}"/></svg>`;
/** The app's working mark, with its own keyframes: three strokes part and return every 2.8 s. */
const EASE = bez(0.23, 1, 0.32, 1);
function working(svg, t, on = true) {
  const p = on ? (((t / 2.8) % 1) + 1) % 1 : 0, at = (ks) => { let i = 1; while (i < ks.length - 1 && p > ks[i][0]) i++; const [a, b] = [ks[i - 1], ks[i]], e = EASE((p - a[0]) / (b[0] - a[0])); return a[1].map((v, j) => lerp(v, b[1][j], e)); };
  const [x, y, o] = at([[0, [0, 0, 1]], [0.14, [0, 0, 1]], [0.44, [72, 42, 0.72]], [0.66, [10, 6, 0.96]], [0.84, [0, 0, 1]], [1, [0, 0, 1]]]), [s, q] = at([[0, [1, 1]], [0.14, [1, 1]], [0.4, [0.76, 0.45]], [0.68, [1.06, 1]], [0.84, [1, 1]], [1, [1, 1]]]), [r, k] = at([[0, [0, 1]], [0.42, [-7, 0.95]], [0.74, [2, 1.02]], [1, [0, 1]]]), P = svg.children;
  P[0].style.cssText = `transform:translate(${-x}px,${-y}px);opacity:${o}`; P[1].style.cssText = `transform:translate(${x}px,${y}px);opacity:${o}`; P[2].style.cssText = `transform-origin:627px 653px;transform:scale(${s});opacity:${q}`; svg.style.transform = `rotate(${r}deg) scale(${k})`;
}
/** The composer never leaves. In the film it is the one object that travels from shape to shape. */
const composer = (ph, { mic = true } = {}) => `<div class="composer" data-composer><span class="c plus">${icon("plus", 20)}</span><span class="ph">${ph}</span>${mic ? icon("mic", 18) : ""}<span class="c send">${icon("send", 18, 2)}</span></div>`;
const model = (effort = "Medium") => `<span class="chip model"><b>Opus 5.6</b>${claude()}<span class="m">${effort}</span></span>`;
/** Who is answering: the app's own line above a reply. NISH is the app; the model is the one who talks. */
const by = (at = null, account = "Claude") => `<div class="by row"${at == null ? "" : ` data-in="${at}"`}><span class="av">${claude(16)}</span><b>Opus 5.6</b><span class="acc">${account}</span>${icon("chev", 14)}</div>`;
/** Words arrive the way the model streams them. Mark an element data-say="start seconds" (and data-wps). */
function prepare(root = document) {
  $$("[data-say]", root).forEach((el) => { const walk = (n) => { for (const c of [...n.childNodes]) if (c.nodeType === 3) { const f = document.createDocumentFragment(); c.textContent.split(/(\s+)/).forEach((w) => { if (!w.trim()) f.append(w); else { const s = document.createElement("span"); s.className = "w"; s.textContent = w; f.append(s); } }); c.replaceWith(f); } else if (c.nodeType === 1 && c.matches(".cite,.i,svg")) c.classList.add("w"); else walk(c); }; walk(el); el._w = $$(".w", el); });
}
function say(t, root = document) { $$("[data-say]", root).forEach((el) => { const at = +el.dataset.say, wps = +(el.dataset.wps ?? 16); el._w.forEach((w, i) => { w.style.opacity = land(span(t, at + i / wps, 0.28)); }); }); }
/** Rows that are dealt in: data-in="start", from below unless data-from says otherwise. */
function deal(t, root = document) { $$("[data-in]", root).forEach((el) => { const p = land(span(t, +el.dataset.in, 0.55)), [x, y] = (el.dataset.from ?? "0,14").split(",").map(Number); el.style.opacity = clamp(p * 1.6); el.style.transform = p < 1 ? `translate(${(1 - p) * x}px,${(1 - p) * y}px)` : "none"; }); }
function shape({ frame }) {
  document.body.insertAdjacentHTML("afterbegin", ""); prepare(); const film = location.hash.includes("film"); document.documentElement.classList.toggle("film", film);
  window.seek = (t) => { deal(t); say(t); $$(".mark.working").forEach((m, i) => working(m, t + i * 0.9)); frame(t); };
  window.rects = () => ({ composer: (({ x, y, width, height }) => [x, y, width, height])($("[data-composer]").getBoundingClientRect()), panels: $$("[data-panel]").map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0]; }) });
  document.fonts.ready.then(() => { window.ready = true; if (film || location.hash.includes("still")) return window.seek(9); const t0 = performance.now(); const go = () => { window.seek((performance.now() - t0) / 1000); requestAnimationFrame(go); }; go(); });
}
