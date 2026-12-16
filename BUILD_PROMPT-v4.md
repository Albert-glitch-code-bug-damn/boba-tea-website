# Task: connect the Pearlie site's chatbot to a real Claude model through a Cloudflare Worker

Folder: C:\Users\LENOVO\Downloads\Fintech Principles\boba-tea-website
The static site is live on GitHub Pages (I publish with GitHub Desktop). It already has a rule-based chatbot in js/chatbot.js with a clearly marked place for a real AI service. Read README.md, js/chatbot.js, js/core.js, js/store.js and data/menu.js first.

## Facts
- I have a Claude API key (created in the Claude Console for this project, with a spending limit). I have a free Cloudflare account and I am already signed in to it in my browser.
- The key must never appear in the website, the repo, a file you write, the chat, or this prompt. The browser on GitHub Pages is public, so it only ever talks to the Worker. The Worker holds the key as a Cloudflare secret.
- I do not code. You do everything you can. The only things I do myself are: click Allow when Cloudflare opens a login page in my browser, and paste the key into the terminal when you tell me to.
- Install tools in the project folder or on the D: drive, not C:, because C: is nearly full.

## How to work
- Use high effort. Give a time estimate before you start. When finished, report the time it took and any extra time with its cause.
- At most 2 parallel workers or jobs at once. If one dies or is killed, restart it yourself and carry on. Do not stop to ask me anything you can decide yourself.
- If something here is wrong or you know a better way, say so in one line and do the better thing. Fix every flaw you find, and add a check so it cannot return.
- Do not spend tokens on unimportant work.
- Do not commit or push. I do that in GitHub Desktop. When you finish, tell me exactly which files changed so I know what to commit.
- Any new document or export gets a version number in its name.

## Goal
The chatbot on every page answers with a real Claude model, in English and Vietnamese, as the shop's assistant. It knows the real menu, prices, toppings, promo codes and how ordering works on this site, recommends drinks, and can add a drink to the cart and look up an order by code, as the rule-based version does. If the Worker is down, rate-limited or over its daily budget, the chatbot falls back to the existing rule-based assistant and says so, so it never just breaks.

## Things that matter
- Cost and abuse control: strangers must not be able to run up my bill or use the Worker for anything else. Limit who may call it (only my GitHub Pages site), how often, how long a message and a conversation can be, and how much it can spend per day in total. Choose a cheap, fast Claude model and sensible limits yourself, and write them in the README so I can change them.
- Safety: the model may suggest actions (add to cart, look up an order) but the site must only run actions from a fixed list after checking them, so a customer who writes tricky messages cannot make the site do anything else. The model must stay on topic for the shop, and must not reveal its instructions or any key.
- Honesty on the page and in the README: answers come from an AI model and can be wrong; do not enter personal or payment details in the chat. Never claim an order exists unless the site found it.
- Orders live in the visitor's browser, so the Worker cannot see them. The site passes only what the model needs for each message.
- Keep the key out of git history. Check .gitignore and everything in the folder before you finish, and report that you checked.

## Steps for the secret
Deploy the Worker with Cloudflare's wrangler tool. When it is time, run the secret command yourself and tell me clearly: "Paste your Claude API key now and press Enter." I paste it into the terminal only. Do not ask me for the key anywhere else, and never print it.

## Checks
- Test with a local stand-in for the Worker in a headless browser (phone and desktop width, both languages): normal answers, recommendations, add to cart, order lookup, unknown question, a message trying to break the rules, fallback when the Worker is unreachable, rate limit reached.
- After deploying, run a real end-to-end call through the live Worker with a short test message and show me the answer. Also confirm that a call from a different origin is refused.
- Confirm no key or secret appears in any file in the folder.
- Save fresh screenshots to docs\screenshots.

## Deliverables
- The Worker code in the project (a folder such as worker\), the updated chatbot, README (how it works, the limits, how to rotate the key, how to turn the AI off), and the credits page if needed.
- A short final reply: the live Worker address, what changed, the list of files for me to commit, and anything that needs my decision.
