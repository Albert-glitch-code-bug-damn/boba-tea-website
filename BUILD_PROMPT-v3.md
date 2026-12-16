# Task: real photos for every drink, a bigger menu, a chatbot, and general improvements for the Pearlie boba site

Folder: C:\Users\LENOVO\Downloads\Fintech Principles\boba-tea-website
This is the static site you built last time (index.html, js/, css/, data/, assets/, admin.html, legacy-streamlit/ for the old app). Read README.md, js/core.js, js/store.js, data/menu.js, js/i18n.js and the pages first. It is live on GitHub Pages and I upload it by dragging files into the GitHub web page.

## How to work
- Use high effort. Give a time estimate before you start. When finished, report the time it took and any extra time with its cause.
- At most 2 parallel workers or jobs at once. If one dies or is killed, restart it yourself and carry on. I may be asleep, so do not stop to ask me anything you can decide yourself.
- If something here is wrong or you know a better way, say so in one line and do the better thing. Fix every flaw you find, and add a check so it cannot return.
- Do not spend tokens on unimportant work.
- Any new document or export gets a version number in its name (for example image-credits-v2.md).

## What I want
1. Every drink and topping shows a real photograph of that exact item. No illustrations, cartoon cups, icons or placeholder art. At the moment some items (for example Brown Sugar Tiger Milk and Roasted Oolong Cheese Foam) show a drawn cup, and Classic Pearl Milk Tea shows a lightbulb-shaped bottle that is not pearl milk tea. Look at every image yourself and check that it really matches the product name. Same size and crop style across the menu.
2. Use photos with a free licence and keep the credit for each one on the credits page and in docs. Stock sites, Wikimedia Commons or any other free source are fine. If you cannot find a real free photo that matches an item, do not fake it. List those items in docs\image-requests-v1.md with the exact file name each needs (so I can drop the file into assets\photos and the site picks it up) and a ready-to-paste prompt for ChatGPT to make a realistic photo. I will generate those myself.
3. Many more products so the shop looks full: roughly 40 items across several categories (milk tea, fruit tea, smoothies, cheese foam, coffee, toppings and anything else that fits a boba shop), with Vietnamese prices, English and Vietnamese text, and a photo for each. Keep the existing items unless one is wrong.
4. A chatbot on every page, as a floating button that opens a chat panel. It must work on GitHub Pages with no server, no API key and no cost, so it runs fully in the browser. It should answer questions about the menu, prices, toppings, sugar and ice, caffeine, promo codes, delivery, opening hours and how to order. It should recommend drinks from what the customer says (taste, budget, hot or cold, caffeine-free), add a drink to the cart when asked, and look up an order by its code. English and Vietnamese. When it does not understand, it should say so and offer clear options instead of guessing. Be honest on the page and in the README that it is a rule-based assistant, not a real AI model, and keep it in its own file with one clearly marked place where a real AI service could be connected later.
5. Improve anything else you judge worthwhile: design, speed, mobile use, accessibility, the admin page, the demo data and dashboard (they must cover the new items), search and filters. Keep the admin login working (admin / Pearlie-Admin-2026).

## Checks
Test in a headless browser at phone and desktop width: every page loads with no console errors and no broken or missing images, the full order flow still works, the admin shows orders for the new items, the chatbot works in both languages (recommend, add to cart, order lookup, unknown question). Confirm that totals still agree. Save fresh screenshots to docs\screenshots.

## Deliverables
- The updated site in the same folder, still deployable by dragging files into the GitHub web page. If it now has more than 100 files, tell me exactly how to upload it in batches, in a short numbered list.
- Updated README.md and the credits page.
- A short final reply: what changed, what still needs my ChatGPT images (if any), and anything that needs my decision.
