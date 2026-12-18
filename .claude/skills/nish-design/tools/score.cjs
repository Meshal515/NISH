#!/usr/bin/env node
// NISH design scorecard: the same measurements on every screen, phone and PC, before and after a change.
// Usage: BASE=http://127.0.0.1:5733 STATE=<signed-in storageState.json> node score.cjs <out.json> [screen ...]
// Needs a running branded build (see scorecard.md). Reads the page only; changes nothing.
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = process.env.BASE || "http://127.0.0.1:5733";
const FORMS = {
  phone: { w: 411, h: 834, phone: true },
  pc: { w: 1440, h: 900, phone: false },
};
const clickLabel = (re) => async (p) => {
  for (const b of await p.$$("button")) {
    const l = (await b.getAttribute("aria-label")) || "";
    if (re.test(l) && (await b.isVisible())) return b.click({ timeout: 3000 }).catch(() => {});
  }
};
const SCREENS = {
  home: ["/new"],
  palette: ["/new", async (p) => p.keyboard.press("Control+k")],
  "add-project": ["/new", clickLabel(/إضافة مشروع/)],
  settings: ["/settings/general"],
  "settings-projects": ["/settings/projects"],
  library: ["/nish/library"],
  account: ["/nish/account"],
};

// Runs inside the page: every number here is computed from the rendered DOM.
function measure(form) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05;
  };
  // Any CSS colour (oklch, lab, color-mix results) to sRGB, through a 1x1 canvas.
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const parse = (c) => {
    if (!c || c === "transparent") return null;
    if (cache.has(c)) return cache.get(c);
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = "#000";
    cv.fillStyle = c;
    cv.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data;
    const v = a === 0 ? null : { r, g, b, a: a / 255 };
    cache.set(c, v);
    return v;
  };
  const lum = ({ r, g, b }) => {
    const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let base = parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
    for (const c of layers.reverse())
      base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a), a: 1 };
    return base;
  };
  const all = [...document.querySelectorAll("body *")].filter(visible);

  // 1. Text contrast (WCAG AA): share of visible text elements below 4.5:1 (3:1 for large text).
  let texts = 0, lowContrast = 0;
  const low = [];
  for (const el of all) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    if (!fg) continue;
    const bg = bgOf(el);
    const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [a, b] = [lum(mix), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    texts++;
    if (ratio < need) { lowContrast++; if (low.length < 8) low.push(el.textContent.trim().slice(0, 30) + " " + ratio.toFixed(2)); }
  }

  // 2. Targets: interactive elements under the form's minimum (44 phone, 24 PC).
  const minTarget = form === "phone" ? 44 : 24;
  const controls = all.filter((e) => e.matches("button, a[href], input, select, textarea, [role=button], [role=option], [role=menuitem], [role=tab], [role=switch], [role=checkbox]"));
  const small = controls.filter((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < minTarget; });

  // 3. Names: icon-only controls with no accessible name.
  const unnamed = controls.filter((e) => e.matches("button, [role=button], a[href]") && !(e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.textContent.trim() || e.getAttribute("title")));

  // 4. Consistency: how many distinct values the screen uses.
  const distinct = (fn) => new Set(all.map(fn).filter(Boolean)).size;
  const radii = distinct((e) => { const v = getComputedStyle(e).borderTopLeftRadius; return v !== "0px" ? v : null; });
  const shadows = distinct((e) => { const v = getComputedStyle(e).boxShadow; return v !== "none" ? v : null; });
  const fontSizes = distinct((e) => ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ? getComputedStyle(e).fontSize : null));
  const families = distinct((e) => ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ? getComputedStyle(e).fontFamily.split(",")[0] : null));

  // 5. Boxes: framed surfaces (border or shadow + radius + own background) and how many sit inside another.
  const boxed = all.filter((e) => {
    const cs = getComputedStyle(e);
    const framed = (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") || cs.boxShadow !== "none";
    const r = e.getBoundingClientRect();
    return framed && parseFloat(cs.borderTopLeftRadius) > 4 && (parse(cs.backgroundColor)?.a || 0) > 0 && r.width > 120 && r.height > 40;
  });
  const nested = boxed.filter((e) => boxed.some((o) => o !== e && o.contains(e)));
  const shadowedControls = controls.filter((e) => getComputedStyle(e).boxShadow !== "none" && !e.matches(":focus-visible"));

  // 6. Motion hygiene.
  let transitionAll = 0, slow = 0;
  for (const e of all) {
    const cs = getComputedStyle(e);
    const props = cs.transitionProperty.split(","), durs = cs.transitionDuration.split(",").map(parseFloat);
    if (props.some((p, i) => p.trim() === "all" && (durs[i] ?? durs[0]) > 0)) transitionAll++;
    if (durs.some((d) => d > 0.4)) slow++;
  }

  // 7. RTL and language: Latin-only words in the interface chrome, and arrows that did not turn.
  const rtl = document.documentElement.dir === "rtl" || getComputedStyle(document.body).direction === "rtl";
  const latin = all.filter((e) => {
    if (e.closest("code, pre, [translate=no], .xterm, [data-nish-latin]")) return false;
    return [...e.childNodes].some((n) => n.nodeType === 3 && /^[A-Za-z][A-Za-z .,'-]{2,}$/.test(n.textContent.trim()));
  }).map((e) => e.textContent.trim().slice(0, 30));
  const arrows = all.filter((e) => e.matches("svg.lucide-arrow-left, svg.lucide-arrow-right, svg.lucide-chevron-left, svg.lucide-chevron-right"));
  const unturned = rtl ? arrows.filter((e) => !/-1/.test(getComputedStyle(e).scale + getComputedStyle(e).transform)).length : 0;

  return {
    texts, lowContrast, lowExamples: low,
    controls: controls.length, smallTargets: small.length, unnamed: unnamed.length,
    radii, shadows, fontSizes, families,
    boxes: boxed.length, nestedBoxes: nested.length, shadowedControls: shadowedControls.length,
    transitionAll, slowTransitions: slow,
    rtl, latinWords: latin.length, latinExamples: [...new Set(latin)].slice(0, 8), unturnedArrows: unturned,
    overflowX: document.documentElement.scrollWidth > innerWidth + 1,
  };
}

// Focus: Tab through the first 15 stops and count the ones with no visible change.
async function focusAudit(page) {
  let missing = 0, stops = 0;
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none";
      return { ring };
    });
    if (!r) continue;
    stops++;
    if (!r.ring) missing++;
  }
  return { focusStops: stops, focusMissing: missing };
}

(async () => {
  const [out, ...wanted] = process.argv.slice(2);
  if (!out) throw new Error("usage: node score.cjs <out.json> [screen ...]");
  const names = wanted.length ? wanted : Object.keys(SCREENS);
  const browser = await chromium.launch();
  const result = {};
  for (const [form, f] of Object.entries(FORMS)) {
    for (const name of names) {
      const [path, act] = SCREENS[name];
      const ctx = await browser.newContext({
        viewport: { width: f.w, height: f.h }, isMobile: f.phone, hasTouch: f.phone, locale: "ar", colorScheme: process.env.SCHEME || "dark",
        storageState: process.env.STATE && fs.existsSync(process.env.STATE) ? process.env.STATE : undefined,
        userAgent: f.phone ? "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Mobile Safari/537.36" : undefined,
      });
      if (f.phone) await ctx.addInitScript(() => { window.NishNative = new Proxy({}, { get: () => () => null, has: () => true }); });
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(BASE + path, { waitUntil: "load" });
      await page.waitForTimeout(+(process.env.WAIT || 6000));
      let openMs = null;
      if (act) {
        const before = await page.evaluate(() => document.querySelectorAll("[role=dialog], [role=listbox], [data-open]").length);
        const s = Date.now();
        await act(page);
        await page.waitForFunction((n) => document.querySelectorAll("[role=dialog], [role=listbox], [data-open]").length > n, before, { timeout: 3000 }).catch(() => {});
        openMs = Date.now() - s;
        await page.waitForTimeout(800);
      }
      const m = await page.evaluate(measure, form);
      const focus = act ? { focusStops: null, focusMissing: null } : await focusAudit(page);
      result[`${form}/${name}`] = { ...m, ...focus, openMs, loadMs: Date.now() - t0 };
      await ctx.close();
      process.stdout.write(`${form}/${name} `);
    }
  }
  await browser.close();
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log("\nwritten", out);
})();
