# Pearlie: report notes

**Pearlie** is a fictional boba tea shop with a web app for ordering and running the shop. Tagline: *Hand-shaken boba, made your way.*

## What it does

| For customers | For staff |
|---|---|
| English / Vietnamese switch | Staff password from Streamlit secrets or env var |
| Browse 18 drinks and 8 toppings by category, with search | Password-protected staff page |
| Customise size, sugar, ice/hot, toppings, quantity, note | Order board with Received, Making, Ready, Completed buttons |
| Cart with quantity changes, remove, clear, promo codes | Filters by status, date and search |
| Checkout with pickup slot or delivery, cash or bank QR | Dashboard: net sales, orders, average order value |
| Order number, ready-time estimate, progress tracker | Orders per day, best sellers, peak hours |
| Look up an order with order number + phone | One-click realistic sample data for demos |

## Technologies

- **Python 3 + Streamlit**: the whole web app in Python. Deployed free on Streamlit Community Cloud from GitHub.
- **SQLite**: built into Python, no server needed. Two tables: `orders` and `order_lines`.
- **pandas + Altair**: dashboard calculations and charts.
- **HTML/CSS/SVG**: custom design, SVG illustrations and the placeholder payment QR.
- **Wikimedia Commons photos**: openly licensed, credited in `docs/image-credits.md`.
- **pytest + Playwright**: unit tests for the money logic, and an automated browser click-through at desktop and phone sizes.

## Design decisions

1. **The menu is data, not code.** Items, prices, promo codes, delivery fee and opening hours are all in `data/menu.json`, so the shop can change the menu without programming.
2. **Logic is separate from screens.** Pricing, cart, promos, validation and statistics are plain Python functions in `core/` with no Streamlit code, so they can be tested automatically (12 tests).
3. **Storage behind an interface.** Pages only call `get_repo()`. Moving from SQLite to Google Sheets or Supabase means writing one new class.
4. **Money is exact.** All amounts are whole VND integers, with no floating-point rounding. Discounts apply to drinks only, and the delivery fee is added after the discount (free from 150,000 ₫).
5. **Honest statistics.** Net sales = subtotal − discounts, with delivery fees excluded because they are not product sales. Days with no orders count as zero, so averages are not inflated. Peak hours show *average orders per day* in each hour, not a raw total, so 7-day and 30-day views can be compared.
6. **Realistic, reproducible sample data.** A seeded random generator produces about 30 days of orders: more on weekends, an afternoon peak at 15:00 and an evening one at 19:00, best sellers ordered more often, and 12 % of orders using a promo code.
7. **Visual identity.** Cream, espresso and caramel palette with a matcha accent. Fraunces (serif) for headings and DM Sans for text. Rounded cards, soft shadows, hover lift, fade-in animation (turned off for users who prefer reduced motion). Real photos only from openly licensed sources, credited, with original SVG art as the fallback. No copyright issues.
8. **Two languages.** All text lives in `core/i18n.py` and `menu.json` (`name_vi`), so translating is data, not code.
9. **Real-world details.** Vietnam time (UTC+7) even on foreign servers, pickup slots that move to the next morning when the shop is closed, Vietnamese phone format (+84 accepted), and smoothies that cannot be ordered hot.

## Limitations and next steps

Streamlit Cloud resets the disk on restart, so orders do not persist there. Next steps: Supabase storage, real VietQR payment, SMS or Zalo notifications, and individual staff accounts.
