# Task: turn the Pearlie boba tea website from Streamlit into a normal static website, with an admin account

Work in this folder: C:\Users\LENOVO\Downloads\Fintech Principles\boba-tea-website
Read BUILD_PROMPT-v1.md, README.md, app.py, core/, pages/, data/menu.json and docs/ first, so the new site keeps everything the Streamlit version had.

## Rules for how you work
- Use high effort. Before starting, give a time estimate. When finished, report the time it took, and any extra time with its cause.
- Use at most 2 parallel workers or jobs at once. If a job dies or is killed, restart it yourself and carry on without asking. I may be asleep.
- If something I wrote is wrong or a better way exists, say so in one line and do the better thing. Fix every flaw you find, and add a check or rule so the same flaw cannot return.
- Be efficient with tokens: do not spend them on unimportant work.
- Name any new document or export with a version number (for example report-v1.md).

## Goal
A website that opens by double-clicking index.html and deploys to GitHub Pages with no build step and no server. No Python, no Streamlit.

## What to do with the old files
- Move the Streamlit app (app.py, core/, pages/, .streamlit/, requirements.txt, tools/, tests/, data/orders.db) into a folder named legacy-streamlit\ so nothing is lost.
- Build the new site at the root of this folder: index.html at the root, plus css/, js/, data/, assets/. Reuse the existing photos, data/menu.json, prices, promo codes (BOBA10, WELCOME20) and the English/Vietnamese switch.
- Convert the 687 demo orders in orders.db into data/demo-orders.json for the admin dashboard.

## Customer side (keep the same features as before, improve the design)
- Home, menu with category filter and search, drink detail with size, sugar, ice and toppings, cart, promo code, checkout form, order confirmation with an order code, and a page to track an order by code.
- Mobile first, fast, accessible, EN/VI switch remembered between visits.
- Orders are saved in the browser (localStorage) through ONE storage module (js/store.js) so the storage can later be swapped for a real database such as Supabase by changing that one file only. Say this in the README.

## Admin account
- Page admin.html with a login form.
- Username: admin   Password: Pearlie-Admin-2026
- Do not store the password in plain text. Compare a SHA-256 hash in the browser. Keep the session in sessionStorage with a logout button.
- Admin features:
  1. Order list with filter by status (new, preparing, ready, done, cancelled) and a button to change status.
  2. Sales dashboard from demo orders plus real orders: revenue per day, best sellers, orders by hour, average order value (Chart.js loaded from a CDN with a local fallback if easy).
  3. Menu editor: change price, hide or show a drink, add a drink.
  4. Promo code manager: add, edit, switch off.
  5. Export orders to CSV.
  6. A button to reset the demo data.
- Be honest on the page and in the README: this login only hides the page and is not real security, because everything runs in the browser. It is fine for a class demo. Describe the one change needed for real security (move storage and login to Supabase).

## Quality checks (do them, fix what fails, and report in one short list)
- Open every page in a headless browser (Playwright), at phone and desktop width, with no console errors and no broken images or links.
- Test the full flow: add a drink, apply a promo code, check out, see the order in admin, change its status, track it by code.
- Test EN and VI on every page, and the admin login with a wrong and a right password.
- Check the totals: the cart total, promo discount and the dashboard revenue must agree with the same numbers computed separately.
- Save 6 screenshots in docs\screenshots\.

## Deliverables
- Updated README.md: what it is, how to open it, how to put it on GitHub Pages step by step (I have never used GitHub Pages), admin login, the limits above, folder map. Keep it short.
- .gitignore updated. Total size under GitHub's limits for drag-and-drop upload (fewer than 100 files per upload: tell me how to upload in batches if the repo has more, or give me a single ZIP-free way that works).
- Final reply: short. What changed, how to open it, the admin login, and anything that still needs my decision.
