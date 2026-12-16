# Pearlie · Boba Tea Ordering Website

*Hand-shaken boba, made your way.*

A boba tea ordering website for a fictional shop, made for a university project. It is a plain static website:
HTML, CSS and JavaScript, with no server, no build step and no Python. English and Vietnamese.

![Home](docs/screenshots/1-home-desktop.png)

| Menu on a phone | Cart with a promo code | Sales dashboard |
|---|---|---|
| ![Menu](docs/screenshots/2-menu-phone.png) | ![Cart](docs/screenshots/4-cart-phone.png) | ![Dashboard](docs/screenshots/6-admin-dashboard-desktop.png) |

## What it does

**Customers:** home page, menu with category filter and search (works with or without Vietnamese accents), drink page
with size M/L, sugar, ice or hot (not for smoothies), toppings, quantity and note, cart, promo codes **BOBA10** (10 % off)
and **WELCOME20** (20,000 ₫ off from 100,000 ₫), checkout with checked fields (Vietnamese mobile number, pickup time or
delivery address, cash or bank-transfer QR placeholder), confirmation with an order code, and order tracking by code
that updates by itself when staff change the status. EN/VI switch in the header, remembered between visits.

**Admin** (`admin.html`): order list with status filter (Received, Preparing, Ready, Completed, Cancelled) and status
buttons, sales dashboard (net sales per day, best sellers, orders by hour, average order value, each chart also as a
table), menu editor (price, hide/show, add a drink), promo code manager (add, edit, switch off), CSV export, and a
button to reset the demo data. 687 demo orders from the old version fill the dashboard; their dates move forward
automatically so the dashboard always shows the last 30 days.

## Open it

Double-click `index.html`. That is all. It also works from any web host (see GitHub Pages below).

## Admin login

```
Username: admin
Password: Pearlie-Admin-2026
```

**This login is not real security, and the page says so.** Everything runs in the visitor's browser: the site only
compares a SHA-256 hash of what you type with a stored hash and then shows the page. Anyone who knows a little
JavaScript can get past it, and each browser keeps its own orders. That is fine for a class demo.
**For real security, one change:** move storage and login to a real backend such as [Supabase](https://supabase.com)
(a free hosted database with user accounts) by rewriting `js/store.js` (see below).

## Where the data lives

All saved data (orders, menu edits, promo codes, cart) goes through **one file, `js/store.js`**, which today uses the
browser's localStorage. To switch to a real database such as Supabase, rewrite the functions in that one file with the
same names; no page needs to change. The shared-data functions already return Promises, as a database call would.
`tests/check.cjs` fails if any other file touches browser storage, so this stays true.

Limits that follow from this: orders placed on one phone are not seen on another device; clearing the browser's data
clears them; the QR code is a placeholder, not a real payment.

## Put it on GitHub Pages (free), step by step

1. Create a free account at [github.com](https://github.com) and sign in.
2. Click **+** (top right) → **New repository**. Name it `boba-tea-website`, choose **Public**, click **Create repository**.
3. On the new page click **uploading an existing file**. GitHub takes at most 100 files per upload, and this folder
   has about 110, so upload in two batches:
   - **Batch 1:** open this folder in File Explorer, select **everything except** the `legacy-streamlit` folder
     (press Ctrl+A, then Ctrl+click `legacy-streamlit` to unselect it) and drag it into the browser. Wait until all files are
     listed, then click **Commit changes**.
   - **Batch 2:** click **Add file → Upload files**, drag in the `legacy-streamlit` folder, click **Commit changes**.
     (Optional: it is the old Streamlit version, kept for the record. The website does not need it.)
4. In the repository click **Settings → Pages** (left menu). Under **Build and deployment**, Source: **Deploy from a
   branch**; Branch: **main**, folder **/ (root)**. Click **Save**.
5. Wait 1–2 minutes and refresh. The link appears at the top: `https://YOUR-NAME.github.io/boba-tea-website/`.
6. To update later: **Add file → Upload files**, drop in the changed files (same names replace the old ones), commit.
   The site updates in about a minute.

No-batches alternative: install [GitHub Desktop](https://desktop.github.com), choose **File → Add local repository**
on this folder, then **Publish repository**. It uploads everything at once.

## Change things

- **Menu, prices, promo codes, opening hours:** `data/menu.js` (the admin page can also change prices and promo codes,
  but only in that browser).
- **Text in both languages:** `js/i18n.js`.
- **Look:** `css/style.css`.
- **A photo:** save a square JPG in `assets/photos/` and set `"photo"` and `"credit"` for that item in `data/menu.js`.

## Checks

```
node tests/check.cjs        # data, prices, promo maths, both languages, links, storage rule, file count
node tests/e2e.cjs          # Playwright: every page at phone + desktop width, EN + VI, the full order flow
```

`e2e.cjs` needs [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH`
at its `node_modules`). Add a URL to test a hosted copy: `node tests/e2e.cjs http://localhost:8000/`.

## Folder map

```
index.html menu.html drink.html cart.html checkout.html track.html admin.html credits.html
css/style.css          the whole design
js/i18n.js             English + Vietnamese text
js/core.js             prices, promo codes, totals, checks, pickup times, drink drawings (no page access)
js/store.js            ALL saved data and the admin login: the one file to change for a real database
js/ui.js               header, footer, language switch, small helpers
js/pages/*.js          one script per page
js/vendor/             Chart.js 4.6.3, used when the CDN cannot be reached
data/menu.js           the menu (loaded as a script, so double-click works: browsers block reading .json files from disk)
data/demo-orders.js    687 demo orders for the dashboard (+ demo-orders.json, the same data as plain JSON)
assets/                photos and icon
docs/                  screenshots, photo credits
tests/                 the checks above
legacy-streamlit/      the first version (Python + Streamlit), kept unchanged
```

## Images

23 items use real photos from Wikimedia Commons under open licences; authors and licences are on the site's
**Photo credits** page and in [docs/image-credits.md](docs/image-credits.md). Three items use original SVG drawings.
