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

## Messy demo data

All orders, menu edits and promo changes live in each visitor's own browser, so nothing one visitor does reaches another. If the demo data in a browser gets messy, clear the site's data in that browser: in Chrome or Edge, click the icon left of the address bar, then "Site settings", then "Delete data". The next visit starts again from the 687 demo orders and the original menu.

## The AI server

Both AI assistants use one Cloudflare Worker. They have separate addresses, instructions, limits and budgets, and the customer chat has no way to reach the admin AI.

### The customer chat

The browser sends each message to a Cloudflare Worker (folder `worker/`, address `https://pearlie-chat.pearlie-chat.workers.dev`). The Worker checks the limits, adds the menu and the rules, asks the Claude API, checks the answer and sends it back. The API key is stored only at Cloudflare as a secret.

The AI can show drinks, add drinks to the cart, look up an order code, apply an active promo code and link to one of four pages. This fixed list is in box 1 of `js/chatbot.js`. The AI only suggests an action. The site checks it against the menu and does it itself. Orders stay in the visitor's browser, and the site shows what it finds for an order code, never what the AI says about an order.

Sent with each message: the message, the last 8 messages, the cart, active promo codes and prices changed on the admin page. Fixed buttons such as "Delivery" or "Undo" are answered by the rules, without the AI. Drinks added on the admin page are unknown to the AI because they exist only in that browser.

### The admin AI

The "AI assistant" tab of the admin page (`js/pages/admin-ai.js`) sends the question to `/admin` on the Worker, together with the orders stored in that browser. Before they leave the browser, the orders lose their codes, names, phone numbers, addresses, slots and notes; what is left is dates, status, amounts, promo codes and drinks. The Worker checks every field and drops malformed orders.

The AI gets one tool, `sales_report`, which works out figures with `Core.salesReport` in `js/core.js`. The dashboard uses the same function, so the AI and the dashboard always agree: net sales are subtotal minus discount, without delivery fees and cancelled orders. The AI explains the figures and may not do sums itself. It can only answer: it has no way to change orders, the menu, prices or promo codes. Its instructions are in `worker/src/admin.js`.

The admin sign-in is a public demo, so the Worker cannot trust it and has limits of its own. Anyone on the admin page can ask 25 questions a day. A visitor is an internet connection, so a whole classroom on one Wi-Fi shares those 25.

The owner key removes the 25-question limit, for example when presenting. Open the AI assistant tab, click "Owner key", paste the key and click "Use key". It is kept only in that browser tab and is forgotten when the tab closes or on sign-out. Even with the key, the admin AI never spends more than `OWNER_BUDGET_USD` a day. A wrong key is refused, and more than 3 wrong keys a minute or 20 a day from one connection are not even checked.

The key is a 43-character random secret stored at Cloudflare as `OWNER_KEY`. The only copy is the text file `boba-private\admin-ai-owner-key.txt` in the folder that contains the project folder, outside the repository, so it can never be committed. To replace it (for example after a presentation), run `npm run owner-key` in `worker/`: it makes a new key, stores it at Cloudflare, overwrites that file and never prints the key. The old key stops working at once.

### Limits

Change them in `worker/wrangler.jsonc`, then run `npm run deploy`.

| Setting | Now | Meaning |
|---|---|---|
| `DAILY_BUDGET_USD` | 0.20 | Customer chat: the most all visitors together can spend per day, in US dollars (about $6 a month at worst) |
| `PER_MINUTE` / `PER_DAY` | 6 / 40 | Customer chat: messages per visitor. A visitor is an internet connection, so a whole classroom on one Wi-Fi counts as one |
| `MODEL` | `claude-haiku-5-5` | Customer chat: the cheapest and fastest current Claude model. If you change it, change the prices below it too |
| `AI_ON` | yes | `no` switches the customer AI off |
| `ADMIN_BUDGET_USD` | 1.00 | Admin AI without the owner key: the most all visitors together can spend per day |
| `ADMIN_PER_MINUTE` / `ADMIN_PER_DAY` | 5 / 25 | Admin AI without the owner key: questions per visitor |
| `OWNER_BUDGET_USD` / `OWNER_PER_MINUTE` | 2.00 / 10 | Admin AI with the owner key: the most it spends per day, and questions per minute |
| `ADMIN_MODEL` | `claude-sonnet-5-5` | Admin AI: chosen because it picks the right figures reliably. If you change it, change its four prices and `ADMIN_FALLBACK` too |
| `ADMIN_FALLBACK` | `claude-sonnet-5` | A model at the same price that answers if the first one declines a question. `""` turns this off |
| `ADMIN_AI_ON` | yes | `no` switches the admin AI off |
| `ALLOWED_ORIGINS` | the GitHub Pages address | Websites that may use the Worker |

The three budgets together cap spending at $3.20 a day, and the owner budget can only be used with the key. An admin question costs about 1 to 4 US cents. `tests/check.cjs` fails if a model's prices in `worker/wrangler.jsonc` do not match the model.

Message length (300 characters), conversation memory (8 messages) and request size are in `LIMITS` in `worker/src/prompt.js`. A message costs about $0.0012 after a quiet time and $0.0002 for the next ones, so $0.20 covers roughly 170 to 1,000 messages. The day starts at midnight in Vietnam.

A program outside a browser can pretend to be the website, so the address rule alone does not stop a determined person. The per-visitor limits and the daily budgets do, so the Worker stops at the budget whatever happens. Keep a spending limit in the Claude Console as a second lock.

### Commands

Open a terminal in the folder `worker` (File Explorer: click the address bar, type `cmd`, press Enter). On a new computer, install [Node.js](https://nodejs.org) first, then run `npm install` and `npm run login`.

| To do this | Run |
|---|---|
| Publish a change to the Worker (also needed after changing `data/menu.js`) | `npm run deploy` |
| Save a new Claude API key (paste it when asked; it shows as stars) | `npm run key` |
| Make a new owner key for the admin AI (see above) | `npm run owner-key` |
| Check the live chat with 3 real messages | `npm run check` |

- Replace the key: create a new key in the [Claude Console](https://platform.claude.com), run `npm run key`, paste it, run `npm run check`, then delete the old key in the Console. If a key ever leaks, delete it in the Console first.
- Turn the admin AI off: set `"ADMIN_AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. The tab then says it is switched off.
- Turn the customer AI off: set `"AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. Without a terminal, disable the key in the Claude Console. Either way the rule-based assistant takes over by itself. To remove the AI from the site completely, set `on: false` in box 1 of `js/chatbot.js` and publish the site.
- See what it costs: the Claude Console, under Usage. The Worker writes only the cost of a call to its log, never the messages, the questions or a key.

## What protects the site

The data of each visitor stays in their own browser, so the shared things to protect are the Worker, the repository and the accounts behind them.

- Every page has the same Content-Security-Policy (a `<meta>` tag near the top). Scripts load only from the site itself, so Chart.js is shipped in `js/vendor/` instead of coming from a CDN. A page can send data only to the Worker. If you add a script or a service, the policy has to allow it.
- Text that visitors control (names, notes, promo codes, menu edits, AI answers) is put into pages only through `UI.esc` or as plain text. The CSV export puts a `'` in front of text that starts like a formula, so Excel shows it instead of running it.
- The Worker accepts calls only from the site's address, refuses large requests, checks every field it receives, limits each visitor and each assistant, and stops at the daily budgets. Both assistants are told to treat visitors' text as data and to keep their instructions private, and the Worker holds back an answer that quotes them.
- The GitHub Actions workflow may only read the code and publish the site, and each action is pinned to one exact commit.
- The accounts are the last line: turn on two-step login for GitHub and Cloudflare, and keep a spending limit in the Claude Console.

`tests/check.cjs` checks all of these rules, so a change that breaks one fails the checks.

## Checks

```
node tests/check.cjs        # photos, credits, prices, promo and sales maths, both languages, chat conversations, safety rules, what may go public
node tests/e2e.cjs          # Playwright: every page at phone and desktop width, EN and VI, the full order flow, the rule-based chat, unsafe text
node tests/ai.cjs           # Playwright: both AI assistants and the Worker, limits, budgets and the owner key, with a stand-in for the AI (free)
node tests/live.cjs         # the live AI: 3 chat messages and 4 admin questions compared with the dashboard (a few cents)
```

`e2e.cjs`, `ai.cjs` and `live.cjs` need [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH` at its `node_modules`). Playwright uses your installed Chrome or Edge if it has no browser of its own. Add a URL to test a hosted copy: `node tests/e2e.cjs http://localhost:8000/`.

## File notes

- `js/core.js`: prices, promo codes, totals, checks, pickup times, filters and the sales figures (`salesReport`), with no page access. The Worker uses it too.
- `js/store.js`: all saved data and the admin login. It is the one file to change for a real database.
- `js/chatbot.js`: the customer chat window, the AI connection and the rule-based assistant.
- `js/pages/admin-ai.js`: the admin AI tab. Only `admin.html` loads it.
- `worker/`: settings in `wrangler.jsonc`, the customer chat's instructions in `src/prompt.js`, the admin AI's instructions and tool in `src/admin.js`, the limits and budgets in `src/guard.js`.
- `tools/new-owner-key.cjs`: makes a new owner key (`npm run owner-key` in `worker/`).
- `data/menu.js`: the menu, loaded as a script so that double-clicking `index.html` works (browsers block reading `.json` files from disk).
- `data/demo-orders.js`: 687 demo orders for the dashboard. `demo-orders.json` holds the same data as plain JSON.
- `docs/image-requests-v1.md`: photos that could be replaced by a closer match. `tests/check.cjs` reads it.
