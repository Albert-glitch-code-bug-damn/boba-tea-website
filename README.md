# Pearlie · Boba Tea Ordering Website

*Hand-shaken boba, made your way.*

A boba tea ordering website for a fictional shop, made for a university project. It is a plain static website:
HTML, CSS and JavaScript, with no build step and no Python. English and Vietnamese. Only the AI chat uses a small server.

![Home](docs/screenshots/1-home-desktop.png)

| Menu on a phone | Chat assistant | Sales dashboard |
|---|---|---|
| ![Menu](docs/screenshots/2-menu-phone.png) | ![Chat](docs/screenshots/7-chat-phone.png) | ![Dashboard](docs/screenshots/6-admin-dashboard-desktop.png) |

## What it does

**Customers:** 47 drinks in 7 categories plus 10 toppings, each with a photo (two toppings have an AI-generated one, see [Images](#images)). Menu with search (with or without Vietnamese accents), filters
(caffeine-free, can be hot, no milk, under 50,000 ₫), sorting and a "+" button for quick adding. Drink page with size M/L,
sugar, ice or hot, toppings, quantity, note, caffeine and milk information and similar drinks. Cart with promo codes
**BOBA10** (10 % off) and **WELCOME20** (20,000 ₫ off from 100,000 ₫), checkout with checked fields, order code, and order
tracking that updates by itself when staff change the status. EN/VI switch, remembered between visits.

**Chat assistant** on every page (green button): a real AI model, **Claude**, answers in English and Vietnamese. It recommends
drinks, adds them to the cart, applies promo codes and looks up an order code. **AI answers can be wrong**, and the chat window
says so and asks visitors not to type personal or payment details. When the AI cannot be reached or is over its limits, a simple
rule-based assistant answers instead and says so. See [The AI chat](#the-ai-chat).

**Admin** (`admin.html`): order list with status filter and status buttons, sales dashboard (net sales per day, best sellers,
cups by category, orders by hour, each also as a table), menu editor (search, price, hide/show, change a photo, add a drink
with a photo), promo code manager, CSV export, and a button to reset the demo data. 687 made-up orders fill the dashboard;
their dates move forward by themselves so it always shows the last 30 days.

## Open it

Double-click `index.html`. That is all. (Opened this way the chat uses the rule-based assistant; the AI only answers on the
published website.) It also works from any web host (see GitHub Pages below).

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

## The AI chat

**How it works.** The browser sends the message to a small server at Cloudflare, a "Worker" (folder `worker/`, address
`https://pearlie-chat.pearlie-chat.workers.dev`). The Worker checks the limits, adds the menu and the rules, asks Claude, checks
the answer and sends it back. The Claude API key is stored only at Cloudflare as a secret. It is not in this folder, and the
browser never sees it.

**What the AI can do** is a fixed list in box 1 of `js/chatbot.js`: show drinks, add drinks to the cart, look up an order code,
apply an active promo code, show a link to one of four pages. It only suggests these; the site checks each one against the menu and
does it itself. Orders stay in the visitor's browser: the site looks the code up and shows what it found, never what the AI says
about an order.

**What is sent:** the message, the last 8 messages, the cart, active promo codes, and prices changed on the admin page. Phone
numbers, card numbers and e-mail addresses are removed first. Names, addresses and orders are not sent. Fixed buttons such as
"Delivery" or "Undo" are answered by the rules, without the AI. Drinks added on the admin page are unknown to the AI, because they exist
only in that browser.

### Limits (change them in `worker/wrangler.jsonc`, then deploy)

| Setting | Now | Meaning |
|---|---|---|
| `DAILY_BUDGET_USD` | 0.20 | The most all visitors together can spend per day, in US dollars (about $6 a month at worst) |
| `PER_MINUTE` / `PER_DAY` | 6 / 40 | Messages per visitor (per internet connection, so a whole classroom on one Wi-Fi counts as one) |
| `ALLOWED_ORIGINS` | your GitHub Pages address | Websites that may use it |
| `MODEL` | `claude-haiku-5-5` | The cheapest and fastest current Claude model |
| `AI_ON` | yes | `no` switches the AI off |

Message length (300 characters), conversation memory (8 messages) and request size are in `LIMITS` in `worker/src/prompt.js`.
Measured cost: about $0.0012 for the first message after a quiet time and $0.0002 for the next ones, so $0.20 is roughly 170 to
1,000 messages. The day starts at midnight in Vietnam.

A program outside a browser can pretend to be your website, so the address rule alone does not stop a determined person. The limits
per visitor and the daily budget do: whatever happens, the Worker stops at the budget. Keep the spending limit in the Claude Console as a second lock.

### Commands

Open a terminal in the folder `worker` (File Explorer: click the address bar, type `cmd`, Enter). On a new computer first install
[Node.js](https://nodejs.org), then run `npm install` and `npm run login`.

| To do this | Run |
|---|---|
| Publish a change to the Worker. **Also needed after changing `data/menu.js`**, so the AI learns the new menu | `npm run deploy` |
| Save a new key (paste it when asked; it shows as stars) | `npm run key` |
| Check the live chat with 3 real messages | `npm run check` |

- **Replace the key:** create a new key in the [Claude Console](https://platform.claude.com), run `npm run key`, paste it, run
  `npm run check`, then delete the old key in the Console. If a key ever leaks, delete it in the Console first.
- **Turn the AI off:** set `"AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. Without a terminal: disable the key in
  the Claude Console. Either way the rule-based assistant takes over by itself. To remove the AI from the site completely, set
  `on: false` in box 1 of `js/chatbot.js` and publish the site.
- **See what it costs:** the Claude Console, under Usage. The Worker writes only the cost of a call to its log, never the messages.

## Put it on GitHub Pages (free), step by step

1. Create a free account at [github.com](https://github.com) and sign in.
2. Click **+** (top right) → **New repository**. Name it `boba-tea-website`, choose **Public**, click **Create repository**.
3. On the new page click **uploading an existing file**. GitHub takes at most 100 files per upload and this folder has about
   150, so upload in batches:
   - **Batch 1:** open this folder in File Explorer, press Ctrl+A, then Ctrl+click `assets`, `legacy-streamlit` and the
     `BUILD_PROMPT` files to unselect them. If `worker` contains a `node_modules` or `.wrangler` folder, delete those two first
     (they are only tools; `npm install` brings them back). Drag the rest into the browser, wait until all files are listed, click **Commit changes**.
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
- **After any change to `data/menu.js`:** run `npm run deploy` in `worker/`, or the AI still knows the old menu.
- **A new drink for everyone:** add it in `data/menu.js` (copy a similar one), add its photo, then run
  `node tools/make-demo-orders-v2.cjs` and raise `DEMO_VERSION` in `js/store.js` so the dashboard includes it.

## Checks

```
node tests/check.cjs        # photos, credits, prices, promo maths, both languages, chat conversations, file count
node tests/e2e.cjs          # Playwright: every page at phone + desktop width, EN + VI, the full order flow, the rule-based chat
node tests/ai.cjs           # Playwright: the AI chat and the Worker, with a stand-in for Claude (free)
node tests/live.cjs         # the live AI chat, with 3 real messages (well under 1 cent)
```

`e2e.cjs`, `ai.cjs` and `live.cjs` need [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH`
at its `node_modules`). It uses your installed Chrome or Edge if Playwright has no browser of its own. Add a URL to test a hosted copy: `node tests/e2e.cjs http://localhost:8000/`.

## Folder map

```
index.html menu.html drink.html cart.html checkout.html track.html admin.html credits.html
css/style.css          the whole design
js/i18n.js             English + Vietnamese text
js/core.js             prices, promo codes, totals, checks, pickup times, filters (no page access)
js/store.js            ALL saved data and the admin login: the one file to change for a real database
js/ui.js               header, footer, language switch, small helpers
js/chatbot.js          the chat window: the AI connection and the rule-based assistant
worker/                the chat server at Cloudflare (settings: wrangler.jsonc, instructions for the AI: src/prompt.js)
js/pages/*.js          one script per page
js/vendor/             Chart.js 4.6.3, used when the CDN cannot be reached
data/menu.js           the menu (loaded as a script, so double-click works: browsers block reading .json files from disk)
data/demo-orders.js    687 demo orders for the dashboard (+ demo-orders.json, the same data as plain JSON)
assets/                photos and icon
docs/                  screenshots, photo credits, photos that could be replaced
tools/                 rebuilds the demo orders after a menu change
tests/                 the checks above
legacy-streamlit/      the first version (Python + Streamlit), kept unchanged
```

## Images

55 real photos from Wikimedia Commons and Flickr under open licences; authors and licences are on the site's
**Photo credits** page and in [docs/image-credits-v2.md](docs/image-credits-v2.md). Some cups show another shop's brand; they
belong to their owners. Two toppings (white pearls, aloe vera) show pictures made with
AI (ChatGPT), labelled as such. Photos that could be a closer match: [docs/image-requests-v1.md](docs/image-requests-v1.md) wait for a photo: [docs/image-requests-v1.md](docs/image-requests-v1.md).
