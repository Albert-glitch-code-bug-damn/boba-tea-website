Use high effort. Before starting, give me a time estimate. When done, report how long it actually took, plus any unexpected extra time and its cause.

Standing rule that no other rule overrides: run at most 2 parallel workers/jobs of any kind, and if a job is killed or dies, restart it automatically instead of stopping to ask me. Install anything on the D: drive or inside the project folder, never on C: (I am short on storage). If an instruction here is wrong or a better choice exists, say so and do the better thing. Fix every flaw you find yourself.

PART 1: TIDY THE COURSE FOLDER
Folder: C:\Users\LENOVO\Downloads\Fintech Principles (my Fintech Principles course repo).
- app.py, interest.py, calculator_terminal.py, requirements.txt and README.md must stay at the root, because my Streamlit link deploys app.py from there. Do not change them.
- Delete __pycache__ and add it to .gitignore.
- Move the reference video 1796182431307_*.mp4 into video\reference\ (keep the name).
- In video\, delete frames\ and out\ if they are only render leftovers and can be recreated, and make sure .gitignore covers node_modules, frames, out.
- Make sure the new subfolder boba-tea-website\ (already created, it has its own README.md, .gitignore, requirements.txt) is left in place. It is a separate project that I will upload as its own GitHub repo, so nothing from the course folder may be mixed into it.
- Update the course README.md with a short "Folder layout" section.

PART 2: BUILD THE BOBA TEA ORDERING WEBSITE
Location: C:\Users\LENOVO\Downloads\Fintech Principles\boba-tea-website\
This is a university project and I want it to be clearly the best in the class: beautiful, complete, and flawless when the teacher clicks through it. Stack: Python + Streamlit (deployed free on Streamlit Community Cloud from GitHub, main file app.py, so it must run with only requirements.txt and no secrets needed to boot). If something other than Streamlit would give a clearly better result and still deploys free from GitHub, say so and choose it.

Brand: a fictional shop (invent a short memorable name and a one-line tagline). English UI, prices in VND.

Customer side:
1. Hero/landing with the brand, tagline and a clear "Order now" button.
2. Menu by category (Milk Tea, Fruit Tea, Smoothies, Toppings/Add-ons), 4 to 8 drinks per main category, each with a name, short description, price, and a dedicated illustration. Search and category filter.
3. Drink customization: size (M/L with price difference), sugar % (0/30/50/70/100), ice % (0/30/50/70/100/hot), multiple toppings (pearls, pudding, jelly, cream cheese foam...), quantity, note.
4. Cart: edit quantity, remove, clear, live subtotal, optional promo code (e.g. BOBA10 = 10% off), total in VND with thousand separators.
5. Checkout: name, phone (validated), pickup time or delivery address, payment method (cash, bank transfer QR placeholder), note. Clear validation messages.
6. Order confirmation: order number, summary, estimated ready time, and a progress tracker (Received, Making, Ready) that the customer can look up with their order number and phone.
7. Works well on a phone screen (responsive layout).

Shop side (second page "Staff", protected by a password read from st.secrets or an environment variable, with a clearly documented demo password in the README if none is set):
- Order list with status buttons (Received, Making, Ready, Completed) and filters.
- A dashboard for the shop: revenue, orders per day, best-selling drinks, peak hours, average order value, with clean charts. Keep it readable and honest (I study statistics, so make the numbers correct). Include a button that loads realistic sample data so the dashboard looks good in the demo.

Data: store orders in SQLite. Streamlit Cloud's disk resets when the app restarts, so document this limitation in the README and make the database layer easy to swap for Google Sheets or Supabase later. Seed demo data on first run.

Design (this decides the grade, so spend real effort here):
- A coherent, premium-looking visual identity: custom colour palette, typography (Google Fonts via CSS), rounded cards, soft shadows, smooth hover states, consistent spacing, .streamlit/config.toml theme. It must not look like default Streamlit.
- Drink art: create original illustrations (SVG/CSS, or generated images) so every drink looks good with no stock photos or copyrighted material. If real images would clearly look better, list exactly which images are needed in docs/image-prompts.md with a ready-to-paste ChatGPT image prompt for each (same style, transparent or plain background, square) and the filename each goes under assets/; I will generate them. Until then the app must look finished using the SVG/CSS art.
- Subtle animation (fade-ins, button feedback) without hurting speed. Good contrast, readable text, clear empty states and error states.

Code quality: clean structure (app.py, pages/, core modules for menu, cart, database, styles), no duplicated logic, type hints and short docstrings, a menu defined in one data file (menu.json or similar) so items are easy to change, and tests for pricing, cart, promo code and validation.

Docs: README.md with a screenshot or two, feature list, how to run locally, how to deploy on Streamlit Community Cloud step by step (for someone who has never used GitHub), the demo staff password, and known limitations. Also write docs/report-notes.md: a one-page summary of the features, the technologies and the design decisions, that I can use for my class report and presentation.

CHECK BEFORE FINISHING
Run the app. Use Playwright (install it on D: or in the project folder) to click through the whole customer flow, the order lookup and the staff page at desktop and phone widths. Take screenshots and look at them: no overlapping or cut-off text, no broken layouts, no typos, prices add up correctly, empty states look good. Run the tests. Fix everything you find and re-check. Save the final screenshots in docs/screenshots/. Do not run git commands to publish anything; I will upload to GitHub myself.
