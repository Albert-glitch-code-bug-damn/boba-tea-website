# Pearlie boba tea website

Pearlie is a fictional boba tea shop in Ho Chi Minh City. This is its ordering website, made for a university project. It is plain HTML, CSS and JavaScript, and it runs in English and Vietnamese.

Live site: https://albert-glitch-code-bug-damn.github.io/boba-tea-website/
Admin page: https://albert-glitch-code-bug-damn.github.io/boba-tea-website/admin.html

![Home](docs/screenshots/1-home-desktop.png)

| Menu on a phone | Chat assistant | Sales dashboard |
|---|---|---|
| ![Menu](docs/screenshots/2-menu-phone.png) | ![Chat](docs/screenshots/7-chat-phone.png) | ![Dashboard](docs/screenshots/6-admin-dashboard-desktop.png) |

## Features

Customers can browse 47 drinks in 7 categories and 10 toppings, each with a photo. The menu has search (with or without Vietnamese accents), filters for caffeine-free, hot, no milk and under 50,000 ₫, sorting, and a "+" button for quick adding. The drink page offers size M or L, sugar level, ice or hot, toppings, quantity and a note, and shows caffeine and milk information and similar drinks. The cart accepts the promo codes BOBA10 (10% off) and WELCOME20 (20,000 ₫ off orders from 100,000 ₫). Checkout validates the fields and gives an order code. The tracking page updates when staff change the status. The language choice is remembered between visits.

An AI chat assistant on every page recommends drinks, adds them to the cart, applies promo codes and looks up an order code. It answers in English and Vietnamese. The chat window says that answers can be wrong and asks visitors not to type personal or payment details. When the AI is unavailable or over its limits, a simple rule-based assistant answers instead and says so.

The admin page has an order list with status buttons, a sales dashboard (net sales per day, best sellers, cups by category, orders by hour), a menu editor, a promo code manager and CSV export. 687 made-up orders fill the dashboard, and their dates move forward so it always shows the last 30 days.

The admin page also has an AI assistant tab. Staff ask it about revenue and orders in English or Vietnamese, for example "what sold best last week?", "which hour is busiest?" or "how much did BOBA10 cost us?". The figures are worked out in code with the same rules as the dashboard, and the AI explains them, so its numbers agree with the dashboard. It only answers questions and cannot change orders, the menu, prices or promo codes. Anyone signed in to the admin page can ask 25 questions a day per internet connection. The owner has a private key that removes that limit, for example when presenting.

![Admin AI assistant](docs/screenshots/10-admin-ai-desktop.png)

## Demo admin login

```
Username: admin
Password: Pearlie-Admin-2026
```

This is a demo account. The site has no server for orders or sign-in: the browser compares a hash of what you type with a stored hash, and each browser keeps its own orders. That hides the page but is not real security, and the login page says so. Do not reuse this password anywhere else. A real shop would move orders and sign-in to a backend such as Supabase, which only needs changes in `js/store.js`.

## How it is built

- Static site with no build step. GitHub Pages hosts it, and GitHub Actions (`.github/workflows/static.yml`) deploys it on every push to `main`.
- All saved data goes through `js/store.js`, which uses the browser's localStorage today. `tests/check.cjs` fails if any other file touches browser storage.
- Both AI assistants send their requests to a small Cloudflare Worker (`worker/`). The Worker keeps the API key as a secret, accepts calls only from this site, limits questions per visitor and caps spending per day, with a separate budget for each assistant. The key is never in this repository or in the browser.
- The customer chat removes phone numbers, card numbers and e-mail addresses from a message before it is sent, and sends no names, addresses or orders. The admin AI sends the order amounts, dates and drinks of that browser, without order codes, names, phone numbers, addresses or notes.
- Every page has a Content-Security-Policy: scripts load only from the site itself, and a page can send data only to the AI server. Text typed by visitors is always shown as text.
- Automated checks are in `tests/`. The maintenance guide is [docs/maintenance-v1.md](docs/maintenance-v1.md).

## Project layout

```
index.html menu.html drink.html cart.html checkout.html track.html admin.html credits.html
css/        the design
js/         core.js (prices, promo codes, totals), store.js (saved data), i18n.js (English and Vietnamese text),
            ui.js, chatbot.js (customer chat), pages/ (one script per page; admin-ai.js is the admin AI), vendor/ (Chart.js)
data/       the menu and the demo orders
assets/     photos and icon
worker/     the AI server at Cloudflare (customer chat and admin AI)
tests/      automated checks
tools/      rebuilds the demo orders after a menu change, makes a new owner key
docs/       screenshots, photo credits, maintenance guide
```

To try it locally, double-click `index.html`. Opened from disk, the chat uses the rule-based assistant, and both AI assistants answer only on the published site.

## Photos and credits

55 photos come from Wikimedia Commons and Flickr under open licences. Authors and licences are on the site's Photo credits page and in [docs/image-credits-v2.md](docs/image-credits-v2.md). Some cups show another shop's brand, which belongs to its owner. Two toppings (white pearls and aloe vera) use pictures made with AI (ChatGPT), and the site labels them as such.

## License

See [LICENSE](LICENSE).
