"""Walks the engine's screen at phone size and takes pictures of every page, menu and sheet.

Usage: shot.py <pairing link> <out dir>. Besides the pictures it writes audit.json: for each page, the English text
left on it (NISH's phone screens are Arabic) and whether anything spills sideways.
"""
import json
import re
import sys

from playwright.sync_api import sync_playwright

link, out = sys.argv[1], sys.argv[2]
EVERYTHING = sys.argv[3:] == ["all"]  # the full walk takes minutes; a release build only needs a look

PAGES = [
    "/", "/new", "/nish/projects", "/nish/project", "/nish/vault", "/nish/canvas", "/nish/account", "/usage",
    "/pull-requests", "/issues", "/workflows", "/welcome", "/connect", "/settings",
] + ["/settings/" + n for n in (
    "general", "appearance", "chat", "threads", "voice", "keybindings", "about", "providers", "tools", "secrets",
    "snap-shot", "projects", "source-control", "worktrees", "diffs", "scheduled-tasks", "connections", "devices",
    "browser", "access", "maintenance", "diagnostics", "labs", "archived", "integrations", "storage", "beta",
    "open-source-licenses")]

SCROLLER = """(step) => {
  const all = [...document.querySelectorAll('*')].filter(e => {
    const s = getComputedStyle(e);
    return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 300;
  }).sort((a, b) => b.clientHeight - a.clientHeight);
  if (!all.length) return false;
  const e = all[0], before = e.scrollTop;
  e.scrollTop = before + step;
  return e.scrollTop > before;
}"""

AUDIT = """() => {
  const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement, text = walk.currentNode.textContent.trim();
    if (!el || !/[A-Za-z]{3}/.test(text) || !el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) seen.add(text.slice(0, 80));
  }
  for (const el of document.querySelectorAll('[placeholder]'))
    if (/[A-Za-z]{3}/.test(el.placeholder)) seen.add('placeholder: ' + el.placeholder);
  return {english: [...seen], sideways: document.documentElement.scrollWidth > innerWidth + 1};
}"""

audit, errors, count = {}, {}, 0

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 412, "height": 882}, device_scale_factor=1.5, is_mobile=True,
                            has_touch=True, color_scheme="dark", locale="ar-SA")
    def broke(e):
        """Each different error once, with how often it came and the code it came from."""
        key = f"{page.url.split('#')[0][-70:]}: {str(e)[:260]}"
        errors[key] = errors.get(key) or {"after": count, "times": 0, "stack": (e.stack or "")[:3000]}
        errors[key]["times"] += 1
    page.on("pageerror", broke)
    # Stand in for the Android shell, so the parts only the app has (GitHub, the microphone) are photographed too.
    page.add_init_script("""
      let github = {login: "", step: "IDLE", code: "", error: ""};
      window.NishNative = {
        githubState: () => JSON.stringify(github), githubRefresh() {}, githubOpen() {}, githubSignOut() {},
        githubSignIn() { github = {...github, step: "WAITING", code: "1A2B-3C4D"}; },
        githubCancel() { github = {...github, step: "IDLE", code: ""}; },
        micStart() {}, micFinish() {}, micCancel() {},
      };
    """)
    page.goto(link)
    page.wait_for_timeout(12000)
    text = page.inner_text("body")
    assert "/pair" not in page.url, "pairing did not finish"
    assert len(text.strip()) > 20, "empty screen"
    base = "/".join(page.url.split("/")[:3])

    def shot(name):
        global count
        count += 1
        page.screenshot(path=f"{out}/{count:03d}-{name}.jpg", type="jpeg", quality=70)
        audit[f"{count:03d}-{name}"] = page.evaluate(AUDIT)

    def go(path):
        page.goto(base + path)
        page.wait_for_timeout(2500)

    def popups(name, limit):
        """Opens the menus, selects and sheets of the page, one at a time."""
        triggers = "[aria-haspopup]:visible, [data-nish-popup]:visible"
        total = min(page.locator(triggers).count(), limit)
        for i in range(total):
            try:
                page.locator(triggers).nth(i).click(timeout=1500)
                page.wait_for_timeout(700)
                shot(f"{name}-popup{i + 1}")
                page.keyboard.press("Escape")
                page.wait_for_timeout(500)
            except Exception as e:  # an element that moved or is covered is not worth stopping for
                print("SKIP", name, i, str(e).split("\n")[0][:120])

    for path in PAGES if EVERYTHING else ["/", "/nish/account", "/settings"]:
        name = path.strip("/").replace("/", "-") or "home"
        try:
            go(path)
            shot(name)
            for n in range(2, 5):
                if not page.evaluate(SCROLLER, 740):
                    break
                page.wait_for_timeout(500)
                shot(f"{name}-{n}")
            go(path)
            popups(name, 5)
        except Exception as e:
            print("FAIL", name, str(e).split("\n")[0][:200])

    def home():
        """The composer; "Start" gets past the first-run page when no agent counts as ready."""
        go("/")
        # past the first-run page, then past "no project yet": either one hides the composer
        for label in ("^(Start|ابدأ)$", "^(Start without a project|ابدأ بدون مشروع)$"):
            button = page.get_by_role("button", name=re.compile(label))
            if button.count():
                button.first.click(timeout=2000)
                page.wait_for_timeout(1800)

    def step(name, path, *clicks):
        """A state reached by tapping: each click is a CSS selector or visible text."""
        try:
            home() if path == "/" else go(path)
            for target in clicks:
                found = page.locator(target) if re.match(r"^[\[\.#]|^button", target) else page.get_by_text(target)
                found.first.click(timeout=2500)
                page.wait_for_timeout(900)
            shot(name)
        except Exception as e:
            print("FAIL", name, str(e).split("\n")[0][:200])

    if not EVERYTHING:
        browser.close()
        sys.exit(0)

    try:
        go("/welcome")
        page.get_by_role("button", name=re.compile("^(ربط|Connect)$")).first.click(timeout=2000)
        page.wait_for_timeout(1600)
        shot("setup-github-code")
    except Exception as e:
        print("FAIL setup-github", str(e).split("\n")[0][:200])
    step("setup-accounts", "/welcome", "Claude")
    step("drawer", "/", '[data-sidebar="trigger"]')
    step("drawer-more", "/", '[data-sidebar="trigger"]', "المزيد")
    step("skills-tab", "/settings/tools", "السكلز")
    step("add-server", "/settings/tools", "Add server")
    step("composer-typing", "/", '[data-testid="composer-editor"], [contenteditable="true"]')
    step("plan-on", "/", "button[aria-pressed]")
    try:
        home()
        shot("composer-home")
        popups("composer-home", 6)
        try:
            home()
            page.locator('[data-sidebar="trigger"]').first.click(timeout=3000)
            page.wait_for_timeout(1200)
            shot("drawer")
        except Exception as e:
            print("FAIL drawer", str(e).split("\n")[0][:200])
        try:
            home()
            page.locator("[data-nish-model]").first.click(timeout=3000)
            page.wait_for_timeout(1500)
            shot("model-sheet")
            home()
            page.locator("[data-nish-effort]").first.click(timeout=3000)
            page.wait_for_timeout(1200)
            shot("effort-sheet")
            slider = page.get_by_role("slider").first
            for name, key in (("max", "ArrowLeft"), ("medium", "ArrowRight"), ("low", "ArrowRight")):
                slider.focus()
                for _ in range({"max": 4, "medium": 3, "low": 1}[name]):
                    page.keyboard.press(key)
                    page.wait_for_timeout(250)
                page.wait_for_timeout(2000)
                shot(f"model-sheet-{name}")
        except Exception as e:
            print("FAIL model-sheet", str(e).split("\n")[0][:200])
            shot("model-sheet-failed")
        try:
            home()
            page.get_by_role("button", name=re.compile("^(إضافة|Add)$")).first.click(timeout=3000)
            page.wait_for_timeout(900)
            shot("plus-sheet")
        except Exception as e:
            print("FAIL plus-sheet", str(e).split("\n")[0][:200])
        # a long document must become a file, whether it is pasted or typed in by the keyboard's clipboard
        long_text = "# خطة\n\n" + "- بند طويل في ملف التعليمات يشرح المطلوب بالتفصيل\n" * 120
        for way in ("paste", "keyboard"):
            try:
                home()
                editor = page.locator('[contenteditable="true"]').first
                editor.click()
                if way == "paste":
                    editor.evaluate("""(el, text) => { const data = new DataTransfer(); data.setData('text/plain', text);
                        el.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true})) }""",
                                    long_text)
                else:
                    page.keyboard.insert_text(long_text)
                page.wait_for_timeout(1500)
                print("LONGTEXT", way, "chars in editor:", len(editor.inner_text()), "of", len(long_text))
                shot(f"long-{way}")
            except Exception as e:
                print("FAIL long-text", way, str(e).split("\n")[0][:200])
        home()
        page.locator('[contenteditable="true"]').first.fill("سو لي صفحة هبوط بسيطة لمتجر عطور فيها قسم للمنتجات وطريقة للتواصل")
        shot("composer-filled")
        page.locator("[data-nish-send]").first.click(timeout=3000)
        page.wait_for_timeout(1500)
        shot("thread-working")
        page.wait_for_timeout(3500)
        shot("thread-activity")
        page.wait_for_timeout(5000)
        shot("thread-approval")
        popups("thread", 8)
        thread = page.url
        ask = page.get_by_role("button", name=re.compile("Approve|Allow|اسمح|وافق"))
        if ask.count():  # with full access nothing asks
            ask.first.click(timeout=3000)
            page.wait_for_timeout(3000)
        shot("thread-done")
        page.mouse.wheel(0, -700)
        page.wait_for_timeout(900)
        shot("thread-done-up")
        # what each part of a finished reply opens
        for name, words in (("summary", "انتهى في|Worked for|Finished"), ("read", "قرأ|Read"), ("edit", "Login.tsx"),
                            ("command", "npm test")):
            try:
                page.get_by_text(re.compile(words)).last.click(timeout=2500)
                page.wait_for_timeout(1500)
                shot(f"thread-open-{name}")
            except Exception as e:
                print("SKIP open", name, str(e).split("\n")[0][:120])
        go(thread[len(base):])
        for label in ("الملفات", "التغييرات", "الطرفية", "المتصفح وبقية الأدوات", "تفاصيل المحادثة والمهام"):
            try:
                page.locator("[data-nish-topbar]").get_by_role("button", name=re.compile("المزيد|More")).first.click(timeout=2500)
                page.wait_for_timeout(700)
                page.get_by_text(label).last.click(timeout=2500)
                page.wait_for_timeout(2500)
                shot({"الملفات": "panel-files", "التغييرات": "panel-changes", "الطرفية": "panel-terminal", "المتصفح وبقية الأدوات": "panel-tools"}.get(label, "panel-details"))
                go(thread[len(base):])
            except Exception as e:
                print("SKIP panel", str(e).split("\n")[0][:120])
        page.emulate_media(color_scheme="light")
        for name, path in (("light-thread", thread[len(base):]), ("light-home", "/"), ("light-settings", "/settings"),
                           ("light-usage", "/usage"), ("light-tools", "/settings/tools")):
            go(path)
            shot(name)
        page.emulate_media(color_scheme="dark")
        go("/")
        step("drawer-with-chat", "/", '[data-sidebar="trigger"]')
        go("/nish/projects")
        shot("projects-with-chat")
        print("THREAD", thread[len(base):].split("#")[0])
    except Exception as e:
        print("FAIL thread", str(e).split("\n")[0][:200])
        shot("thread-failed")

    print("SHOTS", count)
    print("ERRORS", [f"{k} x{v['times']}" for k, v in errors.items()][:10])
    # the minified code around each frame, so an error names its component
    for e in errors.values():
        e["code"] = []
        for url, line, col in re.findall(r"(http\S+?\.js):(\d+):(\d+)", e["stack"])[:14]:
            at = int(col)
            try:
                e["code"].append(page.request.get(url).text().split("\n")[int(line) - 1][max(0, at - 160):at + 160])
            except Exception:
                pass
    browser.close()

with open(f"{out}/audit.json", "w", encoding="utf-8") as f:
    json.dump({"pages": audit, "errors": errors}, f, ensure_ascii=False, indent=1)
