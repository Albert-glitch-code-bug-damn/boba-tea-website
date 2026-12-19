# Pearlie boba tea website

Pearlie is a fictional boba tea shop in Ho Chi Minh City. This is its ordering website, made for a university project. It is plain HTML, CSS and JavaScript, it runs in English and Vietnamese, and its orders, menu changes and promo codes are kept in a shared database.

Live site: https://albert-glitch-code-bug-damn.github.io/boba-tea-website/
Admin page: https://albert-glitch-code-bug-damn.github.io/boba-tea-website/admin.html

![Home](docs/screenshots/1-home-desktop.png)

| Menu on a phone | Chat assistant | Sales dashboard |
|---|---|---|
| ![Menu](docs/screenshots/2-menu-phone.png) | ![Chat](docs/screenshots/7-chat-phone.png) | ![Dashboard](docs/screenshots/6-admin-dashboard-desktop.png) |

## Features

Customers can browse 47 drinks in 7 categories and 10 toppings, each with a photo. The menu has search (with or without Vietnamese accents), filters for caffeine-free, hot, no milk and under 50,000 ₫, sorting, and a "+" button for quick adding. The drink page offers size M or L, sugar level, ice or hot, toppings, quantity and a note, and shows caffeine and milk information and similar drinks. The cart accepts the promo codes BOBA10 (10% off) and WELCOME20 (20,000 ₫ off orders from 100,000 ₫). Checkout validates the fields, asks visitors not to type real personal details, and gives a random order code such as PL7K3M9QX2. The order can be tracked with that code on any device, and the tracking page updates when staff change the status. The language choice is remembered between visits.

An AI chat assistant on every page recommends drinks, adds them to the cart, applies promo codes and looks up an order code. It answers in English and Vietnamese. The chat window says that answers can be wrong and asks visitors not to type personal or payment details. When the AI is unavailable or over its limits, a simple rule-based assistant answers instead and says so.

The admin page has an order list with status buttons, a sales dashboard (net sales per day, best sellers, cups by category, orders by hour), a menu editor (prices, hiding drinks, photos, new drinks), a promo code manager and CSV export. Every change made there is saved in the database, so every visitor sees it. 687 made-up orders fill the dashboard, and their dates move forward every day so it always shows the last 30 days.

The admin page also has an AI assistant tab. Staff ask it about revenue and orders in English or Vietnamese, for example "what sold best last week?", "which hour is busiest?" or "how much did BOBA10 cost us?". The figures are worked out in code from the database with the same rules as the dashboard, and the AI explains them, so its numbers agree with the dashboard. It only answers questions and cannot change anything. Anyone signed in can ask 25 questions a day per internet connection. The owner has a private key that removes that limit, for example when presenting.

![Admin AI assistant](docs/screenshots/10-admin-ai-desktop.png)

## Admin logins

The server checks both logins. A session lasts 8 hours or until the tab is closed, and after 5 attempts in a minute from one address, or 30 wrong passwords in a minute from everyone together, the server stops checking passwords for the rest of that minute.

The read-only demo login is public, so anyone can look at the admin page:

```
Username: demo
Password: Pearlie-Demo-2026
```

It shows the order list, the dashboard, the menu and the promo codes, and it can use the admin AI. It cannot change anything, and it never receives customers' names, phone numbers, addresses or notes: the server leaves them out before it answers.

The full admin login can change order status, the menu and promo codes, and sees customers' details. Its password is private. Only the owner and the teacher have it, and it is not in this repository.

## Database

The shop keeps its shared data in a database called Cloudflare D1, on Cloudflare's free plan. D1 is a SQLite database that Cloudflare runs on its own servers, so the data lives at Cloudflare, not in anyone's browser and not in this repository.

The website itself is only files on GitHub Pages, and a browser cannot talk to the database directly. Every request goes through the shop's small server, a Cloudflare Worker (folder `worker/`), which is the only program that can read or write the database:

```
browser (website on GitHub Pages)  ->  shop's server (Cloudflare Worker)  ->  database (Cloudflare D1)
```

For example, when a customer places an order, the browser sends the chosen drinks, the promo code and the contact details to the server. The server looks up the current menu and promo codes in the database, works out the prices and the total again, refuses the order if anything is off, gives it a random code and saves it. When staff open the admin page in another browser, it asks the server for the orders, and the server sends them back from the database, with or without the customers' details depending on the login.

What is in the database: orders, menu changes (prices and hidden drinks), drinks added on the admin page, their photos, and promo codes. What stays in each visitor's own browser: the cart, the language, the chat and the admin session.

Orders placed by visitors lose their name, phone number, address and notes after 7 days and are deleted after 30 days. The 687 demo orders stay, and their dates move forward once a day. If the server or the database cannot be reached, or the free daily limit is used up, the menu still works and the page says plainly what is wrong.

The tables, the commands for changes, backups and the demo data, and the free plan's limits are in [docs/maintenance-v1.md](docs/maintenance-v1.md#the-database).

## How it is built

- Static site with no build step. GitHub Pages hosts it, and GitHub Actions (`.github/workflows/static.yml`) deploys it on every push to `main`.
- All saved data goes through `js/store.js`. It keeps the cart and the language in the browser and reaches the database through the shop's server for everything shared. `tests/check.cjs` fails if any other file touches storage or the database.
- One Cloudflare Worker (`worker/`) serves the database, the customer chat and the admin AI. It keeps the API key, the admin password and the session secret as Cloudflare secrets, accepts calls only from this site, checks every field, limits each visitor and caps the AI's spending per day. No key or password is in this repository or in the browser.
- The customer chat removes phone numbers, card numbers and e-mail addresses from a message before it is sent, and sends no names, addresses or orders. The admin AI reads order amounts, dates and drinks from the database, without order codes, names, phone numbers, addresses or notes.
- Every page has a Content-Security-Policy: scripts load only from the site itself, and a page can send data only to the shop's server. Text typed by visitors is always shown as text.
- Automated checks are in `tests/`. The maintenance guide is [docs/maintenance-v1.md](docs/maintenance-v1.md).

## Project layout

```
index.html menu.html drink.html cart.html checkout.html track.html admin.html credits.html
css/        the design
js/         core.js (prices, promo codes, totals, order codes), store.js (saved data), i18n.js (English and Vietnamese text),
            ui.js, chatbot.js (customer chat), pages/ (one script per page; admin-ai.js is the admin AI), vendor/ (Chart.js)
data/       the menu and the demo orders
assets/     photos and icon
worker/     the shop's server at Cloudflare: database (src/shop.js, migrations/), sign-in (src/auth.js), customer chat and admin AI
tests/      automated checks
tools/      demo orders, new admin password, new owner key, database backup
docs/       screenshots, photo credits, maintenance guide
```

To look at it locally, double-click `index.html`. Opened from disk, the menu and the rule-based chat work, but ordering, tracking, the admin page and both AI assistants need the published site, and the page says so.

## Photos and credits

55 photos come from Wikimedia Commons and Flickr under open licences. Authors and licences are on the site's Photo credits page and in [docs/image-credits-v2.md](docs/image-credits-v2.md). Some cups show another shop's brand, which belongs to its owner. Two toppings (white pearls and aloe vera) use pictures made with AI (ChatGPT), and the site labels them as such.

## License

See [LICENSE](LICENSE).
