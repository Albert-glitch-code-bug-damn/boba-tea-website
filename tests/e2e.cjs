/* Browser test with Playwright, against the website and the real Worker with its own new database on this computer
   (tests/local.cjs): nothing reaches the live server and no money is spent.
     node tests/e2e.cjs        Needs "npm install" in worker/ and Playwright (see docs/maintenance-v1.md, "Checks").
   1-5: every page, the full order flow in two separate browsers (customer and admin), the read-only login, the chat rules,
   unsafe text. 6: the server's rules, called directly: totals worked out again, limits, sign-in throttling, sessions,
   personal details, caps and the daily housekeeping. 7: the site opened by double-click, and with the server down.
   Saves the screenshots to docs/screenshots/. */
const path = require("path"), fs = require("fs"), crypto = require("crypto"), { pathToFileURL } = require("url");
const { chromium } = require("playwright");
const L = require("./local.cjs");
const ROOT = path.resolve(__dirname, "..");
const BASE = "http://localhost:8123/", FILE = pathToFileURL(ROOT).href + "/";
const SHOTS = path.join(ROOT, "docs", "screenshots");
const PAGES = ["index.html", "menu.html", "drink.html?id=taro-cloud-milk-tea", "drink.html?id=egg-coffee", "cart.html", "checkout.html", "track.html?code=PL1500", "admin.html", "credits.html"];
const ADMIN = L.TEST.adminPassword, DEMO = L.TEST.viewerPassword;
let API = ""; // the local Worker, set below
const VI_WORD = { "index.html": "Đặt ngay", "menu.html": "Thực đơn", "drink.html": "Kích cỡ", "cart.html": "Giỏ hàng", "checkout.html": "Thanh toán",
                  "track.html": "Tra cứu đơn hàng", "admin.html": "Đăng nhập", "credits.html": "Nguồn ảnh" };
const vnd = n => n.toLocaleString("en-US") + " ₫";
let fails = 0;
const results = [];
const check = (cond, msg) => { results.push((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };

async function newPage(browser, width, height, api) {
  // bypassCSP: the pages' policy allows only the live server; here they talk to the local one.
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 600 ? 2 : 1, acceptDownloads: true, bypassCSP: true });
  await ctx.addInitScript(u => { window.PEARLIE_AI = { on: false }; window.PEARLIE_API = { url: u }; window.PEARLIE_ADMIN_AI = { url: "http://127.0.0.1:8709/admin", timeout: 3000 }; }, api === undefined ? API : api); // the rule-based assistant is tested here; the AIs have their own test, tests/ai.cjs
  const page = await ctx.newPage();
  page.errors = [];
  // A refusal of the server that the test asks for on purpose (wrong password, unknown code) is not an error of the page.
  // The admin AI's address in these tests is one where nothing listens, on purpose: the tab must say so, not break.
  page.on("console", m => { if (m.type() === "error" && !(/status of (401|403|404|409|429)/.test(m.text()) && (m.location().url || "").startsWith(API)) && !(/ERR_CONNECTION_REFUSED/.test(m.text()) && /127\.0\.0\.1:8709/.test(m.location().url || ""))) page.errors.push(m.text()); });
  page.on("pageerror", e => page.errors.push(String(e)));
  // ERR_ABORTED only means the test left the page before a font finished downloading.
  page.on("requestfailed", r => { if (!/ERR_ABORTED/.test(r.failure().errorText) && !r.url().startsWith("http://127.0.0.1:8709/")) page.errors.push("request failed: " + r.failure().errorText + " " + r.url().slice(0, 120)); });
  page.on("response", r => { if (r.status() >= (r.url().startsWith(API) ? 500 : 400)) page.errors.push(r.status() + " " + r.url().slice(0, 120)); });
  // Every script comes from the site itself: a script from another server could read and change everything on the page.
  page.on("request", r => { if (r.resourceType() === "script" && !r.url().startsWith(BASE) && !r.url().startsWith(FILE)) page.errors.push("script from another server: " + r.url().slice(0, 120));
    if (r.url().includes("pearlie-chat.pearlie-chat.workers.dev")) page.errors.push("a test page called the live server: " + r.url().slice(0, 120)); });
  return page;
}
async function brokenImages(page) {
  await page.evaluate(async () => { for (const img of document.images) { img.loading = "eager"; if (!img.complete) await new Promise(r => { img.onload = img.onerror = r; }); } });
  return page.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.src.slice(0, 80)));
}
/** Screenshot from the top of the page, without a toast message in the way. */
async function shot(page, name, fullPage) {
  await page.evaluate(() => { window.scrollTo(0, 0); const t = document.getElementById("toast"); if (t) t.remove(); });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: !!fullPage });
}
async function overflowX(page) { return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); }
async function setLang(page, lang) {
  // A drink in the cart so the cart and checkout pages are checked full, not only empty.
  await page.evaluate(l => { localStorage.setItem("pearlie.lang", l);
    localStorage.setItem("pearlie.cart.v1", JSON.stringify([{ id: "strawberry-yogurt-smoothie", size: "L", sugar: 50, ice: "70%", toppings: ["egg-pudding", "popping-boba"], qty: 12, note: "" }])); }, lang);
}

let w, strict;
(async () => {
  const t0 = Date.now();
  // The local Worker for the browser flows has generous limits, because every page of the test comes from one address;
  // "strict" keeps the limits of worker/wrangler.jsonc and is called directly in part 6.
  await L.site(8123);
  w = await L.worker(8701, { ALLOWED_ORIGINS: "http://localhost:8123", LOGIN_PER_MINUTE: 500, LOGIN_PER_DAY: 500, ORDER_PER_MINUTE: 500, ORDER_PER_DAY: 500, TRACK_PER_MINUTE: 500, TRACK_PER_DAY: 5000, AI_ON: "no", ADMIN_AI_ON: "no" });
  API = w.base;
  const token = await L.login(w, "admin", ADMIN);
  let browser;
  for (const opt of [{}, { channel: "chrome" }, { channel: "msedge" }]) { try { browser = await chromium.launch(opt); break; } catch (e) { if (opt.channel === "msedge") throw e; } }
  fs.mkdirSync(SHOTS, { recursive: true });

  /* 1. Every page, phone + desktop, English + Vietnamese: no errors, no broken images, no sideways scroll. */
  for (const [w, h, tag] of [[390, 844, "phone"], [1280, 860, "desktop"]]) {
    const page = await newPage(browser, w, h);
    await page.goto(BASE + "index.html");
    for (const lang of ["en", "vi"]) {
      await setLang(page, lang);
      for (const p of PAGES) {
        page.errors.length = 0;
        await page.goto(BASE + p); await page.waitForLoadState("load"); await page.evaluate(() => Store.ready);
        const name = p.split("?")[0];
        const broken = await brokenImages(page);
        check(!page.errors.length, `${tag} ${lang} ${p}: no console errors ${page.errors.join(" | ")}`);
        check(!broken.length, `${tag} ${lang} ${p}: no broken images ${broken.join(" ")}`);
        check(await overflowX(page) <= 1, `${tag} ${lang} ${p}: no sideways scrolling`);
        const notSquare = await page.$$eval(".card img, .drink .pic img, .cups img, .cats img", ims => ims.filter(i => Math.abs(i.getBoundingClientRect().width - i.getBoundingClientRect().height) > 2).length);
        check(!notSquare, `${tag} ${lang} ${p}: drink pictures are square (${notSquare} are not)`);
        const wrapped = await page.$$eval(".chip:not(.wide) span", ss => ss.filter(s => s.getBoundingClientRect().height > 60).length);
        const badTag = await page.$$eval(".chip .n", ns => ns.filter(n => n.getBoundingClientRect().height > 26).length);
        check(!badTag, `${tag} ${lang} ${p}: count badges are not stretched`);
        if (tag === "desktop" && name === "menu.html") check(await page.$$eval(".tabs-scroll .chip", cs => cs.every(c => { const r = c.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return c.contains(e); })), `${tag} ${lang} ${p}: every category button is visible`);
        if (tag === "desktop" && name === "menu.html") check(await page.$eval(".toolbar", e => e.offsetHeight) < 130, `${tag} ${lang} ${p}: the sticky bar stays small`);
        check(!wrapped, `${tag} ${lang} ${p}: option chips stay on one line`);
        const split = await page.$$eval(".mini-line > span:last-child, .sum-row > span:last-child, .price", ss => ss.filter(s => { const r = document.createRange(); r.selectNodeContents(s); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1; }).length); // count text lines, not box height (flex rows stretch boxes)
        check(!split, `${tag} ${lang} ${p}: prices never break across lines`);
        check(await page.isVisible("#chat-fab"), `${tag} ${lang} ${p}: chat button is there`);
        check(await page.evaluate(() => !!window.AdminAI) === (name === "admin.html"), `${tag} ${lang} ${p}: the admin AI exists on the admin page only`);
        check(!(await page.$(".nophoto")), `${tag} ${lang} ${p}: no item without a picture`);
        check(await page.evaluate(() => document.documentElement.lang) === lang, `${tag} ${lang} ${p}: <html lang> is ${lang}`);
        if (lang === "vi") check((await page.textContent("body")).includes(VI_WORD[name]), `${tag} vi ${p}: Vietnamese text shown`);
      }
    }
    // Links: every link on every page points to a page that exists.
    const links = new Set();
    for (const p of PAGES) { await page.goto(BASE + p); (await page.$$eval("a[href]", as => as.map(a => a.href))).forEach(h => links.add(h.split("#")[0])); }
    for (const l of links) {
      if (!l.startsWith(BASE)) continue;
      const f = decodeURIComponent(l.slice(BASE.length).split("?")[0]);
      check(fs.existsSync(path.join(ROOT, f)), `${tag} link target exists: ${f}`);
    }
    await page.context().close();
  }

  /* 2. Language choice is remembered between visits. */
  {
    const page = await newPage(browser, 1280, 860);
    await page.goto(BASE + "index.html");
    await page.click("#lang-btn");
    await page.goto(BASE + "menu.html");
    check(await page.evaluate(() => document.documentElement.lang) === "vi", "EN/VI choice remembered on the next page");
    await page.context().close();
  }

  /* 3. Full flow: drinks -> promo -> checkout -> admin -> status -> tracking. */
  const page = await newPage(browser, 1280, 860);
  await page.goto(BASE + "index.html");
  await shot(page, "1-home-desktop.png");

  await page.goto(BASE + "drink.html?id=classic-pearl-milk-tea");
  await page.click("label.chip:has(input[name=size][value=L])");
  await page.click("label.chip:has(input[name=sugar][value='50'])");
  await page.click("label.chip:has(input[name=top][value=egg-pudding])");
  await page.click("#plus");
  check((await page.textContent("#add")).includes(vnd(2 * (45000 + 8000 + 10000))), "drink page price: 2 × (45,000 + 8,000 L + 10,000 pudding)");
  await shot(page, "3-customise-desktop.png");
  await page.click("#add");
  await page.goto(BASE + "drink.html?id=mango-sunrise-smoothie");
  check(await page.isDisabled("input[name=ice][value=Hot]"), "smoothies cannot be hot");
  { const a = await page.locator("#add").boundingBox(), b = await page.locator("#chat-fab").boundingBox();
    check(b.y + b.height <= a.y || b.y >= a.y + a.height || b.x >= a.x + a.width, "desktop: the chat button does not cover \"Add to cart\""); }
  await page.click("#add");
  check((await page.textContent(".count")).trim() === "3", "cart badge shows 3 cups");

  // Expected numbers worked out here from the menu, not by the site's code.
  const sub = 2 * 63000 + 59000, disc = Math.floor(sub * 10 / 100), total = sub - disc;
  await page.goto(BASE + "cart.html");
  check((await page.textContent("#total")).trim() === vnd(sub), `cart total before promo = ${vnd(sub)}`);
  await page.fill("#promo", "NOTACODE"); await page.click("#pf button[type=submit]");
  check((await page.textContent("#promo-msg")).includes("NOTACODE"), "invalid promo code shows an error");
  await page.fill("#promo", "boba10"); await page.click("#pf button[type=submit]");
  await page.waitForSelector(".sum-row.discount");
  check((await page.textContent(".sum-row.discount")).includes(vnd(disc)), `BOBA10 discount = ${vnd(disc)}`);
  check((await page.textContent("#total")).trim() === vnd(total), `cart total after promo = ${vnd(total)}`);

  await page.click("#go");
  await page.click("#place");
  check(await page.isVisible("#name-e:not(:empty)") && await page.isVisible("#phone-e:not(:empty)"), "empty checkout shows field errors");
  await page.fill("#name", "Lan Test"); await page.fill("#phone", "0912345678");
  await page.selectOption("#slot", { index: 1 });
  await page.click("label.chip:has(input[name=payment][value=bank])");
  check(await page.isVisible(".qr svg"), "bank transfer shows the QR placeholder");
  check((await page.textContent("#total")).trim() === vnd(total), "checkout total matches the cart");
  check(await page.isVisible("#demo-note") && /do not enter your real/.test(await page.textContent("#demo-note")), "checkout asks for no real personal details");
  await page.click("#place");
  await page.waitForURL(/track\.html\?code=PL[2-9A-HJ-NP-Z]{8}&new=1/);
  const code = (await page.textContent("#code")).trim();
  check(/^PL[2-9A-HJ-NP-Z]{8}$/.test(code) && /\d/.test(code), `order confirmed with a random code ${code}`);
  check((await page.textContent("#status")).includes("Received"), "new order status is Received");
  check(!/Lan Test|0912345678/.test(await page.textContent("#result")), "the tracking page shows no name or phone");
  const customer = page; // this browser stays the customer; the admin works in another one, as on two devices

  // Admin, in another browser: wrong then right password.
  const adminPage = await newPage(browser, 1280, 860);
  let expected;
  { const page = adminPage;
  await page.goto(BASE + "admin.html");
  await page.fill("#u", "admin"); await page.fill("#p", "wrong-password"); await page.click("#lf button");
  await page.waitForSelector("#le:not(:empty)");
  check(await page.isVisible("#lf") && (await page.textContent("#le")).includes("Wrong"), "wrong password is refused");
  await page.fill("#u", "admin"); await page.fill("#p", ADMIN); await page.click("#lf button");
  await page.waitForSelector("#panel .orow");
  check(/Full admin/.test(await page.textContent("#role")) && !(await page.$("#read-only")), "the full admin password opens the admin page as full admin");
  await page.fill("#oq", code);
  const row = `[data-code="${code}"]`;
  check(await page.isVisible(row) && (await page.textContent(row)).includes("Lan Test") && (await page.textContent(row)).includes("0912345678"), "the order placed in the other browser is in the admin list, with the customer's details");
  await page.click(`${row} [data-next]`);
  await page.waitForSelector(`${row} .st-preparing`);
  await page.selectOption(`${row} select`, "ready");
  await page.waitForSelector(`${row} .st-ready`);
  check(true, "status changed: Received -> Preparing -> Ready");
  await page.fill("#oq", "");
  await page.click("label.chip:has(input[name=sf][value=ready])");
  check(await page.isVisible(row), "status filter 'Ready' shows the order");

  // Dashboard numbers vs. our own sum over the stored orders (last 30 days, Vietnam time, cancelled left out).
  await page.click("[data-tab=dash]");
  await page.waitForFunction(() => window.Chart && document.querySelector("#c-hour") && Chart.getChart(document.querySelector("#c-hour")));
  expected = await page.evaluate(async () => {
    const orders = await Store.listOrders();
    const vnNow = new Date(Date.now() + 7 * 3600e3);
    const start = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate() - 29)).toISOString().slice(0, 10);
    const keep = orders.filter(o => o.status !== "cancelled" && o.createdAt.slice(0, 10) >= start);
    const net = keep.reduce((s, o) => s + o.subtotal - o.discount, 0);
    return { net, n: keep.length, aov: Math.round(net / keep.length), cups: keep.reduce((s, o) => s + o.lines.reduce((a, l) => a + l.qty, 0), 0) };
  });
  check((await page.textContent("#k-sales")).trim() === vnd(expected.net), `dashboard net sales = ${vnd(expected.net)}`);
  check((await page.textContent("#k-orders")).trim() === expected.n.toLocaleString("en-US"), `dashboard orders = ${expected.n}`);
  check((await page.textContent("#k-aov")).trim() === vnd(expected.aov), `dashboard average order = ${vnd(expected.aov)}`);
  check((await page.textContent("#k-cups")).trim() === expected.cups.toLocaleString("en-US"), `dashboard cups = ${expected.cups}`);
  check(expected.n > 500, `dashboard shows the demo orders (${expected.n} in 30 days)`);
  await shot(page, "6-admin-dashboard-desktop.png", true);

  // Menu editor, promo manager, CSV.
  check((await page.textContent(".charts")).includes("Coffee") && await page.evaluate(() => !!Chart.getChart(document.querySelector("#c-cat"))), "dashboard shows cups by category, with the new categories");
  await page.click("[data-tab=menu]");
  await page.fill("#mq", "ca phe muoi");
  check(await page.$$eval(".mtable tbody tr", rs => rs.filter(r => !r.hidden).map(r => r.dataset.id).join()) === "salted-coffee", "admin menu search finds Cà phê muối without accents");
  await page.fill("#mq", "");
  const saved = async act => { await page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.remove(); }); await act(); await page.waitForSelector("#toast.show"); }; // as a person waits for "Saved"
  await page.fill("#p-thai-milk-tea", "50000"); await saved(() => page.click("[data-save=thai-milk-tea]"));
  await saved(() => page.click("input[data-vis=avocado-smoothie]"));
  await page.fill("#a-name", "Salted Caramel Milk Tea"); await page.fill("#a-price", "54000"); await page.setInputFiles("#a-photo", path.join(ROOT, "assets/photos/bac-xiu.jpg")); await page.click("#addf button");
  await page.waitForSelector('[data-id="salted-caramel-milk-tea"]');
  await page.click("[data-tab=promos]");
  await page.fill("#n-code", "teacher15"); await page.fill("#n-val", "15"); await page.click("#pf button");
  await page.waitForSelector("text=TEACHER15");
  await page.uncheck("#a-0"); await saved(() => page.click("[data-psave='0']")); // switch off BOBA10
  await page.click("[data-tab=data]");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exp")]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const csvRows = csv.trim().split(/\r\n/);
  const csvNet = csvRows.slice(1).map(r => r.split(",")).reduce((s, c) => s + (c[16] ? Number(c[16]) - Number(c[17]) : 0), 0);
  const allNet = await page.evaluate(async () => (await Store.listOrders()).reduce((s, o) => s + o.subtotal - o.discount, 0));
  check(csv.startsWith("﻿order_code") && csvRows.some(r => r.startsWith(code + ",") && r.includes("Lan Test")), `CSV export (${dl.suggestedFilename()}) has the new order`);
  check(csvNet === allNet, "CSV totals add up to the stored orders");
  }

  // The admin's changes reach the customer's browser through the database.
  { const page = customer;
  await page.goto(BASE + "menu.html"); await page.evaluate(() => Store.ready);
  const menuText = await page.textContent("#results");
  check(await page.$$eval(".card img", (ims, api) => ims.some(i => i.src.startsWith(api + "/api/photo/salted-caramel-milk-tea?v=") && i.naturalWidth === 400), API), "a drink added in admin shows its uploaded photo, served from the database");
  check(menuText.includes("50,000 ₫") && !menuText.includes("Creamy Avocado") && menuText.includes("Salted Caramel Milk Tea"), "menu edits made in the admin browser show on the customer's menu");
  await page.goto(BASE + "drink.html?id=thai-milk-tea"); await page.click("#add");
  await page.goto(BASE + "cart.html");
  await page.fill("#promo", "BOBA10"); await page.click("#pf button[type=submit]");
  check((await page.textContent("#promo-msg")).includes("not a valid"), "switched-off promo code is refused");
  await page.fill("#promo", "TEACHER15"); await page.click("#pf button[type=submit]");
  await page.waitForSelector(".sum-row.discount");
  check((await page.textContent(".sum-row.discount")).includes(vnd(7500)), "new promo code TEACHER15 gives 15% of 50,000");

  // Customer sees the status change made in admin.
  await page.goto(BASE + "track.html");
  check(!(await page.$("#server-note")), "no server notice while the server works");
  await page.fill("#c", code.toLowerCase()); await page.click("#tf button");
  await page.waitForSelector("#status");
  check((await page.textContent("#status")).includes("Ready"), "tracking by code shows Ready");
  await shot(page, "5-track-order-desktop.png", true);
  check(!/Lan Test|0912345678|12 Nguyen/.test(await page.textContent("#result")), "tracking by code shows no personal details");
  await page.fill("#c", "PL9999"); await page.click("#tf button");
  await page.waitForFunction(() => document.querySelector("#result").textContent.includes("couldn't find"));
  check(true, "unknown code shows a clear message");
  }

  // The data tab has only the export now, and the AI tab says plainly when it cannot be reached.
  { const page = adminPage;
  await page.goto(BASE + "admin.html#data");
  await page.waitForSelector("#exp");
  check(!(await page.$("#reset")) && (await page.$$("#panel button")).length === 1 && await page.evaluate(() => !Object.keys(Store).some(k => /reset/i.test(k))), "there is no reset button and no reset function");
  await page.click("[data-tab=ai]");
  await page.waitForSelector("#ai-log");
  check(/AI assistant/.test(await page.textContent("#ai-sub")) && /wrong/.test(await page.textContent("#ai-sub")) && /not sent/.test(await page.textContent("#ai-note")), "the AI tab says it is an AI, can be wrong, and what it sends");
  check(!/claude|anthropic/i.test(await page.textContent("#panel")), "the AI tab does not name the AI vendor");
  await page.click("[data-ask]"); await page.waitForFunction(() => document.querySelectorAll("#ai-log .msg").length === 3);
  check(/cannot be reached/.test(await page.textContent("#ai-log")), "with its server down, the AI tab says it cannot be reached");
  await page.click("#out");
  check(await page.isVisible("#lf"), "sign out returns to the login form");
  await page.goto(BASE + "admin.html"); check(await page.isVisible("#lf"), "after signing out, the admin page asks for the password again");
  check(!page.errors.length && !customer.errors.length, "no console errors during the flow " + page.errors.concat(customer.errors).join(" | "));
  await page.context().close(); await customer.context().close();
  }

  /* 3a. The read-only demo login, in a third browser: the same figures, no personal details, every control off. */
  {
    const p = await newPage(browser, 1280, 860), at = "read-only login: ";
    await p.goto(BASE + "admin.html");
    check((await p.textContent("#demo-login")).includes("demo") && (await p.textContent("#demo-login")).includes(DEMO), at + "the login page shows the demo login");
    await p.fill("#u", "demo"); await p.fill("#p", DEMO); await p.click("#lf button"); await p.waitForSelector("#panel .orow");
    check(/Read-only/.test(await p.textContent("#role")) && await p.isVisible("#read-only"), at + "the page says it is read-only");
    await p.fill("#oq", code); await p.waitForSelector(`[data-code="${code}"]`);
    const rowText = await p.textContent(`[data-code="${code}"]`), all = await p.textContent("#main");
    check(rowText.includes("details hidden") && !/Lan Test|0912345678/.test(all), at + "orders show without names or phone numbers");
    check(await p.$$eval("#panel button[data-next], #panel select[data-set]", els => els.length > 0 && els.every(e => e.disabled)), at + "status buttons are switched off");
    const tried = await p.evaluate(c => Store.updateStatus(c, "cancelled").then(() => "changed", e => e.reason), code);
    check(tried === "read_only", at + "the server refuses a change even when the page is bypassed: " + tried);
    const seen = await p.evaluate(async () => JSON.stringify(await Store.listOrders()));
    check(!/Lan Test|0912345678|12 Nguyen|"note":"[^"]/.test(seen) && /"hidden":true/.test(seen), at + "the orders it gets from the server carry no personal details");
    await p.click("[data-tab=dash]"); await p.waitForSelector("#k-sales");
    check((await p.textContent("#k-sales")).trim() === vnd(expected.net), at + "the dashboard shows the same net sales as the full admin's");
    await p.click("[data-tab=menu]"); await p.waitForSelector(".mtable");
    check(await p.$$eval(".mtable input, .mtable button", els => els.every(e => e.disabled)) && await p.isHidden("#addf"), at + "the menu editor is switched off");
    await p.click("[data-tab=promos]"); await p.waitForSelector("#panel table");
    check(await p.$$eval("#panel table input, #panel table button, #panel table select", els => els.every(e => e.disabled)) && await p.isHidden("#pf"), at + "the promo editor is switched off");
    await p.click("[data-tab=data]"); await p.waitForSelector("#exp");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#exp")]);
    const csvV = fs.readFileSync(await dl.path(), "utf8");
    check(csvV.includes(code) && !/Lan Test|0912345678/.test(csvV) && await p.isVisible("#exp-viewer"), at + "the CSV export has the orders without names or phones");
    check(!p.errors.length, at + "no console errors " + p.errors.join(" | "));
    await p.context().close();
  }

  // The admin's menu and promo changes above are in the shared database now. Undo them, so the next parts start from data/menu.js.
  L.sql(w.db, "DELETE FROM menu_edits; DELETE FROM added_items; DELETE FROM photos; UPDATE promos SET active = 1");
  await L.call(w, "/api/admin/promo", { code: "BOBA10", kind: "percent", value: 10 }, { token }); // a change makes the server read the database again
  check((await L.call(w, "/api/shop")).body.added.length === 0, "the test's menu changes are undone");

  /* 3b. Menu: filters, search with Vietnamese words, sorting, quick add. Cart: a drink taken off the menu is explained. */
  {
    const p = await newPage(browser, 1280, 860);
    await p.goto(BASE + "menu.html?cat=coffee");
    const prices = () => p.$$eval(".card .price", ps => ps.map(x => Number(x.textContent.replace(/\D/g, ""))));
    await p.selectOption("#sort", "low");
    const low = await prices();
    check(low.length === 8 && low.every((v, i) => !i || v >= low[i - 1]), "sort by price: low to high " + low);
    await p.goto(BASE + "menu.html"); await p.click("label.chip:has(input[value=nocaf])"); await p.click("label.chip:has(input[value=under50])");
    const want = await p.evaluate(() => PEARLIE_MENU.items.filter(i => i.caffeine === 0 && i.price < 50000).length);
    check((await p.$$(".card")).length === want && p.url().includes("f=nocaf,under50".replace(",", "%2C")), `filters: ${want} caffeine-free items under 50,000`);
    await p.reload(); check((await p.$$(".card")).length === want, "filters survive a reload");
    await p.goto(BASE + "menu.html"); await p.fill("#q", "tra dao");
    check((await p.textContent("#results")).includes("Peach Orange Lemongrass"), "search 'tra dao' finds the peach tea");
    await p.fill("#q", "zzzz"); await p.click("#show-all"); check((await p.$$(".card")).length === 57, "'clear search' brings all 57 items back");
    await p.click("[data-quick=egg-coffee]");
    check((await p.textContent(".count")).trim() === "1" && await p.evaluate(() => JSON.parse(localStorage.getItem("pearlie.cart.v1"))[0].ice) === "Hot", "quick add puts a hot egg coffee in the cart");
    await L.call(w, "/api/admin/item", { id: "egg-coffee", hidden: true }, { token });
    await p.goto(BASE + "cart.html"); await p.waitForSelector("#gone");
    check((await p.textContent("#main")).includes("Egg Coffee: no longer available"), "cart says why a drink was taken out (and is not blank)");
    await L.call(w, "/api/admin/item", { id: "egg-coffee", hidden: false }, { token });
    check(!p.errors.length, "no console errors on menu and cart extras " + p.errors.join(" | "));
    // A missing photo file becomes a text tile, not a broken image.
    await p.route("**/assets/photos/black-coffee.jpg", r => r.abort());
    await p.goto(BASE + "drink.html?id=black-coffee"); await p.waitForSelector(".pic .nophoto");
    check((await p.textContent(".pic .nophoto")).includes("Iced Black Coffee"), "missing photo shows a text tile with the name");
    await p.context().close();
  }

  /* 3c. Chat assistant, phone + desktop, English + Vietnamese; then an order of new items made through the chat. */
  const askIn = async (p, text) => {
    const n = (await p.$$(".msg.bot")).length;
    await p.fill("#chat-in", text); await p.click("#chat-form button");
    await p.waitForFunction(k => document.querySelectorAll(".msg.bot").length > k, n);
    return (await p.$$eval(".msg.bot", ms => ms[ms.length - 1].innerText));
  };
  const TALK = {
    en: { rec: "recommend something fruity without caffeine", add: "add 2 salted coffee and a large watermelon juice", added: "Added to your cart", order: "where is PL1500", unknown: "what is the capital of France", sorry: "did not understand", label: "not an AI" },
    vi: { rec: "gợi ý món trái cây không caffeine", add: "thêm 2 cà phê muối và 1 nước ép dưa hấu size L", added: "Đã thêm vào giỏ", order: "tra đơn PL1500", unknown: "thủ đô nước Pháp là gì", sorry: "chưa hiểu", label: "không phải AI" }
  };
  for (const [w, h, tag] of [[390, 844, "phone"], [1280, 860, "desktop"]]) for (const lang of ["en", "vi"]) {
    const p = await newPage(browser, w, h), T = TALK[lang], at = `chat ${tag} ${lang}: `;
    await p.goto(BASE + "index.html"); if (lang === "vi") await p.click("#lang-btn");
    await p.click("#chat-fab");
    check((await p.textContent("#chat-sub")).includes(T.label), at + "says it is not an AI");
    await askIn(p, T.rec);
    const ids = await p.$$eval(".chat-card a", as => as.map(a => new URL(a.href).searchParams.get("id")));
    check(ids.length === 3 && await p.evaluate(l => l.every(id => PEARLIE_MENU.items.find(i => i.id === id).caffeine === 0), ids), at + "recommends 3 caffeine-free drinks " + ids);
    check((await askIn(p, T.add)).includes(T.added) && (await p.textContent(".count")).trim() === "3", at + "adds 3 drinks to the cart");
    check((await askIn(p, T.order)).includes("PL1500"), at + "finds order PL1500");
    const sorry = await askIn(p, T.unknown), chips = (await p.$$(".cchip")).length;
    check(sorry.includes(T.sorry) && chips >= 4, at + "admits it does not understand and offers choices");
    await p.click(".cchip"); // the first choice works
    await p.waitForFunction(() => document.querySelectorAll(".msg.you").length === 5);
    const add = p.locator(".chat-card .btn").first(); await add.click();
    await p.waitForFunction(() => document.querySelector(".count").textContent.trim() === "4"); check(true, at + "the Add button on a suggestion works");
    check(await overflowX(p) <= 1, at + "no sideways scrolling");
    check(await p.evaluate(() => { const a = document.querySelector("#chat-panel"), r = a.getBoundingClientRect(), h = document.querySelector("#chat-x").getBoundingClientRect(), f = document.querySelector("#chat-note").getBoundingClientRect(); return a.scrollTop === 0 && h.top >= r.top && Math.abs(f.bottom - r.bottom) < 3; }), at + "title bar and close button stay in view after a long chat");
    if (tag === "desktop") {
      await askIn(p, lang === "vi" ? "hoàn tác" : "undo");
      check((await askIn(p, lang === "vi" ? "dùng mã WELCOME20" : "use WELCOME20")).includes("20,000 ₫"), at + "applies a promo code");
      await p.goto(BASE + "menu.html"); check(await p.isVisible("#chat-panel") && (await p.$$(".msg.you")).length > 5, at + "conversation stays open on the next page");
      await p.keyboard.press("Tab"); await p.focus("#chat-in"); await p.keyboard.press("Escape"); check(!(await p.isVisible("#chat-panel")), at + "Escape closes it");
      // Worked out by hand: 2 × 39,000 + (39,000 + 8,000 size L) = 125,000; minus 20,000; delivery 15,000 because 105,000 is under 150,000.
      await p.goto(BASE + "checkout.html"); await p.click("label.chip:has(input[name=mode][value=delivery])");
      check((await p.textContent("#total")).trim() === vnd(120000), at + "checkout total with promo and delivery = " + vnd(120000));
      await p.fill("#name", "Chat Test"); await p.fill("#phone", "0912345678"); await p.fill("#address", "12 Nguyen Hue, Ben Nghe, District 1"); await p.click("#place");
      await p.waitForURL(/track\.html\?code=PL\w{8}&new=1/);
      const c = (await p.textContent("#code")).trim();
      await p.goto(BASE + "admin.html"); await p.fill("#u", "admin"); await p.fill("#p", ADMIN); await p.click("#lf button");
      await p.waitForSelector("#panel .orow"); await p.fill("#oq", c);
      const row = await p.textContent(`[data-code="${c}"]`);
      check(row.includes(lang === "vi" ? "Cà phê muối" : "Salted Cream Coffee") && row.includes(lang === "vi" ? "Nước ép dưa hấu" : "Watermelon Juice") && row.includes(vnd(120000)), at + "admin shows the order of new items with the same total");
    }
    check(!p.errors.length, at + "no console errors " + p.errors.join(" | "));
    await p.context().close();
  }

  /* 4. Text a visitor types is shown as text, never run: promo code field, a customer name in the CSV, the order list. */
  {
    const p = await newPage(browser, 1280, 860), evil = '<img src=x onerror="window.hacked=1">';
    await p.goto(BASE + "drink.html?id=thai-milk-tea"); await p.click("#add");
    await p.goto(BASE + "cart.html"); await p.evaluate(() => Store.ready); await p.fill("#promo", "<i>hi</i>"); await p.click("#pf button[type=submit]"); // the field takes 15 characters
    await p.waitForSelector("#promo-msg .error");
    check((await p.textContent("#promo-msg")).includes("<I>HI</I>") && !(await p.$("#promo-msg i")), "a typed promo code is shown as text, not run");
    await p.goto(BASE + "checkout.html");
    await p.fill("#name", '=HYPERLINK("x")' + evil); await p.fill("#phone", "0912345678"); await p.selectOption("#slot", { index: 1 }); await p.fill("#note", evil); await p.click("#place");
    await p.waitForURL(/track\.html/); check(!(await p.$("#result img")) && !(await p.evaluate(() => window.hacked)), "a name and note with HTML are shown as text on the order page");
    await p.goto(BASE + "admin.html"); await p.fill("#u", "admin"); await p.fill("#p", ADMIN); await p.click("#lf button"); await p.waitForSelector("#panel .orow");
    check(!(await p.$("#panel .orow img")) && !(await p.evaluate(() => window.hacked)), "the admin order list shows names as text");
    await p.click("[data-tab=data]");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#exp")]);
    const row = fs.readFileSync(await dl.path(), "utf8").split("\r\n").find(r => r.includes("HYPERLINK"));
    check(row && row.includes(`"'=HYPERLINK(`), "CSV: a name that looks like a formula is not run by Excel " + row);
    const drawn = await p.click("[data-tab=dash]").then(() => p.waitForFunction(() => window.Chart && Chart.getChart(document.querySelector("#c-day")), null, { timeout: 10000 })).then(() => true, () => false);
    check(drawn, "charts draw with the copy of Chart.js shipped with the site");
    check(!p.errors.length, "no console errors in the unsafe-text checks " + p.errors.join(" | "));
    await p.context().close();
  }

  /* 5. Phone screenshots. */
  const phone = await newPage(browser, 390, 844);
  await phone.goto(BASE + "menu.html?cat=fruit-tea");
  await shot(phone, "2-menu-phone.png");
  await phone.goto(BASE + "drink.html?id=strawberry-jasmine");
  const [a, b] = [await phone.locator("#add").boundingBox(), await phone.locator("#chat-fab").boundingBox()];
  check(b.y + b.height <= a.y || b.y >= a.y + a.height || b.x >= a.x + a.width, "phone: the chat button does not cover \"Add to cart\"");
  await phone.click("#add");
  await phone.goto(BASE + "drink.html?id=taro-cloud-milk-tea"); await phone.click("#add");
  await phone.goto(BASE + "cart.html");
  await phone.fill("#promo", "BOBA10"); await phone.click("#pf button[type=submit]");
  await phone.waitForSelector(".sum-row.discount");
  await shot(phone, "4-cart-phone.png", true);
  check(!phone.errors.length, "no console errors on phone flow " + phone.errors.join(" | "));
  await phone.context().close();

  /* 6. The server's rules, called directly, as any program on the internet could. */
  {
    const at = "server: ", line = { id: "classic-pearl-milk-tea", size: "M", sugar: 100, ice: "100%", toppings: [], qty: 1, note: "" };
    const good = { name: "Rule Test", phone: "0912345678", mode: "delivery", address: "12 Nguyen Hue, District 1", payment: "cash", note: "", promo: "", lines: [line], expect: 60000 }; // 45,000 + 15,000 delivery, from data/menu.js
    let r = await L.call(w, "/api/order", Object.assign({}, good, { subtotal: 1, total: 1, discount: 999999, deliveryFee: 0, code: "PL0001", status: "done", createdAt: "2020-01-01T00:00:00", lines: [Object.assign({ unit: 1, price: 1 }, line)] }));
    check(r.status === 201 && r.body.order.total === 60000 && r.body.order.subtotal === 45000 && r.body.order.lines[0].unit === 45000 && r.body.order.status === "new" && r.body.order.code !== "PL0001", at + "prices, code and status sent by a browser are ignored " + JSON.stringify(r.body).slice(0, 160));
    check(!/Rule Test|0912345678|Nguyen/.test(JSON.stringify(r.body)), at + "the answer to an order repeats no personal details");
    const placed = r.body.order.code;
    for (const [what, b, status, reason] of [
      ["a total that does not match", { expect: 1000 }, 409, "changed"], ["a drink not on the menu", { lines: [Object.assign({}, line, { id: "free-gold" })] }, 409, "changed"],
      ["a drink as a topping", { lines: [Object.assign({}, line, { toppings: ["cappuccino"] })] }, 409, "changed"], ["1000 cups", { lines: [Object.assign({}, line, { qty: 1000 })] }, 409, "changed"],
      ["a hot smoothie", { lines: [Object.assign({}, line, { id: "mango-sunrise-smoothie", ice: "Hot" })] }, 409, "changed"], ["a made-up promo code", { promo: "FREE100" }, 409, "changed"],
      ["no name", { name: "" }, 400, "invalid"], ["a wrong phone number", { phone: "123" }, 400, "invalid"], ["a 61-character name", { name: "x".repeat(61) }, 400, "bad_request"],
      ["a 201-character address", { address: "x".repeat(201) }, 400, "bad_request"], ["21 lines", { lines: Array(21).fill(line) }, 400, "bad_request"], ["lines that are not a list", { lines: "x" }, 400, "bad_request"],
      ["a pickup time that was never offered", { mode: "pickup", address: "", slot: "2020-01-01T09:00:00", expect: 45000 }, 400, "invalid"], ["no total", { expect: undefined }, 400, "bad_request"]
    ]) { r = await L.call(w, "/api/order", Object.assign({}, good, b)); check(r.status === status && r.body.reason === reason, `${at}refuses ${what} (${r.status} ${r.body && r.body.reason})`); }
    r = await L.call(w, "/api/order", JSON.stringify(Object.assign({}, good, { note: "x".repeat(13000) }))); check(r.status === 413, at + "refuses a huge order (" + r.status + ")");
    // Tracking: random codes, nothing personal.
    r = await L.call(w, "/api/order/" + placed); const keys = Object.keys(r.body.order || {});
    check(r.status === 200 && !keys.some(k => ["name", "phone", "address", "note", "slot"].includes(k)) && !r.body.order.lines.some(l => "note" in l), at + "the tracking answer has no personal details: " + keys);
    r = await L.call(w, "/api/order/" + placed.toLowerCase()); check(r.status === 200, at + "a code typed in small letters is found");
    r = await L.call(w, "/api/order/PL2AB3CD4E"); check(r.status === 404 && r.body.reason === "not_found", at + "an unknown code is not found");
    // Roles and sessions. A session is signed with SESSION_SECRET: changing its role or date breaks it.
    const viewer = await L.login(w, "demo", DEMO), adminT = await L.login(w, "ADMIN ", ADMIN);
    check(viewer && adminT && !(await L.login(w, "demo", ADMIN)) && !(await L.login(w, "admin", DEMO)) && !(await L.login(w, "admin", ADMIN + " ")), at + "each password opens only its own account");
    r = await L.call(w, "/api/admin/orders", undefined, { token: viewer });
    const vt = JSON.stringify(r.body.orders);
    check(r.body.role === "viewer" && r.body.orders.length > 687 && !/Rule Test|Lan Test|0912345678|Linh|0900000|Sample address/.test(vt), at + "the read-only login gets the orders without any personal details");
    r = await L.call(w, "/api/admin/orders", undefined, { token: adminT }); check(r.body.role === "admin" && /Rule Test/.test(JSON.stringify(r.body.orders)), at + "the full admin gets the customers' details");
    for (const [route, b] of [["/api/admin/status", { code: placed, status: "cancelled" }], ["/api/admin/item", { id: "cappuccino", price: 1000 }], ["/api/admin/add-item", { name: "Hack Tea", category: "milk-tea", price: 1000 }], ["/api/admin/promo", { code: "FREE90", kind: "percent", value: 90 }]]) {
      r = await L.call(w, route, b, { token: viewer }); check(r.status === 403 && r.body.reason === "read_only", `${at}the read-only login cannot use ${route}`);
      r = await L.call(w, route, b); check(r.status === 401 && r.body.reason === "session", `${at}${route} needs a session`);
    }
    const [body, sig] = viewer.split("."), forged = Buffer.from(Buffer.from(body, "base64url").toString().replace('"viewer"', '"admin"')).toString("base64url") + "." + sig;
    const sign = (o, secret) => { const b = Buffer.from(JSON.stringify(o)).toString("base64url"); return b + "." + crypto.createHmac("sha256", secret).update(b).digest("base64url"); };
    for (const [what, t] of [["a session changed to admin", forged], ["a session signed with another secret", sign({ r: "admin", u: Date.now() + 3600000, n: "x" }, "another-secret-0123456789-abcdefghijk")],
      ["an expired session", sign({ r: "admin", u: Date.now() - 1000, n: "x" }, L.TEST.session)], ["a session for 30 days", sign({ r: "admin", u: Date.now() + 30 * 864e5, n: "x" }, L.TEST.session)], ["rubbish", "abc.def"]]) {
      r = await L.call(w, "/api/admin/orders", undefined, { token: t }); check(r.status === 401, `${at}${what} is refused (${r.status})`); }
    check((await L.call(w, "/api/admin/orders", undefined, { token: sign({ r: "admin", u: Date.now() + 3600000, n: "x" }, L.TEST.session) })).status === 200, at + "a correctly signed session works (so the refusals above are real)");
    // Photos and caps.
    r = await L.call(w, "/api/admin/item", { id: "cappuccino", photo: "data:image/jpeg;base64," + Buffer.from("<svg onload=alert(1)>".repeat(10)).toString("base64") }, { token: adminT }); check(r.status === 400 && r.body.reason === "photo_bad", at + "a file that is not a JPEG is refused as a photo");
    r = await L.call(w, "/api/admin/item", { id: "cappuccino", photo: "data:image/jpeg;base64," + Buffer.alloc(200000, 0xff).toString("base64") }, { token: adminT }); check(r.status === 413, at + "a photo over 150 KB is refused (" + r.status + ")");
    r = await L.call(w, "/api/admin/item", { id: "cappuccino", price: 999 }, { token: adminT }); check(r.status === 400, at + "a price under 1,000 dong is refused");
    r = await L.call(w, "/api/admin/item", { id: "../etc", price: 50000 }, { token: adminT }); check(r.status === 404, at + "an unknown item is refused");
    // Where pages may call from.
    r = await L.call(w, "/api/shop", undefined, { origin: "https://evil.example" }); check(r.status === 403 && r.cors === null, at + "another website may not read the shop data");
    r = await L.call(w, "/api/order", good, { origin: null }); check(r.status === 403, at + "a call without a website is refused");
    r = await L.call(w, "/api/admin/orders", null, { method: "OPTIONS" }); check(r.status === 204 && /Authorization/.test(r.allow) && r.cors === "http://localhost:8123", at + "the site may send its session header");
    const small = fs.readdirSync(path.join(ROOT, "assets/photos")).filter(f => f.endsWith(".jpg")).map(f => path.join(ROOT, "assets/photos", f)).sort((x, y) => fs.statSync(x).size - fs.statSync(y).size)[0];
    r = await L.call(w, "/api/admin/item", { id: "cappuccino", photo: "data:image/jpeg;base64," + fs.readFileSync(small).toString("base64") }, { token: adminT }); check(r.status === 200, at + "a small JPEG is accepted as a photo");
    r = await L.call(w, "/api/photo/cappuccino", undefined, { origin: null }); check(r.status === 200 && r.headers.get("content-type") === "image/jpeg" && /immutable/.test(r.headers.get("cache-control")), at + "photos are served as JPEG and cached");

    // The limits of worker/wrangler.jsonc, on a second Worker. All calls come from one address, as one visitor would.
    strict = await L.worker(8702, { ALLOWED_ORIGINS: "http://localhost:8123", ORDERS_ALL_PER_DAY: 3, AI_ON: "no", ADMIN_AI_ON: "no" });
    const S = strict, codes = [];
    for (let i = 1; i <= 6; i++) { r = await L.call(S, "/api/order", good); codes.push([r.status, r.body.reason]); }
    check(JSON.stringify(codes) === JSON.stringify([[201, undefined], [201, undefined], [201, undefined], [503, "shop_day"], [503, "shop_day"], [429, "visitor_minute"]]), at + "orders: 3 a day for the whole shop here, 5 a minute per visitor " + JSON.stringify(codes));
    let looks = 0; for (let i = 0; i < 21; i++) { r = await L.call(S, "/api/order/PL1500"); if (r.status === 200) looks++; }
    check(looks === 20 && r.status === 429, at + `order look-ups: 20 a minute per visitor (${looks} answered)`);
    const tries = []; for (let i = 0; i < 5; i++) tries.push((await L.call(S, "/api/login", { user: "admin", pass: "guess" + i })).status);
    r = await L.call(S, "/api/login", { user: "admin", pass: ADMIN });
    check(tries.every(x => x === 401) && r.status === 429 && !r.body.token, at + "after 5 wrong passwords in a minute, even the right one is not checked " + tries + " " + r.status);

    for (let i = 0; i < 20; i++) await L.call(S, "/api/admin/add-item", { name: "Extra Tea " + i, category: "milk-tea", price: 40000 }, { token: adminT });
    r = await L.call(S, "/api/admin/add-item", { name: "One Too Many", category: "milk-tea", price: 40000 }, { token: adminT }); check(r.status === 409 && r.body.reason === "full_items" && r.body.max === 20, at + "at most 20 added drinks");
    for (let i = 0; i < 28; i++) await L.call(S, "/api/admin/promo", { code: "EXTRA" + i, kind: "fixed", value: 1000 }, { token: adminT });
    r = await L.call(S, "/api/admin/promo", { code: "ONEMORE", kind: "fixed", value: 1000 }, { token: adminT }); check(r.status === 409 && r.body.reason === "full_promos", at + "at most 30 promo codes");
    r = await L.call(S, "/api/admin/promo", { code: "EXTRA1", kind: "fixed", value: 2000 }, { token: adminT }); check(r.status === 200, at + "an existing code can still be changed when the list is full");
    // The daily housekeeping: personal details go after 7 days, visitors' orders after 30, demo dates move forward.
    const old = (d, c) => `INSERT INTO orders (code, created_at, status, demo, mode, payment, subtotal, discount, delivery_fee, total, lines, name, phone, address, note) VALUES ('${c}', strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours', '-${d} days'), 'done', 0, 'delivery', 'cash', 1000, 0, 0, 1000, '[{"id":"cappuccino","size":"M","sugar":100,"ice":"Hot","toppings":[],"qty":1,"unit":1000,"note":"call Old"}]', 'Old Name', '0912000000', 'Old Street 1', 'Old note')`;
    L.sql(S.db, old(8, "PLOLD8D2YS") + "; " + old(31, "PLOLD31DYS") + "; " + old(2, "PLNEW2DYS2") + "; UPDATE orders SET created_at = strftime('%Y-%m-%dT%H:%M:%S', created_at, '-3 days') WHERE demo = 1; UPDATE meta SET value = CAST(value AS INTEGER) - 3 WHERE key = 'demo_shift'");
    r = await L.call(S, "/__scheduled?cron=5+17+*+*+*", undefined, { origin: null }); check(r.status === 200, at + "the daily housekeeping runs");
    const rows = Object.fromEntries(L.sql(S.db, "SELECT code, name, phone, address, note, lines FROM orders WHERE code LIKE 'PLOLD%' OR code LIKE 'PLNEW%'").map(x => [x.code, x]));
    check(!rows.PLOLD31DYS && rows.PLOLD8D2YS && !rows.PLOLD8D2YS.name && !rows.PLOLD8D2YS.phone && !rows.PLOLD8D2YS.address && !rows.PLOLD8D2YS.note && !/Old/.test(rows.PLOLD8D2YS.lines) && rows.PLNEW2DYS2.name === "Old Name",
      at + "after 7 days the personal details are erased, after 30 days the order is deleted, newer orders keep theirs " + JSON.stringify(rows).slice(0, 200));
    const newest = L.sql(S.db, "SELECT MAX(created_at) AS t FROM orders WHERE demo = 1")[0].t, vnNow = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19);
    check(newest <= vnNow && newest > new Date(Date.now() + 7 * 3600e3 - 864e5).toISOString().slice(0, 19), at + "the demo orders moved forward again, so the newest is less than a day old: " + newest);
    r = await L.call(S, "/health", undefined, { origin: null }); check(r.body.db === true, at + "/health says the database answers");
    // Wrong passwords from everyone together: 30 a minute (one connection can use several addresses, a guesser many). Tested on
    // the first Worker, whose limit per address is 500, so only this cap can stop it. Right passwords do not count towards it.
    if (new Date().getSeconds() > 40) await L.sleep((61 - new Date().getSeconds()) * 1000); // the limits count per clock minute
    const ok35 = []; for (let i = 0; i < 35; i++) ok35.push((await L.call(w, "/api/login", { user: "demo", pass: DEMO })).status);
    const wrong = []; for (let i = 0; i < 31; i++) wrong.push((await L.call(w, "/api/login", { user: "admin", pass: "spread" + i })).status);
    r = await L.call(w, "/api/login", { user: "demo", pass: DEMO });
    check(ok35.every(x => x === 200) && wrong.slice(0, 30).every(x => x === 401) && wrong[30] === 429 && r.status === 429,
      at + "35 right sign-ins pass; after 30 wrong passwords in a minute, sign-in pauses for everyone " + wrong.slice(-2) + " " + r.status);
  }

  /* 7. Without the server: opened by double-click, server unreachable, database over its daily limit. */
  {
    const p = await newPage(browser, 1280, 860, "http://127.0.0.1:8709"), at = "server down: "; // nothing listens there
    await p.goto(BASE + "menu.html"); await p.waitForSelector("#server-note");
    check(/cannot be reached/.test(await p.textContent("#server-note")) && (await p.$$(".card")).length === 57, at + "the menu still works and the page says the server cannot be reached");
    await p.goto(BASE + "track.html?code=PL1500"); await p.waitForSelector("#result .alert");
    check(/cannot be reached/.test(await p.textContent("#result")), at + "tracking says the server cannot be reached");
    await p.evaluate(() => localStorage.setItem("pearlie.cart.v1", JSON.stringify([{ id: "thai-milk-tea", size: "M", sugar: 100, ice: "100%", toppings: [], qty: 1, note: "" }])));
    await p.goto(BASE + "checkout.html"); await p.fill("#name", "Down Test"); await p.fill("#phone", "0912345678"); await p.selectOption("#slot", { index: 1 }); await p.click("#place");
    await p.waitForFunction(() => document.querySelector("#form-err").textContent.length > 0);
    check(/cannot be reached/.test(await p.textContent("#form-err")) && p.url().includes("checkout.html"), at + "checkout says the order could not be sent, and keeps the form");
    await p.context().close();
    const q = await newPage(browser, 1280, 860);
    await q.route(API + "/api/shop", r => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, reason: "db_limit", retry: 3600 }), headers: { "Access-Control-Allow-Origin": "http://localhost:8123" } }));
    await q.goto(BASE + "index.html"); await q.waitForSelector("#server-note");
    check(/free daily limit/.test(await q.textContent("#server-note")) && /07:00/.test(await q.textContent("#server-note")), "database limit: the page says the free daily limit is used up and when it comes back");
    await q.context().close();
    const f = await newPage(browser, 1280, 860, "http://127.0.0.1:8709");
    await f.goto(FILE + "menu.html"); await f.waitForSelector(".card");
    check(/Opened from this computer/.test(await f.textContent("#server-note")) && (await f.$$(".card")).length === 57 && !f.errors.length, "double-click: the menu works and the page says ordering needs the published site " + f.errors.join(" | "));
    await f.goto(FILE + "admin.html"); await f.fill("#u", "admin"); await f.fill("#p", "x"); await f.click("#lf button"); await f.waitForSelector("#le:not(:empty)");
    check(/published website/.test(await f.textContent("#le")), "double-click: the admin page says it needs the published site");
    await f.context().close();
  }
  await browser.close();

  console.log(results.filter(r => r.startsWith("FAIL")).join("\n"));
  console.log(`\n${results.length - fails}/${results.length} checks passed against ${BASE} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  L.cleanup(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); L.cleanup(); process.exit(1); });
