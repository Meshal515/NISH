const h = require('./harness.cjs');
const fs = require('fs');
const THREAD = '/efc1a674-c6e1-41ad-83cf-5a1631d7b670/thread%3Aproject%3Ada440343-d588-4986-accc-6585fea260a9%3Aec07c595-7425-4a84-9f74-ef2f27682bf1';
const SETTINGS = ['about','access','appearance','archived','beta','browser','chat','connections','devices','diagnostics','diffs','general','integrations','keybindings','labs','maintenance','projects','providers','scheduled-tasks','secrets','source-control','storage','threads'];
const screens = [
  ['home', '/new'], ['thread', THREAD], ['draft', '/draft/cf3a440d-9875-437d-96a4-04c07620664d'],
  ...['account','canvas','devices','library','projects','vault'].map(p => ['nish-' + p, '/nish/' + p]),
  ...SETTINGS.map(s => ['settings-' + s, '/settings/' + s]),
  ['issues', '/issues'], ['pull-requests', '/pull-requests'], ['usage', '/usage'], ['welcome', '/welcome'],
  ['add-project', '/new', async (p) => { for (const b of await p.$$('button')) { const l = await b.getAttribute('aria-label'); if (l && /إضافة مشروع/.test(l)) { await b.click(); break; } } }],
  ['palette', '/new', async (p) => { await p.keyboard.press('Control+k'); }],
  ['thread-menu', THREAD, async (p) => { const b = await p.$('[aria-label^="إجراءات"], [aria-label="خيارات المحادثة"]'); if (b) await b.click(); }],
  ['model-picker', THREAD, async (p) => { const b = await p.$('[data-chat-provider-model-picker-icon]'); if (b) await (await b.evaluateHandle(e => e.closest('button'))).asElement().click(); }],
  ['composer-plus', THREAD, async (p) => { const b = await p.$('[aria-label="إضافة"], [aria-label="إرفاق"], [data-nish-plus]'); if (b) await b.click(); }],
  ['right-details', THREAD, async (p) => { const b = await p.$('[aria-label="إظهار أو إخفاء لوحة التفاصيل"]'); if (b) await b.click(); }],
  ['right-terminal', THREAD, async (p) => { const b = await p.$('[aria-label="إظهار أو إخفاء الطرفية"]'); if (b) await b.click(); }],
  ['right-panel', THREAD, async (p) => { const b = await p.$('[aria-label="إظهار أو إخفاء اللوحة الجانبية"]'); if (b) await b.click(); }],
];
const hook = () => {
  window.__roots = new Set();
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject() { return 1; }, onCommitFiberRoot(_, root) { window.__roots.add(root); }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {}, on() {}, off() {}, emit() {}, sub() {} };
};
const collect = () => {
  const out = {};
  const nameOf = (t) => !t ? null : typeof t === 'function' ? (t.displayName || t.name) : t.$$typeof ? (t.displayName || nameOf(t.type) || nameOf(t.render)) : null;
  const area = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return 0;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return 0;
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    return w > 0 && h > 0 ? w * h : 0;
  };
  for (const root of window.__roots) {
    const stack = [[root.current, null]];
    while (stack.length) {
      const [f, owner] = stack.pop();
      if (!f) continue;
      let next = owner;
      const name = typeof f.type !== 'string' ? nameOf(f.type) : null;
      if (name && /^[A-Z]/.test(name) && name.length > 1) next = name;
      if (f.stateNode instanceof Element && owner) {
        const a = area(f.stateNode);
        if (a > 0) { out[owner] = out[owner] || { n: 0, a: 0 }; out[owner].n += 1; out[owner].a += Math.min(a, 40000); }
      }
      if (f.sibling) stack.push([f.sibling, owner]);
      if (f.child) stack.push([f.child, next]);
    }
  }
  return out;
};
(async () => {
  const form = process.argv[2];
  const result = {};
  for (const [name, route, act] of screens) {
    const { browser, ctx, page } = await h.open(form === 'pc' ? { desktop: true, w: 1440, h: 900 } : {});
    await ctx.addInitScript(hook);
    try {
      await page.goto(h.BASE + route); await page.waitForTimeout(+(process.env.WAIT || 9000));
      if (act) { await act(page); await page.waitForTimeout(1500); }
      result[name] = await page.evaluate(collect);
      if (Object.keys(result[name]).length === 0) { await page.reload(); await page.waitForTimeout(12000); if (act) { await act(page); await page.waitForTimeout(1500); } result[name] = await page.evaluate(collect); }
      const vis = Object.keys(result[name]).length;
      console.log(form, name, 'components', Object.keys(result[name]).length, 'visible', vis);
    } catch (e) { console.log(form, name, 'ERR', e.message.split('\n')[0]); }
    await browser.close();
  }
  fs.writeFileSync(`/tmp/claude-0/s/501160750547/scratchpad/census/${form}-own.json`, JSON.stringify(result));
})();
