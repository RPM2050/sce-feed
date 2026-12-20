"""My Garage page (sandbox) against the real garage.js logic. Run: python3 tests/test_garage_ui.py (site on :8773)"""
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen(["node", os.path.join(ROOT, "cloudflare/dev-garage-server.mjs"), "8799"]); time.sleep(1.2)
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for W in (390, 1440):
            pg = b.new_page(viewport={"width": W, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto("http://localhost:8773/garage/?api=http://localhost:8799&code=GC42S-TEST01")
            t(f"[{W}] sandbox banner + master logo", "SANDBOX TEST" in pg.inner_text("body") and pg.locator("header svg").count() == 1)
            t(f"[{W}] prompt mentions the scanned passport", "GC42S-TEST01" in pg.inner_text("#s1"))
            pg.fill("#f1 [name=email]", "nope"); pg.click("#f1 button"); t(f"[{W}] bad email explained", "check the email" in pg.inner_text("#f1 .err"))
            pg.fill("#f1 [name=email]", "owner@example.com"); pg.click("#f1 button"); pg.wait_for_selector("#s2:not([hidden])")
            code = pg.inner_text("#tcode .code"); t(f"[{W}] sandbox code shown", len(code) == 6)
            pg.fill("#f2 [name=code]", "000000" if code != "000000" else "111111"); pg.click("#f2 button"); pg.wait_for_timeout(300)
            t(f"[{W}] wrong code refused", "isn't right" in pg.inner_text("#f2 .err"))
            pg.fill("#f2 [name=code]", code); pg.click("#f2 button"); pg.wait_for_selector("#s3:not([hidden])")
            t(f"[{W}] signed in; passport prefilled", pg.input_value("#f3 [name=passport]") == "GC42S-TEST01" or "GC42S-TEST01" in pg.inner_text("#list"))
            t(f"[{W}] only one news/offers choice on the page (My account)", pg.locator("input[name=marketing]").count() == 0 and pg.locator("#mkt").count() == 1)
            if pg.input_value("#f3 [name=passport]"):
                pre_code = pg.input_value("#f3 [name=passport]")
                pg.fill("#f3 [name=passport]", ""); pg.click("#f3 button"); pg.wait_for_timeout(200)
                t(f"[{W}] empty code: says exactly what's missing", "Enter the passport code" in pg.inner_text("#f3 .err"))
                pg.fill("#f3 [name=passport]", "abc"); pg.click("#f3 button"); pg.wait_for_timeout(200)
                t(f"[{W}] bad code format explained", "doesn't look like a passport code" in pg.inner_text("#f3 .err"))
                pg.fill("#f3 [name=passport]", pre_code)
                pg.click("#f3 button"); pg.wait_for_timeout(400); t(f"[{W}] unticked box: precise reason (no generic 'every field')", "Tick the box to register" in pg.inner_text("#f3 .err") and "every field" not in pg.inner_text("#f3 .err"))
                pg.check("#f3 [name=consent]"); pg.click("#f3 button")
            pg.wait_for_timeout(600)
            if not pg.locator("#f4").count(): pg.click("[data-open='GC42S-TEST01']")
            pg.wait_for_selector("#f4", timeout=5000)
            t(f"[{W}] owner confirmed (buyer email matches)", "Owner confirmed" in pg.inner_text("#list"))
            t(f"[{W}] reminders shown with status", pg.locator("#mach .pill").count() >= 2)
            pg.fill("#f4 [name=hours]", "12" if W == 390 else "15"); pg.check("#f4 [value=tires]"); pg.click("#f4 button"); pg.wait_for_timeout(500)
            t(f"[{W}] history logged", ("12 h" if W == 390 else "15 h") in pg.inner_text("#mach") and "tires" in pg.inner_text("#mach"))
            t(f"[{W}] fits screen", pg.evaluate("document.documentElement.scrollWidth") <= W)
            pg.wait_for_timeout(300); t(f"[{W}] account card: marketing off by default, sign-out-all button", pg.locator("#acct").is_visible() and not pg.is_checked("#mkt") and pg.locator("#outall").is_visible())
            pg.check("#mkt"); pg.wait_for_timeout(500); t(f"[{W}] marketing opt-in saved", "Saved" in pg.inner_text("#mktsaved"))
            pg.uncheck("#mkt"); pg.wait_for_timeout(500); t(f"[{W}] marketing opt-out saved", "no news" in pg.inner_text("#mktsaved"))
            t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth") <= W)
            t(f"[{W}] no JS errors", not errs)
            pg.click("#out"); pg.wait_for_selector("#s1:not([hidden])"); t(f"[{W}] sign out", pg.evaluate("sessionStorage.getItem('gtok')") is None)
            pg.close()
        b.close()
finally:
    srv.terminate()
print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
