/* Fast checks with no browser: node tests/check.cjs
   Each rule here guards against a flaw found while building the site, so it cannot come back. */
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("FAIL", msg); } };

// Load the site's own scripts into a sandbox, like a browser would.
const sandbox = { window: {}, console, TextEncoder, URLSearchParams };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ["js/i18n.js", "data/menu.js", "data/demo-orders.js", "js/core.js"]) vm.runInContext(read(f), sandbox, { filename: f });
const { I18N, Core, PEARLIE_MENU: menu, PEARLIE_DEMO_ORDERS: demo } = sandbox;

const html = fs.readdirSync(ROOT).filter(f => f.endsWith(".html"));
const js = [];
(function walk(d) { for (const f of fs.readdirSync(path.join(ROOT, d))) { const p = path.join(d, f); if (fs.statSync(path.join(ROOT, p)).isDirectory()) walk(p); else if (f.endsWith(".js") && !p.includes("vendor")) js.push(p); } })("js");

// 1. Opening by double-click (file://) blocks fetch() and ES modules: never use them. The only calls to a server are the two AI
//    assistants and js/store.js (the shop's database), and each of them is skipped on file://.
const CALLERS = { "js/chatbot.js": /\bfetch\(AI\.url,/, "js/pages/admin-ai.js": /\bfetch\(AI\.url,/, "js/store.js": /\bfetch\(API\.url \+ path,/ };
for (const f of [...html, ...js]) {
  const s = read(f), allowed = CALLERS[f.replace(/\\/g, "/")];
  ok(!/\bfetch\(/.test(allowed ? s.replace(new RegExp(allowed.source, "g"), "") : s), `${f}: fetch() does not work on file:// (only the AI assistants and js/store.js may call a server, and they skip it there)`);
  if (allowed) ok(/const web = [^\n]*https\?:/.test(s), `${f}: must skip its server calls when opened by double-click`);
  ok(!/type=["']module["']|^\s*import\s/m.test(s), `${f}: ES modules do not work on file://`);
}
// 2. Only js/store.js may touch saved data, in the browser or in the database (so the pages never need to know where it lives).
for (const f of js) if (!f.endsWith("store.js") && !f.endsWith("i18n.js")) ok(!/localStorage|sessionStorage|indexedDB|\/api\//.test(read(f)), `${f}: storage or database access outside js/store.js`);
// 3. Every local file an HTML page or the menu points to exists.
for (const f of html) for (const m of read(f).matchAll(/(?:src|href)="([^"#?]+)"/g)) {
  if (/^(https?:|mailto:|data:)/.test(m[1])) continue;
  ok(fs.existsSync(path.join(ROOT, m[1])), `${f}: missing ${m[1]}`);
}
for (const f of html) ok(read(f).includes('src="js/chatbot.js"'), `${f}: the chat assistant is not on this page`);
for (const f of js) for (const m of read(f).matchAll(/href="([a-z-]+\.html)/g)) ok(fs.existsSync(path.join(ROOT, m[1])), `${f}: link to missing ${m[1]}`);
// 4. Text: both languages for every key, and every key used in code exists.
for (const [k, v] of Object.entries(I18N.STRINGS)) ok(Array.isArray(v) && v.length === 2 && v[0] && v[1], `i18n ${k}: needs English and Vietnamese`);
for (const f of js) for (const m of read(f).matchAll(/\bt\("([a-z0-9_]+)"[,)]/g)) ok(m[1] in I18N.STRINGS, `${f}: unknown text key ${m[1]}`);
// 5. Menu data.
const ids = new Set(), cats = new Set(menu.categories.map(c => c.id));
for (const i of menu.items) {
  ok(!ids.has(i.id), `duplicate item id ${i.id}`); ids.add(i.id);
  ok(cats.has(i.category), `${i.id}: unknown category`);
  ok(Number.isInteger(i.price) && i.price > 0, `${i.id}: price must be a whole number of dong`);
  ok(i.name && i.name_vi && i.description && i.description_vi, `${i.id}: needs EN and VI name and description`);
  ok(!i.art && !i.photo, `${i.id}: no drawings; the photo is always assets/photos/<id>.jpg`);
  ok([0, 1, 2, 3].includes(i.caffeine) && typeof i.milk === "boolean" && i.taste.length && i.aka.length, `${i.id}: needs caffeine, milk, taste and aka (used by the filters and the assistant)`);
  ok(i.category === "topping" || !/,|&|\band\b/i.test(i.name), `${i.id}: no comma, "&" or "and" in a drink name, the assistant splits orders there`);
}
// 5b. Photos: one per item, all the same square size, each with a credit or listed as still needed. Nothing unused.
const jpegSize = f => { const b = fs.readFileSync(f); for (let p = 2; p < b.length;) { const m = b[p + 1]; if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return b.readUInt16BE(p + 7) + "x" + b.readUInt16BE(p + 5); p += 2 + b.readUInt16BE(p + 2); } return "not a JPEG"; };
const needed = new Set([...read("docs/image-requests-v1.md").split("## Optional")[0].matchAll(/^\|.*`([a-z-]+)\.jpg` \|$/gm)].map(m => m[1]));
const creditDoc = read("docs/image-credits-v2.md");
for (const i of menu.items) {
  const f = path.join(ROOT, "assets/photos", i.id + ".jpg");
  if (!fs.existsSync(f)) { ok(false, `${i.id}: assets/photos/${i.id}.jpg is missing`); continue; }
  const [w, h] = jpegSize(f).split("x").map(Number);
  if (i.credit && i.credit.source) ok(w === 600 && h === 600, `${i.id}: photo is ${w}x${h}, not 600x600`); else ok(w >= 400 && h >= 400, `${i.id}: photo is too small or not a JPEG`);
  ok(i.credit ? i.credit.author && i.credit.license && i.credit.title : needed.has(i.id), `${i.id}: needs a photo credit, or a row in docs/image-requests-v1.md`);
  if (i.credit && i.credit.source) {
    ok(!needed.has(i.id), `${i.id}: has a credit but is still listed in docs/image-requests-v1.md`);
    ok(/^(CC0|CC BY(-SA)? \d\.\d|Public domain)/.test(i.credit.license), `${i.id}: licence "${i.credit.license}" is not an open one`);
    ok(creditDoc.includes(`| ${i.id}.jpg |`), `${i.id}: missing in docs/image-credits-v2.md`);
  }
}
for (const f of fs.readdirSync(path.join(ROOT, "assets/photos"))) ok(ids.has(f.replace(/\.jpg$/, "")), `assets/photos/${f} is not used by any menu item`);
for (const f of js) ok(!/drinkSvg|toppingSvg|artFromColor/.test(read(f)), `${f}: drawn drinks are back`);
for (const p of menu.promos) ok(/^[A-Z0-9]{3,15}$/.test(p.code) && ["percent", "fixed"].includes(p.kind), `promo ${p.code} invalid`);
// 6. Demo orders: same as the JSON export, unique codes, every total adds up.
ok(JSON.stringify(demo) === read("data/demo-orders.json"), "data/demo-orders.js and .json differ: rerun tools/make-demo-orders-v2.cjs");
ok(demo.length === 687, `expected 687 demo orders, got ${demo.length}`);
ok(new Set(demo.map(o => o.code)).size === demo.length, "duplicate demo order codes");
for (const o of demo) {
  ok(o.lines.reduce((s, l) => s + l.unit * l.qty, 0) === o.subtotal && o.subtotal - o.discount + o.deliveryFee === o.total, `${o.code}: totals do not add up`);
  ok(o.lines.every(l => ids.has(l.id) && l.unit === Core.unitPrice(menu, l)), `${o.code}: unknown drink or old price, rerun tools/make-demo-orders-v2.cjs, then "npm run seed-demo" in worker/`);
}
const soldIds = new Set(demo.flatMap(o => o.lines.map(l => l.id)));
for (const i of menu.items) if (i.category !== "topping") ok(soldIds.has(i.id), `${i.id}: not in the demo orders, so the dashboard never shows it`);
// 7. Prices and promo maths (numbers worked out by hand from the menu).
const promos = menu.promos.map(p => Object.assign({ active: true, min_subtotal: 0 }, p));
ok(Core.unitPrice(menu, { id: "classic-pearl-milk-tea", size: "L", toppings: ["egg-pudding"] }) === 45000 + 8000 + 10000, "unit price L + pudding");
const cart = [{ id: "classic-pearl-milk-tea", size: "M", sugar: 50, ice: "50%", toppings: [], qty: 2, note: "" },
              { id: "mango-sunrise-smoothie", size: "L", sugar: 100, ice: "100%", toppings: ["black-pearls"], qty: 1, note: "" }]; // 90,000 + 75,000
let tot = Core.totals(menu, promos, cart, "boba10", false);
ok(tot.subtotal === 165000 && tot.discount === 16500 && tot.total === 148500, "BOBA10 on 165,000");
tot = Core.totals(menu, promos, cart, "BOBA10", true);
ok(tot.deliveryFee === 15000 && tot.total === 163500, "delivery fee under 150,000 after discount");
tot = Core.totals(menu, promos, cart, "WELCOME20", true);
ok(tot.discount === 20000 && tot.deliveryFee === 15000 && tot.total === 160000, "WELCOME20: 145,000 after discount is under 150,000, so the fee applies");
tot = Core.totals(menu, promos, [cart[0]], "WELCOME20", false);
ok(tot.discount === 0 && tot.promoError && tot.promoError[0] === "promo_min", "WELCOME20 needs 100,000");
ok(Core.totals(menu, promos, cart, "NOPE", false).promoError[0] === "promo_invalid", "unknown code");
ok(Core.totals(menu, promos.map(p => Object.assign({}, p, { active: false })), cart, "BOBA10", false).discount === 0, "switched-off code gives no discount");
ok(Core.isValidPhone("0912 345 678") && Core.isValidPhone("+84912345678") && !Core.isValidPhone("0123456789") && !Core.isValidPhone("09123"), "phone check");
ok(Object.keys(Core.validateCheckout({ name: "A", phone: "", mode: "delivery", address: "x" })).join() === "name,phone,address", "checkout errors");
const at = Date.UTC(2026, 11, 9, 23, 0); // 23:00: closed, so tomorrow from 08:15
const ps = Core.pickupSlots(menu, at);
ok(ps.tomorrow && Core.hhmm(ps.slots[0]) === "08:15" && Core.hhmm(ps.slots[ps.slots.length - 1]) === "21:45", "pickup slots when closed");
// 8. Sign-in is checked by the server (worker/src/auth.js), never in the browser. The old browser-side hash and the old public
//    admin password are gone for good; the only public login is the read-only demo, and the page and README show the real one.
for (const s of ["", "abc", "x".repeat(200)]) ok(Core.sha256Hex(new TextEncoder().encode(s)) === crypto.createHash("sha256").update(s).digest("hex"), `sha256 fallback for length ${s.length}`);
ok(!/ADMIN_HASH|sha256|subtle/.test(read("js/store.js")), "js/store.js: no sign-in check in the browser; the server checks passwords");
for (const p of [...html, ...js, "README.md", "docs/maintenance-v1.md", "tests/e2e.cjs", "tests/ai.cjs", "tests/live.cjs", "worker/wrangler.jsonc"]) ok(!/Pearlie-Admin-2026|206763ee0a4ad2db/.test(read(p)), `${p}: the old public admin password or its hash is back`);
{ const w = read("worker/wrangler.jsonc"), v = k => (new RegExp(`"${k}":\\s*"([^"]*)"`).exec(w) || [])[1], demoUser = v("VIEWER_USER"), demoPass = v("VIEWER_PASSWORD");
  ok(demoUser && demoPass && read("js/pages/admin.js").includes(`user: "<b>${demoUser}</b>", pass: "<b>${demoPass}</b>"`), "the login page must show the read-only demo login of worker/wrangler.jsonc");
  ok(read("README.md").includes(`Username: ${demoUser}`) && read("README.md").includes(`Password: ${demoPass}`), "README.md must show the read-only demo login of worker/wrangler.jsonc");
  ok(v("ADMIN_USER") && v("ADMIN_USER") !== demoUser && !/"ADMIN_PASSWORD"\s*:|"SESSION_SECRET"\s*:/.test(w), "worker/wrangler.jsonc: the full admin's password and the session secret are Cloudflare secrets, not settings");
  ok(+v("LOGIN_PER_MINUTE") <= 10 && +v("LOGIN_PER_DAY") <= 50 && +v("ORDER_PER_MINUTE") <= 10 && +v("ORDER_PER_DAY") <= 50 && +v("ORDERS_ALL_PER_DAY") <= 2000 && +v("TRACK_PER_MINUTE") <= 60 && +v("LOGIN_FAILS_PER_MINUTE") > 0 && +v("LOGIN_FAILS_PER_MINUTE") <= 60, "worker/wrangler.jsonc: sign-in, order and look-up limits must stay small"); }
{ const a = read("worker/src/auth.js");
  ok(/timingSafeEqual/.test(a) && /crypto\.subtle\.verify\("HMAC"/.test(a) && !/===\s*env\.ADMIN_PASSWORD|env\.ADMIN_PASSWORD\s*===/.test(a), "worker/src/auth.js: passwords and sessions are compared in constant time");
  ok(/SESSION_HOURS = 8;/.test(a) && /s\.u > Date\.now\(\)/.test(a) && /length >= 32/.test(a), "worker/src/auth.js: sessions expire after 8 hours and need a long secret"); }
for (const t of ["tools/new-admin-password.cjs", "tools/backup-db.cjs", "tools/new-owner-key.cjs"]) ok(/startsWith\(ROOT \+ path\.sep\)/.test(read(t)), `${t}: saves its file outside the project folder`);
ok(!/console\.log\([^)]*password(?! stored)/i.test(read("tools/new-admin-password.cjs").replace(/New admin password stored/g, "")) && /secret", "bulk"/.test(read("tools/new-admin-password.cjs")) && /input: secrets/.test(read("tools/new-admin-password.cjs")), "tools/new-admin-password.cjs: sends the password to Cloudflare through stdin and never prints it");

// 8b. The database: one schema in migrations, every price worked out again on the server, personal details only for the full admin.
{ const sh = read("worker/src/shop.js"), ix = read("worker/src/index.js"), w = read("worker/wrangler.jsonc");
  const migs = fs.readdirSync(path.join(ROOT, "worker/migrations")).sort(), schema = migs.map(f => read("worker/migrations/" + f)).join("\n");
  ok(migs.length && migs.every((f, i) => new RegExp(`^${String(i + 1).padStart(4, "0")}_[a-z0-9_]+\\.sql$`).test(f)), "worker/migrations: files are numbered 0001_..., 0002_... without gaps");
  ok(["orders", "menu_edits", "added_items", "photos", "promos", "meta"].every(tb => new RegExp(`CREATE TABLE ${tb} \\(`).test(schema)), "worker/migrations: the tables the Worker uses are created there");
  ok(/"binding": "DB"/.test(w) && /"migrations_dir": "migrations"/.test(w) && /"crons": \["5 17 \* \* \*"\]/.test(w), "worker/wrangler.jsonc: the database binding DB and the daily housekeeping at 00:05 Vietnam time");
  const create = sh.slice(sh.indexOf("export async function createOrder"), sh.indexOf("const COLS"));
  ok(/Core\.totals\(menu, shop\.promos, lines/.test(create) && /shopData\(env, true\)/.test(create) && !/\bb\.(subtotal|discount|deliveryFee|total|unit|readyAt|createdAt|code|status|demo)\b/.test(create) && /tot\.total !== b\.expect/.test(create),
    "worker/src/shop.js: an order's prices, totals, code, time and status come from the server, never from the browser");
  ok(!/name|phone|address|note|slot/.test(/const COLS = "([^"]+)"/.exec(sh)[1]) && /role === "admin" \? ", name, phone, address, slot, note"/.test(sh), "worker/src/shop.js: personal details are read only for the full admin");
  ok(/if \(who === "admin"\) Object\.assign\(o, \{ name/.test(sh) && /who === "admin" \? \{ note/.test(sh), "worker/src/shop.js: only the full admin's orders carry names, phones, addresses and notes");
  ok(!/Math\.random/.test(sh + ix + read("worker/src/auth.js")) && /crypto\.getRandomValues/.test(sh), "order codes and sessions use the crypto random generator");
  ok(/keepDays: 30, personalDays: 7/.test(sh) && /DELETE FROM orders WHERE demo = 0 AND created_at < \?/.test(sh), "worker/src/shop.js: visitors' orders lose personal details after 7 days and are deleted after 30");
  ok(/added: 20, promos: 30, photo: 150000/.test(sh) && /no\(409, "full_items"/.test(sh) && /no\(409, "full_promos"/.test(sh) && /no\(413, "photo_big"/.test(sh), "worker/src/shop.js: added drinks, promo codes and photos are capped");
  ok(/if \(role !== "admin"\) return refuse\(403, "read_only"\)/.test(ix) && ix.indexOf('refuse(403, "read_only")') < ix.indexOf("act(env, b)") && /if \(!role\) return refuse\(401, "session"\)/.test(ix), "worker/src/index.js: admin routes need a session, and changes need the full admin");
  ok(/sessionRole\(request, env\)\)\) return refuse\(401, "session"\)/.test(ix.slice(ix.indexOf("async function admin("))), "worker/src/index.js: the admin AI needs a session");
  ok(/count\("order",/.test(ix) && /count\("orders_all",/.test(ix) && /count\("track",/.test(ix) && /count\("login",/.test(ix), "worker/src/index.js: orders, look-ups and sign-ins are rate-limited");
  // One connection can reach Cloudflare from several addresses (seen on the live site), so a per-address limit alone is not enough.
  ok(/pool: "login_fails", visitor: "all"/.test(ix) && /guard\.over\(fails\)/.test(ix) && /if \(!role\) \{ await guard\.begin\(/.test(ix), "worker/src/index.js: wrong passwords from everyone together must have a cap, counted only on failure");
  { // Sentences the admin AI is told to say must not count as quoting its instructions, or its answers are held back at random.
    const a = read("worker/src/admin.js"), say = /const SAYABLE = `([^`]*)`/.exec(a);
    ok(say && /Mention this when you give revenue/.test(say[1]) && /ADMIN_RULES\.replace\(SAYABLE, ""\)\.split/.test(a), "worker/src/admin.js: rules the AI must repeat (net sales, demo orders) belong in SAYABLE, left out of the quote check");
    const rules = /export const ADMIN_RULES = `([^`]*)`/.exec(a)[1].replace("${SAYABLE}", "");
    ok(!/(?<!never )\b(mention|say|tell (them|staff)|explain) (this|that)\b/i.test(rules), "worker/src/admin.js: a rule that tells the AI to say something must be in SAYABLE");
  }
  ok(!/b\.orders|packOrders\(orders\)/.test(read("js/pages/admin-ai.js")) && /ordersForAI\(env\)/.test(ix) && !/b\.orders|b\.items|b\.promos/.test(read("worker/src/admin.js")), "the admin AI reads the orders from the database, never from the browser");
  }
// 8c. Order codes: random, easy to read, found in a message, and both sides agree on them.
ok(Core.CODE_CHARS.length === 31 && !/[01ILO]/.test(Core.CODE_CHARS), "order codes leave out 0, 1, I, L and O");
ok(Core.orderCode("where is pl7k3m9qx2?") === "PL7K3M9QX2" && Core.orderCode("PL1500") === "PL1500" && Core.orderCode("PL-1500") === "PL1500" && Core.orderCode("7k3m9qx2", true) === "PL7K3M9QX2" &&
   Core.orderCode("please plantation") === "" && Core.orderCode("PLABCDEFGH") === "" && Core.orderCode("PL23456789") === "" && Core.orderCode("x PL7K3M9QX2 y", true) === "", "Core.orderCode");
ok(read("worker/src/prompt.js").includes("Core.orderCode(a.order, true)") && !/\\d\{3,6\}/.test(read("js/chatbot.js")), "the chat and its server read order codes with Core.orderCode only");
{ const m = Core.applyShop(menu, { edits: { "thai-milk-tea": { price: 50000 }, "egg-coffee": { hidden: true }, "taro-cloud-milk-tea": { photo: "/api/photo/x?v=1" } }, added: [{ id: "new-tea", category: "milk-tea", name: "New", price: 54000 }] }, false, "https://w");
  ok(m.items.find(i => i.id === "thai-milk-tea").price === 50000 && !m.items.some(i => i.id === "egg-coffee") && m.items.find(i => i.id === "taro-cloud-milk-tea").photo === "https://w/api/photo/x?v=1" && m.items.find(i => i.id === "new-tea").added && menu.items.find(i => i.id === "thai-milk-tea").price !== 50000,
    "Core.applyShop: prices, hidden drinks, photos and added drinks, without changing data/menu.js"); }
// 8d. Plain words for the people using it: the demo notice at checkout, and no text that says orders live in each browser.
ok(/do not enter your real name/.test(I18N.STRINGS.demo_notice[0]) && /không nhập/.test(I18N.STRINGS.demo_notice[1]) && read("js/pages/checkout.js").includes('t("demo_notice")'), "checkout must ask visitors not to enter real personal details");
for (const p of [...js, "README.md", "docs/maintenance-v1.md", "worker/src/prompt.js", "worker/src/admin.js"]) ok(!/(orders?|data)[^.\n]{0,40}(in|on) (each|this|that|the customer's|their own) (browser|device)|each browser keeps|only in that browser|DEMO_VERSION|Supabase/i.test(read(p)), `${p}: still says that orders live in each browser`);
// 9. The files that would go public: what git would commit (tracked plus new, minus .gitignore). Without git, every
//    file except the folders and working notes that .gitignore keeps out.
let all;
try {
  all = require("child_process").execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\0").filter(p => p && fs.existsSync(path.join(ROOT, p))).map(p => path.normalize(p));
} catch (e) {
  all = [];
  const skip = f => [".git", "node_modules", ".wrangler", "test-results", "playwright-report", "legacy-streamlit", "PUBLISHED.txt"].includes(f) || /^BUILD_PROMPT-.*\.md$/.test(f);
  (function walk(d) { for (const f of fs.readdirSync(path.join(ROOT, d))) { const p = path.join(d, f); if (skip(f)) continue; fs.statSync(path.join(ROOT, p)).isDirectory() ? walk(p) : all.push(p); } })("");
}
const publicCount = all.length;
const SELF = path.normalize("tests/check.cjs"); // names the words it looks for, so it is skipped by those two rules
const isText = p => !/\.(jpe?g|png|gif|webp|ico|woff2?)$/i.test(p);
for (const p of all) ok(fs.statSync(path.join(ROOT, p)).size < 25e6, `${p} is over 25 MB`);
// 9a. A finished public site: no working notes, release triggers, old versions, local paths or open TODOs.
for (const p of all) {
  const name = p.split(/[\\/]/);
  ok(!/^BUILD_PROMPT-/.test(name[name.length - 1]) && !["PUBLISHED.txt"].includes(name[0]) && !name.includes("legacy-streamlit"), `${p}: working notes and the retired first version stay out of the repository`);
  if (!isText(p)) continue;
  const s = read(p);
  ok(!/\b[A-Za-z]:[\\/]+Users[\\/]|\/(?:Users|home)\/[A-Za-z]/.test(s), `${p}: contains a path on someone's computer`);
  if (!p.includes("vendor") && p !== SELF) ok(!/\b(TODO|FIXME|XXX)\b/.test(s), `${p}: has an open TODO or FIXME`);
}
for (const l of ["BUILD_PROMPT-*.md", "PUBLISHED.txt", "legacy-streamlit/"]) ok(read(".gitignore").split(/\r?\n/).includes(l), `.gitignore: ${l} is missing`);
// 9b. Every local link in a Markdown file and every "see <file>" note in the tests points to a file that exists.
for (const p of all.filter(p => p.endsWith(".md"))) for (const m of read(p).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
  if (/^(https?:|mailto:)/.test(m[1])) continue;
  ok(fs.existsSync(path.join(ROOT, path.dirname(p), m[1])), `${p}: link to missing ${m[1]}`);
}
for (const p of all.filter(p => /^tests[\\/]/.test(p) && p !== SELF)) ok(!/see README/.test(read(p)), `${p}: points to a README section; the setup notes are in docs/maintenance-v1.md`);

// 9c. No key or secret in any file, and the files that could hold one are kept out of git.
const SECRET = /sk-ant-[a-z0-9]+-[\w-]{20,}|\b(?:ANTHROPIC_API_KEY|CLOUDFLARE_API_TOKEN|OWNER_KEY)["']?\s*[:=]\s*["']?[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const local = []; // every file in this folder, ignored ones too: a key must not sit here even if git would skip it
(function walk(d) { for (const f of fs.readdirSync(path.join(ROOT, d))) { const p = path.join(d, f); if ([".git", "node_modules", ".wrangler"].includes(f)) continue; fs.statSync(path.join(ROOT, p)).isDirectory() ? walk(p) : local.push(p); } })("");
for (const p of local) if (isText(p)) ok(!SECRET.test(read(p)), `${p}: looks like it contains a key or secret`);
for (const p of local) ok(!/(^|[\\/])\.(dev\.vars|env)/.test(p), `${p}: a secrets file must not be in this folder`);
for (const f of all.filter(p => /\.(sql|sqlite3?|db)$/i.test(p))) ok(/^worker[\\/]migrations[\\/]/.test(f), `${f}: database files and backups (they hold customers' details) stay out of the repository`);
for (const l of ["node_modules/", ".dev.vars*", ".wrangler/", ".env"]) ok(read(".gitignore").split(/\r?\n/).includes(l), `.gitignore: ${l} is missing`);
// 9d. The one check between an AI answer and the cart.
const cl = raw => Core.cleanLine(menu, raw);
ok(cl({ id: "not-a-drink" }) === null && cl({ id: "constructor" }) === null && cl({ id: "egg-pudding" }) === null && cl(null) === null, "cleanLine: only real drinks");
ok(JSON.stringify(cl({ id: "avocado-smoothie", size: "XXL", sugar: 7, ice: "Hot", toppings: ["egg-pudding", "egg-pudding", "gold", 5], qty: 9999, price: 1, note: "<b>" })) ===
  JSON.stringify({ id: "avocado-smoothie", size: "M", sugar: 100, ice: "100%", toppings: ["egg-pudding"], qty: 20, note: "" }), "cleanLine: wrong options become normal ones, extra fields are dropped");
ok(Core.cleanLine({ items: [{ id: "x", category: "coffee", hidden: true }] }, { id: "x" }) === null, "cleanLine: hidden drinks cannot be added");

// 9e. Sales figures: one definition (Core.salesReport) for the dashboard and the admin AI, checked against a plain sum.
const catOf = Object.fromEntries(menu.items.map(i => [i.id, i.category])), dFrom = "2026-11-20", dTo = "2026-12-01";
const inSpan = demo.filter(o => o.status !== "cancelled" && o.createdAt.slice(0, 10) >= dFrom && o.createdAt.slice(0, 10) <= dTo);
const rep = q => Core.salesReport(demo, Object.assign({ from: dFrom, to: dTo }, q), catOf);
ok(rep({}).total.net_sales === inSpan.reduce((s, o) => s + o.subtotal - o.discount, 0) && rep({}).total.orders === inSpan.length, "salesReport: net sales = subtotal - discount, cancelled orders left out");
ok(rep({}).total.cups === inSpan.reduce((s, o) => s + o.lines.reduce((a, l) => a + l.qty, 0), 0), "salesReport: cups");
ok(rep({ by: "promo" }).rows.find(r => r.key === "BOBA10").discount === inSpan.filter(o => o.promo === "BOBA10").reduce((s, o) => s + o.discount, 0), "salesReport: what BOBA10 cost");
{ const h = rep({ by: "hour", sort: "orders" }).rows[0], n = inSpan.filter(o => +o.createdAt.slice(11, 13) === h.key).length;
  ok(h.orders === n && Math.max(...Array.from({ length: 24 }, (_, k) => inSpan.filter(o => +o.createdAt.slice(11, 13) === k).length)) === n && h.avg_orders_per_day === Math.round(n / 12 * 100) / 100, "salesReport: busiest hour and its average per day"); }
{ const top = rep({ by: "item" }).rows[0], cupsOf = id => inSpan.reduce((s, o) => s + o.lines.filter(l => l.id === id).reduce((a, l) => a + l.qty, 0), 0);
  ok(top.cups === cupsOf(top.key) && menu.items.every(i => cupsOf(i.id) <= top.cups), "salesReport: best seller"); }
ok(rep({ by: "day" }).rows.length === 12 && rep({ by: "day" }).rows.reduce((s, r) => s + r.net_sales, 0) === rep({}).total.net_sales, "salesReport: every day of the range, adding up to the total");
ok(rep({ by: "status" }).rows.some(r => r.key === "cancelled") && rep({ by: "status" }).total.orders === inSpan.length, "salesReport: status rows show cancelled orders, the total does not");
ok(read("js/pages/admin.js").includes("Core.salesReport") && !/o\.subtotal - o\.discount/.test(read("js/pages/admin.js")), "the dashboard must use Core.salesReport, so it agrees with the admin AI");
// 9f. What the admin AI receives: no personal details, and nothing malformed gets through.
{ const o = { code: "PL7777", createdAt: "2026-12-01T10:00:00", name: "Secret Name", phone: "0912345678", address: "12 Secret Street", note: "call Secret", slot: "x", mode: "delivery", payment: "bank", promo: "", subtotal: 1000, discount: 0, deliveryFee: 0, total: 1000, status: "done", lines: [{ id: "cappuccino", size: "M", sugar: 50, ice: "Hot", toppings: [], qty: 1, unit: 1000, note: "Secret" }] };
  const packed = JSON.stringify(Core.packOrders([o]));
  ok(!/Secret|0912345678|PL7777/.test(packed), "packOrders: no order code, name, phone, address or note leaves the browser: " + packed);
  ok(Core.unpackOrders(JSON.parse(packed)).length === 1 && Core.unpackOrders([["2026-12-01T10:00", "done", "pickup", "cash", "", 5, 9, 0, [["x", "M", 1, 5, []]]], ["bad"], [1, 2, 3, 4, 5, 6, 7, 8, 9],
    ["2026-12-01T10:00", "done", "pickup", "cash", "<b>", 5, 0, 0, [["x", "M", 1, 5, []]]], ["2026-12-01T10:00", "done", "pickup", "cash", "", 5, 0, 0, [["<script>", "M", 1, 5, []]]]]).length === 0, "unpackOrders drops malformed orders"); }
// 9g. CSV export: a customer name that looks like a formula is not run by Excel.
ok(Core.csvCell("=HYPERLINK(\"x\")") === "\"'=HYPERLINK(\"\"x\"\")\"" && Core.csvCell("+1") === "'+1" && Core.csvCell("@x") === "'@x" && Core.csvCell(-5) === "-5" && Core.csvCell("a,b") === "\"a,b\"", "CSV cells: formulas are made harmless");
ok(read("js/pages/admin.js").includes("Core.csvCell"), "the CSV export must use Core.csvCell");
// 9h. "Reset demo data" is gone for good.
for (const p of [...html, ...js, "README.md", "docs/maintenance-v1.md", "tests/e2e.cjs", "tests/ai.cjs"]) ok(!/resetDemo|d_reset|reset (the )?demo data/i.test(read(p)), `${p}: "Reset demo data" is back`);
// 9i. The admin AI: only on the admin page, separate from the customer chat, honest and without the vendor's name.
for (const f of html) ok(read(f).includes("js/pages/admin-ai.js") === (f === "admin.html"), `${f}: the admin AI panel belongs on admin.html only`);
ok(read("admin.html").indexOf("admin-ai.js") < read("admin.html").indexOf("pages/admin.js"), "admin.html: admin-ai.js must load before admin.js");
ok(!/\/admin|X-Owner-Key|ownerKey|packOrders/i.test(read("js/chatbot.js")), "js/chatbot.js must have no way to reach the admin AI");
{ const aiTexts = Object.entries(I18N.STRINGS).filter(([k]) => /^ai_|^tab_ai$/.test(k));
  ok(aiTexts.length > 20, "admin AI texts are in js/i18n.js");
  for (const [k, v] of aiTexts) ok(!/claude|anthropic|chatgpt|openai|gemini/i.test(v.join(" ")), `admin AI text ${k}: must not name the AI vendor`);
  ok(/\bAI\b/.test(I18N.STRINGS.ai_sub[0]) && /\bAI\b/.test(I18N.STRINGS.ai_sub[1]) && /wrong/.test(I18N.STRINGS.ai_sub[0]) && /sai/.test(I18N.STRINGS.ai_sub[1]), "the admin AI must say it is an AI and that answers can be wrong");
  ok(/not sent/.test(I18N.STRINGS.ai_note[0]) && /cannot change/.test(I18N.STRINGS.ai_sub[0]), "the admin AI must say what it sends and that it changes nothing");
  ok(!/claude|anthropic/i.test(read("js/pages/admin-ai.js").replace(/^\s*(\/\*[^]*?\*\/|\/\/.*)$/gm, "")), "js/pages/admin-ai.js must not show the vendor's name"); }
// 9j. Hardening: one Content-Security-Policy on every page, no script from another server, no invisible characters in code.
const CSP = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/;
for (const f of html) {
  const s = read(f), c = CSP.exec(s);
  ok(c && c[1] === CSP.exec(read("index.html"))[1], `${f}: needs the same Content-Security-Policy as index.html`);
  ok(!/<script[^>]+src="(https?:)?\/\//.test(s) && !/<script>/.test(s) && !/\son[a-z]+=/.test(s), `${f}: no scripts from other servers, inline scripts or onclick-style attributes`);
}
{ const c = (CSP.exec(read("index.html")) || [])[1] || "", hosts = ["js/chatbot.js", "js/pages/admin-ai.js", "js/store.js"].map(f => new URL(/url: "(https:[^"]+)"/.exec(read(f))[1]).origin);
  ok(/script-src 'self'(;|$)/.test(c) && /object-src 'none'/.test(c) && /base-uri 'none'/.test(c) && !/unsafe-eval/.test(c), "CSP: scripts only from the site itself");
  ok(new Set(hosts).size === 1 && /connect-src (\S+);/.exec(c)[1] === hosts[0] && c.includes("img-src 'self' data: blob: " + hosts[0] + ";"), "CSP: pages may send data only to the shop's server, and load photos only from it: " + hosts); }
for (const f of [...js, ...fs.readdirSync(path.join(ROOT, "worker/src")).map(f => "worker/src/" + f), ...fs.readdirSync(path.join(ROOT, "tools")).map(f => "tools/" + f), "tests/check.cjs", "tests/ai.cjs", "tests/e2e.cjs", "tests/live.cjs", "tests/local.cjs"])
  ok(!/[\u200b-\u200f\u2028-\u202e]/.test(read(f)), `${f}: contains an invisible character (write it as \\u escape)`);
// 9k. The Worker's settings: model prices that match the model, and no key in them.
const PRICES = { "claude-haiku-5-5": { in: 0.1, out: 0.5 }, "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1, write: 2.5 }, "claude-sonnet-5": { in: 2, out: 10 }, "claude-opus-5-5": { in: 4, out: 20, read: 0.2, write: 5 } };
{ const w = read("worker/wrangler.jsonc"), v = k => (new RegExp(`"${k}":\\s*"([^"]*)"`).exec(w) || [])[1];
  for (const [m, p] of [["MODEL", ""], ["ADMIN_MODEL", "ADMIN_"]]) { const want = PRICES[v(m)];
    ok(want && +v(p + "PRICE_IN") === want.in && +v(p + "PRICE_OUT") === want.out && (!want.read || !p || (+v(p + "PRICE_CACHE_READ") === want.read && +v(p + "PRICE_CACHE_WRITE") === want.write)), `worker/wrangler.jsonc: the prices of ${m} ${v(m)} are wrong or unknown to this check`); }
  ok(!v("ADMIN_FALLBACK") || (PRICES[v("ADMIN_FALLBACK")] && PRICES[v("ADMIN_FALLBACK")].in === PRICES[v("ADMIN_MODEL")].in && PRICES[v("ADMIN_FALLBACK")].out === PRICES[v("ADMIN_MODEL")].out), "ADMIN_FALLBACK must cost the same as ADMIN_MODEL");
  ok(+v("ADMIN_PER_DAY") === 25 && +v("OWNER_BUDGET_USD") > 0 && +v("ADMIN_BUDGET_USD") > 0 && +v("DAILY_BUDGET_USD") > 0, "worker/wrangler.jsonc: admin limit 25 a day, and every pool has a budget");
  ok(!/OWNER_KEY"\s*:|ANTHROPIC_API_KEY"\s*:/.test(w), "worker/wrangler.jsonc: keys belong in Cloudflare secrets, not in the settings"); }
ok(/startsWith\(ROOT \+ path\.sep\)/.test(read("tools/new-owner-key.cjs")) && !/console\.log\([^)]*\bkey\b(?!s)/.test(read("tools/new-owner-key.cjs").replace(/owner key|New owner key/g, "")), "tools/new-owner-key.cjs: saves the copy outside the project and never prints the key");
// 9l. GitHub Actions: least rights, actions pinned to a commit.
{ const y = read(".github/workflows/static.yml");
  ok([...y.matchAll(/uses:\s*([^\s#]+)/g)].every(m => /@[0-9a-f]{40}$/.test(m[1])), ".github/workflows/static.yml: pin every action to a full commit id");
  ok(!/write-all|contents:\s*write|pull_request_target/.test(y) && /persist-credentials: false/.test(y), ".github/workflows/static.yml: the token may only read the code and publish the site"); }

// 10. Chat assistant: texts in both languages, honest label, and real conversations in English and Vietnamese.
(async () => {
const saved = { cart: [], promo: "" };
sandbox.Store = { menuSync: () => menu, promosSync: () => promos, getCart: () => JSON.parse(JSON.stringify(saved.cart)), setCart: c => { saved.cart = c; }, getCartPromo: () => saved.promo, setCartPromo: c => { saved.promo = c; },
  getOrder: async c => demo.find(o => o.code === c) || null };
vm.runInContext(read("js/chatbot.js"), sandbox, { filename: "js/chatbot.js" });
const Bot = sandbox.Chatbot, byId = Core.byId(menu);
for (const [k, v] of Object.entries(Bot.TEXTS)) ok(v.length === 2 && v[0] && v[1], `chat text ${k}: needs English and Vietnamese`);
ok(/not an AI/.test(Bot.TEXTS.sub[0]) && /không phải AI/.test(Bot.TEXTS.sub[1]), "while the rules answer, the chat window must say it is not an AI");
for (const k of ["sub_ai", "hi_ai"]) ok(/\bAI\b/.test(Bot.TEXTS[k][0]) && /\bAI\b/.test(Bot.TEXTS[k][1]), `chat text ${k} must say that an AI answers`);
for (const [k, v] of Object.entries(Bot.TEXTS)) ok(!/claude|anthropic|chatgpt|openai|gemini/i.test(v.join(" ")), `chat text ${k}: must say it is an AI without naming the AI vendor`);
ok(/personal or payment/.test(Bot.TEXTS.note[0]) && /wrong/.test(Bot.TEXTS.sub_ai[0]), "the chat window must warn about wrong answers and personal details");
ok(!Bot.aiOn(), "opened by double-click the AI is off");
ok(Bot.mask("call 0912 345 678 or +84912345678, a.b@c.vn, 4111 1111 1111 1111; PL1688, 45.000 to 52.000, 2 cups") === "call [removed] or [removed], [removed], [removed]; PL1688, 45.000 to 52.000, 2 cups", "phone, card and e-mail are removed before sending: " + Bot.mask("call 0912 345 678 or +84912345678, a.b@c.vn, 4111 1111 1111 1111; PL1688, 45.000 to 52.000, 2 cups"));
const ask = async (text, st) => Bot.reply(text, st || Bot.newState());
const cards = r => (r.cards || []).map(id => byId[id]);
const all = (r, f) => cards(r).length > 0 && cards(r).every(f);
async function recommends(text, rule, name) { const r = await ask(text); ok(all(r, rule), `chat "${text}": ${name || "wrong drinks"} -> ${r.cards} | ${r.text}`); }
async function says(text, part) { const r = await ask(text); ok(part.test(r.text) && !r.unknown, `chat "${text}" -> ${r.text}`); }
async function adds(text, want) { // want: [[id, qty, {other fields}], ...]
  saved.cart = []; await ask(text);
  ok(saved.cart.length === want.length && want.every(([id, qty, o], n) => { const l = saved.cart[n]; return l.id === id && l.qty === qty && Object.entries(o || {}).every(([k, v]) => JSON.stringify(l[k]) === JSON.stringify(v)); }), `chat "${text}" -> ${JSON.stringify(saved.cart)}`);
}
await recommends("recommend something fruity without caffeine", i => i.caffeine === 0 && i.taste.includes("fruity"));
await recommends("gợi ý món béo không caffeine", i => i.caffeine === 0 && i.taste.includes("creamy"));
await recommends("goi y mon trai cay duoi 45k", i => i.price <= 45000 && i.taste.includes("fruity"));
await recommends("a hot drink under 50k", i => i.hot_ok !== false && i.price <= 50000);
await recommends("đồ uống nóng", i => i.hot_ok !== false);
await recommends("something without milk", i => i.milk === false);
await recommends("coffee", i => i.category === "coffee");
await recommends("sinh tố", i => i.category === "smoothie");
await says("how much is the matcha latte?", /55,000/); await says("cà phê sữa đá giá bao nhiêu", /32,000/);
await says("what toppings do you have", /Egg Pudding/); await says("có topping gì", /Trân châu đường đen/);
await says("promo codes", /BOBA10[^]*WELCOME20/); await says("có mã giảm giá không", /BOBA10/);
await says("how much is delivery", /15,000[^]*150,000/); await says("phí giao hàng bao nhiêu", /15,000/);
await says("what time do you open", /08:00–22:00/); await says("mấy giờ đóng cửa", /08:00–22:00/);
await says("how do I order", /checkout/i); await says("cách đặt hàng", /thanh toán/i);
await says("can I change the sugar level", /0, 30, 50, 70/); await says("which drinks have caffeine", /caffeine/);
await says("are you a real person", /not a person and not an AI/); await says("bạn có phải AI không", /không phải mô hình AI|cũng không phải/);
await says("PL1500", /PL1500/); await says("tra đơn pl1500", /PL1500/);
ok(/cannot find/.test((await ask("PL9999")).text), "chat: unknown order code");
await adds("add 2 large matcha latte less sugar with pearls and a mango smoothie", [["uji-matcha-latte", 2, { size: "L", sugar: 50, toppings: ["black-pearls"] }], ["mango-sunrise-smoothie", 1]]);
await adds("cho mình 2 trà đào cam sả size L ít đường ít đá", [["peach-orange-lemongrass-tea", 2, { size: "L", sugar: 50, ice: "50%" }]]);
await adds("thêm 1 trà sữa khoai môn với trân châu trắng", [["taro-cloud-milk-tea", 1, { toppings: ["crystal-pearls"] }]]);
await adds("add a cappuccino", [["cappuccino", 1, { ice: "Hot" }]]);
await adds("add a cookies and cream shake", [["cookies-cream-shake", 1]]);
await adds("add a hot avocado smoothie", [["avocado-smoothie", 1, { ice: "100%" }]]);
for (const i of menu.items) if (i.category !== "topping") { await adds("Add " + i.name, [[i.id, 1]]); await adds("Thêm " + i.name_vi, [[i.id, 1]]); } // the "Add" buttons in the chat send exactly this
for (const q of ["what is the capital of France", "asdfgh", "thời tiết ngày mai thế nào", "1+1"]) { const before = JSON.stringify(saved.cart), r = await ask(q); ok(r.unknown && r.chips.length >= 4 && JSON.stringify(saved.cart) === before, `chat must admit it does not understand "${q}" -> ${r.text}`); }
{ const st = Bot.newState(); saved.cart = []; await ask("add a taro milk tea", st); await ask("undo", st); ok(saved.cart.length === 0, "chat: undo empties the cart again"); }

console.log(fails ? `\n${fails} check(s) failed` : `All checks passed. ${publicCount} files would be public.`);
process.exit(fails ? 1 : 0);
})();
