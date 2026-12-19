# Maintenance guide

For whoever runs the site. Visitors do not need this.

## Publishing a change

In GitHub Desktop, commit the changed files and click Push origin. GitHub Actions rebuilds the site, and the change is live after about two minutes. The Actions tab of the repository shows progress.

## Changing the content

- Menu, prices, promo codes and opening hours: `data/menu.js`. The admin page can also change prices and promo codes, but only in that browser.
- Text in both languages: `js/i18n.js`.
- Look: `css/style.css`.
- A photo: replace `assets/photos/<item id>.jpg` with a square JPG of the same name and update `"credit"` for that item in `data/menu.js`.
- A new drink for everyone: add it in `data/menu.js` (copy a similar one), add its photo, run `node tools/make-demo-orders-v2.cjs`, and raise `DEMO_VERSION` in `js/store.js` so the dashboard includes it.
- After any change to `data/menu.js`, run `npm run deploy` in `worker/`. Otherwise the AI still knows the old menu.

## The AI chat server

The browser sends each message to a Cloudflare Worker (folder `worker/`, address `https://pearlie-chat.pearlie-chat.workers.dev`). The Worker checks the limits, adds the menu and the rules, asks the Claude API, checks the answer and sends it back. The API key is stored only at Cloudflare as a secret.

The AI can show drinks, add drinks to the cart, look up an order code, apply an active promo code and link to one of four pages. This fixed list is in box 1 of `js/chatbot.js`. The AI only suggests an action. The site checks it against the menu and does it itself. Orders stay in the visitor's browser, and the site shows what it finds for an order code, never what the AI says about an order.

Sent with each message: the message, the last 8 messages, the cart, active promo codes and prices changed on the admin page. Fixed buttons such as "Delivery" or "Undo" are answered by the rules, without the AI. Drinks added on the admin page are unknown to the AI because they exist only in that browser.

### Limits

Change them in `worker/wrangler.jsonc`, then run `npm run deploy`.

| Setting | Now | Meaning |
|---|---|---|
| `DAILY_BUDGET_USD` | 0.20 | The most all visitors together can spend per day, in US dollars (about $6 a month at worst) |
| `PER_MINUTE` / `PER_DAY` | 6 / 40 | Messages per visitor. A visitor is an internet connection, so a whole classroom on one Wi-Fi counts as one |
| `ALLOWED_ORIGINS` | the GitHub Pages address | Websites that may use the Worker |
| `MODEL` | `claude-haiku-5-5` | The cheapest and fastest current Claude model. If you change it, change the prices below it too |
| `AI_ON` | yes | `no` switches the AI off |

Message length (300 characters), conversation memory (8 messages) and request size are in `LIMITS` in `worker/src/prompt.js`. A message costs about $0.0012 after a quiet time and $0.0002 for the next ones, so $0.20 covers roughly 170 to 1,000 messages. The day starts at midnight in Vietnam.

A program outside a browser can pretend to be the website, so the address rule alone does not stop a determined person. The per-visitor limits and the daily budget do, so the Worker stops at the budget whatever happens. Keep a spending limit in the Claude Console as a second lock.

### Commands

Open a terminal in the folder `worker` (File Explorer: click the address bar, type `cmd`, press Enter). On a new computer, install [Node.js](https://nodejs.org) first, then run `npm install` and `npm run login`.

| To do this | Run |
|---|---|
| Publish a change to the Worker (also needed after changing `data/menu.js`) | `npm run deploy` |
| Save a new key (paste it when asked; it shows as stars) | `npm run key` |
| Check the live chat with 3 real messages | `npm run check` |

- Replace the key: create a new key in the [Claude Console](https://platform.claude.com), run `npm run key`, paste it, run `npm run check`, then delete the old key in the Console. If a key ever leaks, delete it in the Console first.
- Turn the AI off: set `"AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. Without a terminal, disable the key in the Claude Console. Either way the rule-based assistant takes over by itself. To remove the AI from the site completely, set `on: false` in box 1 of `js/chatbot.js` and publish the site.
- See what it costs: the Claude Console, under Usage. The Worker writes only the cost of a call to its log, never the messages.

## Checks

```
node tests/check.cjs        # photos, credits, prices, promo maths, both languages, chat conversations, and what may go public
node tests/e2e.cjs          # Playwright: every page at phone and desktop width, EN and VI, the full order flow, the rule-based chat
node tests/ai.cjs           # Playwright: the AI chat and the Worker, with a stand-in for the AI (free)
node tests/live.cjs         # the live AI chat, with 3 real messages (well under 1 cent)
```

`e2e.cjs`, `ai.cjs` and `live.cjs` need [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH` at its `node_modules`). Playwright uses your installed Chrome or Edge if it has no browser of its own. Add a URL to test a hosted copy: `node tests/e2e.cjs http://localhost:8000/`.

## File notes

- `js/core.js`: prices, promo codes, totals, checks, pickup times and filters, with no page access.
- `js/store.js`: all saved data and the admin login. It is the one file to change for a real database.
- `js/chatbot.js`: the chat window, the AI connection and the rule-based assistant.
- `worker/`: settings in `wrangler.jsonc`, instructions for the AI in `src/prompt.js`.
- `data/menu.js`: the menu, loaded as a script so that double-clicking `index.html` works (browsers block reading `.json` files from disk).
- `data/demo-orders.js`: 687 demo orders for the dashboard. `demo-orders.json` holds the same data as plain JSON.
- `docs/image-requests-v1.md`: photos that could be replaced by a closer match. `tests/check.cjs` reads it.
