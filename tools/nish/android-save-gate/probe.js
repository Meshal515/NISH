// TEST APP ONLY. Read-only observation of the synthetic document; never clicks,
// requests a save, accesses bytes, reads a channel or sees a native nonce.
(() => {
  const id = document.getElementById("state");
  const status = (id?.textContent ?? "NO_DOM").trim();
  const valid = /^(?:NO_DOM|WAITING|READY [0-9a-f]{8}|PICK (?:cancel|pdf|html|bin|empty|denied)|DENIED|PASS cancel|PASS (?:pdf|html|bin|empty) [a-f0-9]{64}|FAIL(?: [?a-z-]{1,40})?)$/;
  const qa = window.__nishFixtureDiagnostics ?? {};
  const buttons = {};
  const width = innerWidth, height = innerHeight;
  for (const op of ["cancel", "pdf", "html", "bin", "empty", "denied"]) {
    const target = document.querySelector('button[data-mode="' + op + '"]');
    if (!target || target.disabled) continue;
    const r = target.getBoundingClientRect();
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    if (r.width < 24 || r.height < 24 || x < 1 || x >= width - 1 || y < 1 || y >= height - 1) continue;
    if (document.elementFromPoint(x, y) !== target) continue;
    buttons[op] = [x, y];
  }
  return {
    status: valid.test(status) ? status : "FAIL invalid-status",
    phase: Number(qa.phase || 0),
    identity: [qa.host === true, qa.trusted === true, qa.sourceNull === true, qa.onePort === true],
    guard: [window === top, isSecureContext, !!window.NishNative, typeof window.__nishPrepareSave === "function", typeof crypto.randomUUID === "function"],
    stage: Number(qa.stage || 0),
    clicked: Number(qa.clicked || 0),
    trustedClick: qa.trustedClick === true,
    ackCount: Number(qa.ackCount || 0),
    viewport: [width, height, devicePixelRatio, window.visualViewport?.scale ?? 1],
    buttons
  };
})()
