# Maintenance guide

For whoever runs the site. Visitors do not need this.

## Publishing a change

In GitHub Desktop, commit the changed files and click Push origin. GitHub Actions rebuilds the site, and the change is live after about two minutes. The Actions tab of the repository shows progress.

## Changing the content

- Menu, prices, promo codes and opening hours: `data/menu.js`. The admin page can also change prices, hide drinks, add drinks and change promo codes. Those changes are saved in the database and every visitor sees them; they sit on top of `data/menu.js`, which stays unchanged.
- Text in both languages: `js/i18n.js`.
- Look: `css/style.css`.
- A photo: replace `assets/photos/<item id>.jpg` with a square JPG of the same name and update `"credit"` for that item in `data/menu.js`.
- A new drink in the menu file: add it in `data/menu.js` (copy a similar one) and add its photo. To have it in the demo orders too, run `node tools/make-demo-orders-v2.cjs`, then `npm run seed-demo` in `worker/`.
- After any change to `data/menu.js`, run `npm run deploy` in `worker/`. Otherwise the AI still knows the old menu.

## Admin logins

There are two, and the server checks both. A session is signed by the server with `SESSION_SECRET`, lasts 8 hours, and is forgotten when the tab closes or on sign-out. After 5 sign-in attempts in a minute, or 20 in a day, from one internet address, the server stops checking passwords from it for the rest of that minute or day. Some connections reach Cloudflare from several addresses, and a guesser could use many, so after 30 wrong passwords in a minute from everyone together, sign-in pauses for the rest of that minute (`LOGIN_FAILS_PER_MINUTE` in `worker/wrangler.jsonc`). Only wrong passwords count there, so a whole class signing in with the demo login at once is not stopped by it.

- The read-only demo login is public: username `demo`, password `Pearlie-Demo-2026`. It is set in `worker/wrangler.jsonc` (`VIEWER_USER`, `VIEWER_PASSWORD`), and the login page and the README show it. It sees orders, the dashboard, the menu and the promo codes, and may use the admin AI. The server refuses every change from it and leaves out customers' names, phone numbers, addresses, pickup times and notes before it answers. Its CSV export has no names or phone numbers.
- The full admin login (username `admin`) can change order status, the menu and promo codes, and sees customers' details. Its password is a Cloudflare secret, `ADMIN_PASSWORD`, and is not in the repository.

The only copy of the full admin password is the text file `boba-private\admin-password.txt`, in the folder that contains the project folder, outside the repository, so it can never be committed. To replace it, run `npm run admin-password` in `worker/`. It makes a new password and a new `SESSION_SECRET`, stores both at Cloudflare, overwrites that file and never prints the password. Everyone who is signed in is signed out at once, and the old password stops working.

## The database

The shared data is in a Cloudflare D1 database called `pearlie-shop`, on the free plan. D1 is SQLite run by Cloudflare. Only the Worker can reach it (the `DB` binding in `worker/wrangler.jsonc`); the browser asks the Worker, and the Worker answers from the database:

```
browser (GitHub Pages)  ->  Worker, /api/...  (worker/src/shop.js)  ->  D1 database
```

`js/store.js` is the only file in the site that calls `/api/`. `tests/check.cjs` fails if another file does.

### What is stored

| Table | What it holds |
|---|---|
| `orders` | One row per order: code, time (Vietnam time), status, delivery or pickup, payment, promo code, subtotal, discount, delivery fee, total, the drinks (as JSON), and the name, phone, address, pickup time and note. `demo` is 1 for the 687 demo orders. |
| `menu_edits` | Price changes and hidden drinks, by drink id. |
| `added_items` | Drinks added on the admin page (at most 20). |
| `photos` | Their photos as JPEG, at most 150 KB each, served at `/api/photo/<id>`. |
| `promos` | All promo codes (at most 30). The codes in `data/menu.js` are copied in once by `npm run seed-demo`. |
| `meta` | Two numbers about the demo orders: the date of the newest one and how many days they have been moved forward. |

The tables are made by the files in `worker/migrations/`, which run in order and only once. To change the tables, add a new file with the next number (for example `0002_add_column.sql`), never edit an old one, then run `npm run db:migrate` and `npm run deploy` in `worker/`.

### What the server checks

The Worker never trusts what a browser says about money or codes. It reads the current menu and promo codes from the database and works out every price, the discount, the delivery fee and the total again (`Core.totals` in `js/core.js`, the same code the cart uses). If the total the page showed is different, the order is refused and the page shows the new total. It also checks every field and its length, makes the order code itself (PL and 8 random letters and digits, which cannot be guessed), sets the time and the status, and refuses pickup times that were never offered.

Limits per internet address: 5 orders a minute and 20 a day, 20 order look-ups a minute and 300 a day, 5 sign-in attempts a minute and 20 a day. The whole shop takes at most 500 orders a day and 30 wrong passwords a minute. All of these are in `worker/wrangler.jsonc`.

### Keeping personal details short

Visitors are asked at checkout not to type real details. Every night at 00:05 Vietnam time (the cron trigger in `worker/wrangler.jsonc`), the Worker erases the name, phone, address and notes of visitors' orders older than 7 days and deletes visitors' orders older than 30 days. The tracking page, the read-only login and the admin AI never receive personal details.

### Demo orders

The 687 demo orders come from `data/demo-orders.json` and have codes PL1001 to PL1687. `npm run seed-demo` (in `worker/`) deletes the demo orders in the database, writes them again with their dates moved to the last 30 days, and copies in the promo codes of `data/menu.js` if they are missing. It leaves visitors' orders, menu changes and photos alone. After that, the Worker moves the demo orders forward by whole days every night, and also when the admin page opens a day later, so the dashboard always shows the last 30 days. Run `npm run seed-demo` again if the demo data ever gets messy.

### Backup

`npm run db:backup` (in `worker/`) saves the whole database as SQL to `boba-private\backups\pearlie-shop-<date>.sql`, outside the repository, because it holds customers' details. To put a backup back, run `npx wrangler d1 execute pearlie-shop --remote --file <the .sql file>` on an empty database.

### Free plan limits

The free plan allows 5 million rows read and 100,000 rows written a day, and 500 MB per database. One order writes 1 row and checks 1 or 2. Opening the admin page reads every order once (about 700 rows) and the page keeps its copy for 20 seconds; the server keeps its copy of the menu for 10 seconds. So the shop would need thousands of admin page loads a day to reach the read limit. The photos are the largest part (at most 20 × 150 KB = 3 MB).

If the database is unreachable, or a daily limit is used up, the Worker answers "db_down" or "db_limit" instead of failing silently. The pages then show a notice: the menu, cart and rule-based chat still work, and ordering, tracking and the admin page say when to try again. The free limits reset at 00:00 UTC, which is 07:00 in Vietnam. Nothing paid is switched on, so going over a limit never costs money.

You can see the database in the Cloudflare dashboard under Storage & Databases, D1, `pearlie-shop`, including a console for SQL queries. Do not change orders there by hand unless you have a backup.

## The AI server

Both AI assistants use one Cloudflare Worker. They have separate addresses, instructions, limits and budgets, and the customer chat has no way to reach the admin AI.

### The customer chat

The browser sends each message to a Cloudflare Worker (folder `worker/`, address `https://pearlie-chat.pearlie-chat.workers.dev`). The Worker checks the limits, adds the menu and the rules, asks the Claude API, checks the answer and sends it back. The API key is stored only at Cloudflare as a secret.

The AI can show drinks, add drinks to the cart, look up an order code, apply an active promo code and link to one of four pages. This fixed list is in box 1 of `js/chatbot.js`. The AI only suggests an action. The site checks it against the menu and does it itself. Orders stay in the visitor's browser, and the site shows what it finds for an order code, never what the AI says about an order.

Sent with each message: the message, the last 8 messages, the cart, active promo codes and prices changed on the admin page. Fixed buttons such as "Delivery" or "Undo" are answered by the rules, without the AI. The AI knows only the drinks in `data/menu.js`: drinks added on the admin page are not sent to it, so it does not recommend them.

### The admin AI

The "AI assistant" tab of the admin page (`js/pages/admin-ai.js`) sends the question and the admin session to `/admin` on the Worker. The Worker reads the orders from the database itself, so a browser cannot feed it other figures. Before the AI sees them, the orders lose their codes, names, phone numbers, addresses, slots and notes; what is left is dates, status, amounts, promo codes and drinks.

The AI gets one tool, `sales_report`, which works out figures with `Core.salesReport` in `js/core.js`. The dashboard uses the same function, so the AI and the dashboard always agree: net sales are subtotal minus discount, without delivery fees and cancelled orders. The AI explains the figures and may not do sums itself. It can only answer: it has no way to change orders, the menu, prices or promo codes. Its instructions are in `worker/src/admin.js`.

Only someone signed in (either login) can use it. The demo login is public, so the Worker has limits of its own: 25 questions a day. A visitor is an internet connection, so a whole classroom on one Wi-Fi shares those 25.

The owner key removes the 25-question limit, for example when presenting. Open the AI assistant tab, click "Owner key", paste the key and click "Use key". It is kept in that browser tab alone and is forgotten when the tab closes or on sign-out. Even with the key, the admin AI never spends more than `OWNER_BUDGET_USD` a day. A wrong key is refused, and more than 3 wrong keys a minute or 20 a day from one connection are not even checked.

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
| Make a new full admin password (see "Admin logins") | `npm run admin-password` |
| Apply new files of `worker/migrations/` to the live database | `npm run db:migrate` |
| Write the 687 demo orders again (see "Demo orders") | `npm run seed-demo` |
| Save a backup of the database to `boba-private\backups` | `npm run db:backup` |
| Check the live chat with 3 real messages | `npm run check` |

- Replace the key: create a new key in the [Claude Console](https://platform.claude.com), run `npm run key`, paste it, run `npm run check`, then delete the old key in the Console. If a key ever leaks, delete it in the Console first.
- Turn the admin AI off: set `"ADMIN_AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. The tab then says it is switched off.
- Turn the customer AI off: set `"AI_ON": "no"` in `worker/wrangler.jsonc` and run `npm run deploy`. Without a terminal, disable the key in the Claude Console. Either way the rule-based assistant takes over by itself. To remove the AI from the site completely, set `on: false` in box 1 of `js/chatbot.js` and publish the site.
- See what it costs: the Claude Console, under Usage. The Worker writes only the cost of a call to its log, never the messages, the questions or a key.

## What protects the site

The shared things to protect are the database, the Worker, the repository and the accounts behind them.

- Every page has the same Content-Security-Policy (a `<meta>` tag near the top). Scripts load only from the site itself, so Chart.js is shipped in `js/vendor/` instead of coming from a CDN. A page can send data only to the Worker. If you add a script or a service, the policy has to allow it.
- Text that visitors control (names, notes, promo codes, menu edits, AI answers) is put into pages only through `UI.esc` or as plain text. The CSV export puts a `'` in front of text that starts like a formula, so Excel shows it instead of running it.
- The Worker accepts calls only from the site's address, refuses large requests, checks every field it receives, works out prices again from the database, limits each visitor and each assistant, and stops at the daily budgets. Passwords and keys are compared in constant time, and wrong passwords are throttled. Only the full admin session can change anything or see customers' details. Both assistants are told to treat visitors' text as data and to keep their instructions private, and the Worker holds back an answer that quotes them.
- The GitHub Actions workflow may only read the code and publish the site, and each action is pinned to one exact commit.
- The accounts are the last line: turn on two-step login for GitHub and Cloudflare, and keep a spending limit in the Claude Console.

`tests/check.cjs` checks all of these rules, so a change that breaks one fails the checks.

## Checks

```
node tests/check.cjs        # photos, credits, prices, promo and sales maths, both languages, chat conversations, safety rules, what may go public
node tests/e2e.cjs          # Playwright: every page, EN and VI, an order placed in one browser and handled in another, both logins, the server's rules and limits
node tests/ai.cjs           # Playwright: both AI assistants and the Worker, limits, budgets and the owner key, with a stand-in for the AI (free)
node tests/live.cjs         # the live site: an order seen in a second browser, both logins, throttling, 3 chat messages and 4 admin questions (a few cents)
```

`e2e.cjs` and `ai.cjs` run the real Worker on this computer (`wrangler dev`) with a new, empty database of their own, filled with the demo orders (`tests/local.cjs`), so they never touch the live database. They need `npm install` in `worker/`. All three need [Playwright](https://playwright.dev) (`npm install playwright` in any folder, then point `NODE_PATH` at its `node_modules`). Playwright uses your installed Chrome or Edge if it has no browser of its own.

`live.cjs` places one order named "Live Test" and cancels it at the end. To check the full admin login too, set `ADMIN_PASSWORD_FILE` to the private password file (and `OWNER_KEY_FILE` to the owner key file); without it, that part is skipped. Add `--published` to test the real published pages instead of this folder. It ends with wrong passwords until the server refuses them, so sign-in is blocked for up to a minute afterwards.

## File notes

- `js/core.js`: prices, promo codes, totals, checks, pickup times, filters and the sales figures (`salesReport`), with no page access. The Worker uses it too.
- `js/store.js`: all saved data: the cart, language and chat in the browser, and everything shared through the Worker's `/api/`.
- `js/chatbot.js`: the customer chat window, the AI connection and the rule-based assistant.
- `js/pages/admin-ai.js`: the admin AI tab. Only `admin.html` loads it.
- `worker/`: settings in `wrangler.jsonc`, the database routes and checks in `src/shop.js`, the tables in `migrations/`, logins and sessions in `src/auth.js`, the customer chat's instructions in `src/prompt.js`, the admin AI's instructions and tool in `src/admin.js`, the limits and budgets in `src/guard.js`.
- `tools/`: `new-owner-key.cjs`, `new-admin-password.cjs`, `seed-demo.cjs` and `backup-db.cjs`, run through the `npm run` commands above.
- `data/menu.js`: the menu, loaded as a script so that double-clicking `index.html` works (browsers block reading `.json` files from disk).
- `data/demo-orders.js`: 687 demo orders for the dashboard. `demo-orders.json` holds the same data as plain JSON, which `npm run seed-demo` writes to the database.
- `docs/image-requests-v1.md`: photos that could be replaced by a closer match. `tests/check.cjs` reads it.
