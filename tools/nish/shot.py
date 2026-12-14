"""Opens the engine's screen at phone size through its pairing link, and takes its picture."""
import sys
from playwright.sync_api import sync_playwright

link, out = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True,
                            has_touch=True, color_scheme="dark", locale="ar-SA")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(link)
    page.wait_for_timeout(12000)
    page.screenshot(path=f"{out}/engine-phone.png")
    text = page.inner_text("body")
    print("URL", page.url.split("#")[0])
    print("TEXT", " | ".join(text.split("\n")[:20]))
    print("ERRORS", errors[:5])
    assert "/pair" not in page.url, "pairing did not finish"
    assert len(text.strip()) > 20, "empty screen"
    base = page.url.split("#")[0].split("?")[0]
    base = "/".join(base.split("/")[:3])
    for name, path in [("home", "/"), ("projects", "/nish/projects"), ("vault", "/nish/vault"),
                       ("account", "/nish/account"), ("settings", "/settings"),
                       ("general", "/settings/general"), ("tools", "/settings/tools")]:
        page.goto(base + path)
        page.wait_for_timeout(3000)
        page.screenshot(path=f"{out}/{name}.png")
        print("SHOT", name, page.url[len(base):].split("#")[0])
    print("ERRORS", errors[:10])
    browser.close()
