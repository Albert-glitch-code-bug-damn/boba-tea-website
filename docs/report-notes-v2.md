# Pearlie: report notes (v2, static website)

**What it is.** An ordering website for a fictional boba tea shop: customers browse, customise drinks, pay with a
promo code and track their order; staff manage orders, the menu and promo codes and see sales. English and Vietnamese.

**Why it moved from Streamlit to a static site.** Streamlit needs a Python server that sleeps and wipes its disk;
every click reloads the page from the server. A static site opens by double-click, loads instantly, is hosted free on
GitHub Pages, and gives full control over the design. The first version was a Streamlit app and has been retired.

**Technology.** HTML, CSS and plain JavaScript (no framework, no build step), Chart.js for the dashboard, Google Fonts
(Fraunces + Be Vietnam Pro, which has full Vietnamese accents), Playwright for automated browser tests.

**Design decisions.**
- One storage module (`js/store.js`) behind an async interface, so moving to a real database (Supabase) touches one file.
- Pure logic (`js/core.js`) is separate from pages, so prices, promo codes and checks are tested without a browser.
- Money is whole numbers of dong; percent discounts round down, fixed discounts never exceed the subtotal.
- Net sales = subtotal − discount; delivery fees (pass-through cost) and cancelled orders are excluded, and the page says so.
- "Orders by hour" is an average per day, so 7-day and 30-day views compare fairly; every chart also has a table view.
- All times use Vietnam time (UTC+7) whatever the visitor's time zone.
- Mobile first; real form labels, keyboard focus, status shown as text and colour (never colour alone), reduced-motion support.
- The admin login is honest: it hides the page but is not security, because there is no server.

**Quality checks.** `tests/check.cjs` (data, prices, promo maths, both languages, links, storage rule) and
`tests/e2e.cjs` (over 600 browser checks: every page at phone and desktop width in both languages, the full order flow,
totals compared with figures computed independently, offline chart fallback).
