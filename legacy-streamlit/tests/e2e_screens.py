"""Click through the app with Playwright and save screenshots to docs/screenshots/.

Start the app first (streamlit run app.py --server.port 8599), then:
    python tests/e2e_screens.py http://localhost:8599
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8599"
OUT = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)


def wait(page: Page) -> None:
    page.wait_for_timeout(600)
    page.wait_for_function("!document.querySelector('[data-testid=\"stStatusWidget\"]')", timeout=20000)
    page.wait_for_timeout(700)


def btn(scope, text: str):
    """Button whose visible text is exactly `text`."""
    return scope.locator("button").filter(has_text=re.compile(f"^{re.escape(text)}$")).first


def shot(page: Page, name: str, full: bool = True) -> None:
    wait(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


def run(width: int, height: int, tag: str) -> None:
    with sync_playwright() as p:
        page = p.chromium.launch().new_page(viewport={"width": width, "height": height})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        page.get_by_text("Hand-shaken boba").wait_for(timeout=30000)
        shot(page, f"{tag}-1-home")
        btn(page, "VI").click(); page.get_by_text("Trà sữa lắc tay").wait_for()
        shot(page, f"{tag}-0-home-vietnamese", full=False)
        btn(page, "EN").click(); page.get_by_text("Hand-shaken boba").wait_for()
        page.get_by_role("button", name="Order now →").click()
        page.get_by_text("Our menu").wait_for()
        shot(page, f"{tag}-2-menu")
        page.locator(".st-key-add-white-peach-oolong button").click()
        dlg = page.get_by_role("dialog")
        dlg.wait_for()
        btn(dlg, "L (+8,000 ₫)").click(); wait(page)
        btn(dlg, "50%").click(); wait(page)
        btn(dlg, "Egg Pudding +10k").click(); wait(page)
        shot(page, f"{tag}-3-customise", full=False)
        dlg.get_by_role("button", name="Add to cart").click()  # 49k + 8k + 10k = 67,000
        wait(page)
        page.locator(".st-key-add-classic-pearl-milk-tea button").click()
        page.get_by_role("dialog").get_by_role("button", name="Add to cart").click()  # 45,000
        wait(page)
        page.get_by_role("link", name="Cart (2)").click()
        page.get_by_text("Your cart").wait_for()
        page.get_by_label("Promo code").fill("BOBA10"); page.get_by_label("Promo code").press("Enter")
        wait(page)
        body = page.inner_text("body")
        assert "112,000 ₫" in body and "−11,200 ₫" in body and "100,800 ₫" in body, "cart totals wrong"
        shot(page, f"{tag}-4-cart")
        page.get_by_role("button", name="Go to checkout →").click()
        page.get_by_text("Order summary").wait_for()
        page.get_by_role("button", name="Place order").click()
        wait(page)
        assert "Please enter your name" in page.inner_text("body"), "validation not shown"
        shot(page, f"{tag}-5-checkout-errors")
        page.get_by_label("Your name").fill("Linh Tran")
        page.get_by_label("Phone number").fill("0912 345 678")
        page.get_by_text("Bank transfer", exact=True).click()
        wait(page)
        assert page.locator("img.qr").count() == 1, "QR not shown at checkout"
        page.get_by_role("button", name="Place order").click()
        page.get_by_text("Your order has been placed").wait_for(timeout=20000)
        page.wait_for_timeout(2500)
        shot(page, f"{tag}-6-confirmation")
        order_no = page.locator("#order-no").inner_text()
        # order lookup with a wrong phone, then the right one
        page.get_by_label("Phone number").fill("0999999999")
        page.get_by_role("button", name="Find order").click(); wait(page)
        assert "couldn't find" in page.inner_text("body")
        page.get_by_label("Phone number").fill("0912345678")
        page.get_by_role("button", name="Find order").click(); wait(page)
        assert order_no in page.inner_text("body")
        # staff
        page.get_by_role("link", name="Staff").click()
        page.get_by_label("Staff password").fill("wrong"); page.get_by_role("button", name="Sign in").click(); wait(page)
        assert "Wrong password" in page.inner_text("body")
        page.get_by_label("Staff password").fill("pearlie-staff"); page.get_by_role("button", name="Sign in").click()
        page.get_by_text("Orders").first.wait_for()
        page.locator(f".st-key-{order_no}-Making button").click(); wait(page)
        shot(page, f"{tag}-7-staff-orders")
        page.get_by_role("tab", name="📊 Dashboard").click()
        page.wait_for_timeout(2500)
        shot(page, f"{tag}-8-dashboard")
        # empty cart state
        page.get_by_role("link", name="Cart").click()
        page.get_by_text("Your cart is empty").wait_for()
        shot(page, f"{tag}-9-empty-cart", full=False)
        print(tag, "page errors:", errors or "none")


if __name__ == "__main__":
    run(1366, 900, "desktop")
    run(390, 844, "phone")
