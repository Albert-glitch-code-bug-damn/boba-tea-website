# Pearlie · Boba Tea Ordering Website

*Hand-shaken boba, made your way.*

A boba tea ordering website for a fictional shop, made for a university project. It is a plain static website:
HTML, CSS and JavaScript, with no server, no build step and no Python. English and Vietnamese.

![Home](docs/screenshots/1-home-desktop.png)

| Menu on a phone | Chat assistant | Sales dashboard |
|---|---|---|
| ![Menu](docs/screenshots/2-menu-phone.png) | ![Chat](docs/screenshots/7-chat-phone.png) | ![Dashboard](docs/screenshots/6-admin-dashboard-desktop.png) |

## What it does

**Customers:** 47 drinks in 7 categories plus 10 toppings, each with a real photo (two toppings still wait for one, see
[docs/image-requests-v1.md](docs/image-requests-v1.md)). Menu with search (with or without Vietnamese accents), filters
(caffeine-free, can be hot, no milk, under 50,000 ₫), sorting and a "+" button for quick adding. Drink page with size M/L,
sugar, ice or hot, toppings, quantity, note, caffeine and milk information and similar drinks. Cart with promo codes
**BOBA10** (10 % off) and **WELCOME20** (20,000 ₫ off from 100,000 ₫), checkout with checked fields, order code, and order
tracking that updates by itself when staff change the status. EN/VI switch, remembered between visits.

**Chat assistant** on every page (green button): recommends drinks by taste, budget, hot or cold and caffeine; adds drinks to
the cart; looks up an order code; answers questions on prices, toppings, sugar, ice, promo codes, delivery and opening hours,
in English and Vietnamese. **It is a rule-based program, not an AI model**, and the chat window says so. When it does not
understand, it says so and offers buttons.

**Admin** (`admin.html`): order list with status filter and status buttons, sales dashboard (net sales per day, best sellers,
cups by category, orders by hour, each also as a table), menu editor (search, price, hide/show, change a photo, add a drink
with a photo), promo code manager, CSV export, and a button to reset the demo data. 687 made-up orders fill the dashboard;
their dates move forward by themselves so it always shows the last 30 days.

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

## Connect your real chatbot later

Open `js/chatbot.js`. Box 1 at the top, **"CONNECT A REAL AI SERVICE HERE"**, is the only place to change:

1. Put your function in `askAI`. It receives the message and the facts (language, menu, promo codes, cart, chat history) and
   returns text, or `{ text, cards: ["drink-id"] }` to show drinks with an "Add" button.
2. Set `AI_FIRST = true` if the AI should answer everything. With `false` it only answers what the rules do not understand.
   Adding to the cart, order codes and promo codes always stay with the rules. If your service is down, the rules answer.
3. Change the two texts `sub` and `bot` in the same file, which tell customers that this is not an AI.

**Never put an API key in this site:** every visitor can read it. Keep the key on a small server of your own (for example a
free Supabase Edge Function) and let the site call that server.

## Put it on GitHub Pages (free), step by step

1. Create a free account at [github.com](https://github.com) and sign in.
2. Click **+** (top right) → **New repository**. Name it `boba-tea-website`, choose **Public**, click **Create repository**.
3. On the new page click **uploading an existing file**. GitHub takes at most 100 files per upload and this folder has about
   150, so upload in batches:
   - **Batch 1:** open this folder in File Explorer, press Ctrl+A, then Ctrl+click `assets`, `legacy-streamlit` and the
     `BUILD_PROMPT` files to unselect them. Drag the rest into the browser, wait until all files are listed, click **Commit changes**.
   - **Batch 2:** **Add file → Upload files**, drag in the `assets` folder (all photos), click **Commit changes**.
   - **Batch 3 (optional):** the same with `legacy-streamlit`, the old version. The website does not need it.
4. In the repository click **Settings → Pages** (left menu). Under **Build and deployment**, Source: **Deploy from a
   branch**; Branch: **main**, folder **/ (root)**. Click **Save**.
5. Wait 1–2 minutes and refresh. The link appears at the top: `https://YOUR-NAME.github.io/boba-tea-website/`.
6. To update later: in GitHub Desktop click **Commit to main**, then **Push origin**. Or on the website: **Add file → Upload
   files**, drop in the changed files (same names replace the old ones), commit.
   The site updates in about a minute.

No-batches alternative: install [GitHub Desktop](https://desktop.github.com), choose **File → Add local repository**
on this folder, then **Publish repository**. It uploads everything at once.

## Change things

- **Menu, prices, promo codes, opening hours:** `data/menu.js` (the admin page can also change prices and promo codes,
  but only in that browser).
- **Text in both languages:** `js/i18n.js`.
- **Look:** `css/style.css`.
- **A photo:** replace `assets/photos/<item id>.jpg` with a square JPG of the same name, and update `"credit"` for that item
  in `data/menu.js`.
- **A new drink for everyone:** add it in `data/menu.js` (copy a similar one), add its photo, then run
  `node tools/make-demo-orders-v2.cjs` and raise `DEMO_VERSION` in `js/store.js` so the dashboard includes it.

## Checks

```
node tests/check.cjs        # photos, credits, prices, promo maths, both languages, chat conversations, file count
node tests/e2e.cjs          # Playwright: every page at phone + desktop width, EN + VI, the full order flow
```

`e2e.cjs` needs [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH`
at its `node_modules`). It uses your installed Chrome or Edge if Playwright has no browser of its own. Add a URL to test a hosted copy: `node tests/e2e.cjs http://localhost:8000/`.

## Folder map

```
index.html menu.html drink.html cart.html checkout.html track.html admin.html credits.html
css/style.css          the whole design
js/i18n.js             English + Vietnamese text
js/core.js             prices, promo codes, totals, checks, pickup times, filters (no page access)
js/store.js            ALL saved data and the admin login: the one file to change for a real database
js/ui.js               header, footer, language switch, small helpers
js/chatbot.js          the chat assistant, with the marked place for a real AI
js/pages/*.js          one script per page
js/vendor/             Chart.js 4.6.3, used when the CDN cannot be reached
data/menu.js           the menu (loaded as a script, so double-click works: browsers block reading .json files from disk)
data/demo-orders.js    687 demo orders for the dashboard (+ demo-orders.json, the same data as plain JSON)
assets/                photos and icon
docs/                  screenshots, photo credits, photos still needed
tools/                 rebuilds the demo orders after a menu change
tests/                 the checks above
legacy-streamlit/      the first version (Python + Streamlit), kept unchanged
```

## Images

55 real photos from Wikimedia Commons and Flickr under open licences; authors and licences are on the site's
**Photo credits** page and in [docs/image-credits-v2.md](docs/image-credits-v2.md). Some cups show another shop's brand; they
belong to their owners. Two toppings (white pearls, aloe vera) wait for a photo: [docs/image-requests-v1.md](docs/image-requests-v1.md).
