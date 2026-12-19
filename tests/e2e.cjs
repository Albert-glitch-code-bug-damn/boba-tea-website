/* Browser test with Playwright. Opens the site from disk (file://) by default, or from a URL:
     node tests/e2e.cjs                         (double-click mode)
     node tests/e2e.cjs http://localhost:8000/  (like GitHub Pages)
   Needs Playwright: see docs/maintenance-v1.md, "Checks". Uses Playwright's own browser, or the installed Chrome or Edge.
   Saves the screenshots to docs/screenshots/. */
const path = require("path"), fs = require("fs"), { pathToFileURL } = require("url");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const BASE = (process.argv[2] || pathToFileURL(ROOT).href + "/").replace(/\/?$/, "/");
const SHOTS = path.join(ROOT, "docs", "screenshots");
const PAGES = ["index.html", "menu.html", "drink.html?id=taro-cloud-milk-tea", "drink.html?id=egg-coffee", "cart.html", "checkout.html", "track.html?code=PL1500", "admin.html", "credits.html"];
const VI_WORD = { "index.html": "Đặt ngay", "menu.html": "Thực đơn", "drink.html": "Kích cỡ", "cart.html": "Giỏ hàng", "checkout.html": "Thanh toán",
                  "track.html": "Tra cứu đơn hàng", "admin.html": "Đăng nhập", "credits.html": "Nguồn ảnh" };
const vnd = n => n.toLocaleString("en-US") + " ₫";
let fails = 0;
const results = [];
const check = (cond, msg) => { results.push((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };

async function newPage(browser, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 600 ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript(() => { window.PEARLIE_AI = { on: false }; }); // here the rule-based assistant is tested; the AI has its own test, tests/ai.cjs
  const page = await ctx.newPage();
  page.errors = [];
  page.on("console", m => { if (m.type() === "error") page.errors.push(m.text()); });
  page.on("pageerror", e => page.errors.push(String(e)));
  // ERR_ABORTED only means the test left the page before a font finished downloading.
  page.on("requestfailed", r => { if (!/ERR_ABORTED/.test(r.failure().errorText)) page.errors.push("request failed: " + r.failure().errorText + " " + r.url().slice(0, 120)); });
  page.on("response", r => { if (r.status() >= 400) page.errors.push(r.status() + " " + r.url().slice(0, 120)); });
  // Every script comes from the site itself: a script from another server could read and change everything on the page.
  page.on("request", r => { if (r.resourceType() === "script" && !r.url().startsWith(BASE)) page.errors.push("script from another server: " + r.url().slice(0, 120)); });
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

(async () => {
  const t0 = Date.now();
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
        await page.goto(BASE + p); await page.waitForLoadState("load");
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
  await page.click("#place");
  await page.waitForURL(/track\.html\?code=PL\d+&new=1/);
  const code = (await page.textContent("#code")).trim();
  check(/^PL\d{4}$/.test(code), `order confirmed with code ${code}`);
  check((await page.textContent("#status")).includes("Received"), "new order status is Received");

  // Admin: wrong then right password.
  await page.goto(BASE + "admin.html");
  await page.fill("#u", "admin"); await page.fill("#p", "wrong-password"); await page.click("#lf button");
  await page.waitForSelector("#le:not(:empty)");
  check(await page.isVisible("#lf") && (await page.textContent("#le")).includes("Wrong"), "wrong password is refused");
  await page.fill("#u", "admin"); await page.fill("#p", "Pearlie-Admin-2026"); await page.click("#lf button");
  await page.waitForSelector("#panel .orow");
  check(true, "right password opens the admin page");
  await page.fill("#oq", code);
  const row = `[data-code="${code}"]`;
  check(await page.isVisible(row), "new order appears in the admin order list");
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
  const expected = await page.evaluate(() => {
    const orders = JSON.parse(localStorage.getItem("pearlie.orders.v1"));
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
  await page.fill("#p-thai-milk-tea", "50000"); await page.click("[data-save=thai-milk-tea]");
  await page.click("input[data-vis=avocado-smoothie]");
  await page.fill("#a-name", "Salted Caramel Milk Tea"); await page.fill("#a-price", "54000"); await page.setInputFiles("#a-photo", path.join(ROOT, "assets/photos/bac-xiu.jpg")); await page.click("#addf button");
  await page.waitForSelector('[data-id="salted-caramel-milk-tea"]');
  await page.click("[data-tab=promos]");
  await page.fill("#n-code", "teacher15"); await page.fill("#n-val", "15"); await page.click("#pf button");
  await page.waitForSelector("text=TEACHER15");
  await page.uncheck("#a-0"); await page.click("[data-psave='0']"); // switch off BOBA10
  await page.click("[data-tab=data]");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exp")]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const csvRows = csv.trim().split(/\r\n/);
  const csvNet = csvRows.slice(1).map(r => r.split(",")).reduce((s, c) => s + (c[16] ? Number(c[16]) - Number(c[17]) : 0), 0);
  const allNet = await page.evaluate(() => JSON.parse(localStorage.getItem("pearlie.orders.v1")).reduce((s, o) => s + o.subtotal - o.discount, 0));
  check(csv.startsWith("﻿order_code") && csvRows.some(r => r.startsWith(code + ",")), `CSV export (${dl.suggestedFilename()}) has the new order`);
  check(csvNet === allNet, "CSV totals add up to the stored orders");

  await page.goto(BASE + "menu.html");
  const menuText = await page.textContent("#results");
  check(await page.$$eval(".card img", ims => ims.some(i => i.src.startsWith("data:image/jpeg"))), "a drink added in admin shows its uploaded photo");
  check(menuText.includes("50,000 ₫") && !menuText.includes("Creamy Avocado") && menuText.includes("Salted Caramel Milk Tea"), "menu edits show on the customer menu");
  await page.goto(BASE + "drink.html?id=thai-milk-tea"); await page.click("#add");
  await page.goto(BASE + "cart.html");
  await page.fill("#promo", "BOBA10"); await page.click("#pf button[type=submit]");
  check((await page.textContent("#promo-msg")).includes("not a valid"), "switched-off promo code is refused");
  await page.fill("#promo", "TEACHER15"); await page.click("#pf button[type=submit]");
  await page.waitForSelector(".sum-row.discount");
  check((await page.textContent(".sum-row.discount")).includes(vnd(7500)), "new promo code TEACHER15 gives 15% of 50,000");

  // Customer sees the status change made in admin.
  await page.goto(BASE + "track.html");
  await page.fill("#c", code.toLowerCase()); await page.click("#tf button");
  await page.waitForSelector("#status");
  check((await page.textContent("#status")).includes("Ready"), "tracking by code shows Ready");
  await shot(page, "5-track-order-desktop.png", true);
  await page.fill("#c", "PL9999"); await page.click("#tf button");
  check((await page.textContent("#result")).includes("couldn't find"), "unknown code shows a clear message");

  // The data tab has only the export now, and the AI tab answers only on the published site.
  await page.goto(BASE + "admin.html#data");
  await page.waitForSelector("#exp");
  check(!(await page.$("#reset")) && (await page.$$("#panel button")).length === 1 && await page.evaluate(() => !Object.keys(Store).some(k => /reset/i.test(k))), "there is no reset button and no reset function");
  await page.click("[data-tab=ai]");
  await page.waitForSelector("#ai-log");
  check(/AI assistant/.test(await page.textContent("#ai-sub")) && /wrong/.test(await page.textContent("#ai-sub")) && /not sent/.test(await page.textContent("#ai-note")), "the AI tab says it is an AI, can be wrong, and what it sends");
  check(!/claude|anthropic/i.test(await page.textContent("#panel")), "the AI tab does not name the AI vendor");
  await page.click("[data-ask]"); await page.waitForFunction(() => document.querySelectorAll("#ai-log .msg").length === 3);
  check(/only on the published website/.test(await page.textContent("#ai-log")), "opened from disk, the AI tab says it works only on the published site");
  await page.click("#out");
  check(await page.isVisible("#lf"), "sign out returns to the login form");
  check(!page.errors.length, "no console errors during the flow " + page.errors.join(" | "));
  await page.context().close();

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
    await p.evaluate(() => localStorage.setItem("pearlie.menuEdits.v1", JSON.stringify({ items: { "egg-coffee": { hidden: true } }, added: [] })));
    await p.goto(BASE + "cart.html");
    check((await p.textContent("#main")).includes("Egg Coffee: no longer available"), "cart says why a drink was taken out (and is not blank)");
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
      await p.waitForURL(/track\.html\?code=PL\d+&new=1/);
      const c = (await p.textContent("#code")).trim();
      await p.goto(BASE + "admin.html"); await p.fill("#u", "admin"); await p.fill("#p", "Pearlie-Admin-2026"); await p.click("#lf button");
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
    await p.goto(BASE + "cart.html"); await p.fill("#promo", "<i>hi</i>"); await p.click("#pf button[type=submit]"); // the field takes 15 characters
    await p.waitForSelector("#promo-msg .error");
    check((await p.textContent("#promo-msg")).includes("<I>HI</I>") && !(await p.$("#promo-msg i")), "a typed promo code is shown as text, not run");
    await p.goto(BASE + "checkout.html");
    await p.fill("#name", '=HYPERLINK("http://evil.example","x")' + evil); await p.fill("#phone", "0912345678"); await p.selectOption("#slot", { index: 1 }); await p.fill("#note", evil); await p.click("#place");
    await p.waitForURL(/track\.html/); check(!(await p.$("#result img")) && !(await p.evaluate(() => window.hacked)), "a name and note with HTML are shown as text on the order page");
    await p.goto(BASE + "admin.html"); await p.fill("#u", "admin"); await p.fill("#p", "Pearlie-Admin-2026"); await p.click("#lf button"); await p.waitForSelector("#panel .orow");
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
  await browser.close();

  console.log(results.filter(r => r.startsWith("FAIL")).join("\n"));
  console.log(`\n${results.length - fails}/${results.length} checks passed against ${BASE} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
