/* The shop's shared data in the D1 database (binding DB, schema in ../migrations/). The website reaches it only through
   the routes below, so every rule is checked here, never trusted from a browser:
     - prices, discounts, delivery fees and totals are worked out again from the stored menu and promo codes;
     - every field is checked and has a size limit, and the menu and the number of promo codes and added drinks are capped;
     - personal details (name, phone, address, notes) are sent only to the full admin;
     - order codes are random, and looking them up is limited per connection;
     - the daily housekeeping moves the demo orders forward and erases old personal details and orders.
   Errors of the database itself become { reason: "db_limit" } (a free daily limit is used up) or { reason: "db_down" }. */
import { Core, MENU } from "./prompt.js";

export const SHOP_LIMITS = {
  body: 12000, photoBody: 260000, lines: 20, qty: 50, cups: 100, toppings: 10, name: 60, phone: 16, address: 200, note: 200, lineNote: 100,
  added: 20, promos: 30, photo: 150000, keepDays: 30, personalDays: 7
};
const DAY = 86400000;
const nowText = () => Core.fmtVN(Core.nowVN());
const controlChars = /[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g;
const text = (s, n) => typeof s === "string" ? s.replace(controlChars, " ").trim().slice(0, n) : "";
const fits = (s, n) => typeof s === "string" && s.length <= n;
const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
export class ShopError extends Error { constructor(status, reason, more) { super(reason); this.status = status; this.reason = reason; this.more = more; } }
const no = (status, reason, more) => { throw new ShopError(status, reason, more); };

/** Runs database work and turns its failures into a clear reason for the site. */
export async function safely(fn) {
  try { return await fn(); } catch (e) {
    if (e instanceof ShopError) throw e;
    console.error("Database call failed:", e && e.name); // the kind of error only, never data
    const limit = /limit|exceeded|quota|too many/i.test(String(e && e.message));
    throw new ShopError(503, limit ? "db_limit" : "db_down", { retry: limit ? 3600 : 30 });
  }
}

/* ---------- the shared shop data: menu changes, added drinks, photos, promo codes ---------- */
let cache = { at: 0, data: null }; // a few seconds per Worker copy, so a busy minute does not read the same rows again and again
export const forget = () => { cache = { at: 0, data: null }; };
/** { edits, added, promos } as the site uses them (see Core.applyShop). fresh = read the database now. */
export async function shopData(env, fresh) {
  if (!fresh && cache.data && Date.now() - cache.at < 10000) return cache.data;
  const [e, a, p, ph] = await env.DB.batch([
    env.DB.prepare("SELECT id, price, hidden FROM menu_edits"),
    env.DB.prepare("SELECT item FROM added_items ORDER BY created_at"),
    env.DB.prepare("SELECT code, kind, value, min_subtotal, active FROM promos ORDER BY rowid"),
    env.DB.prepare("SELECT id, updated_at FROM photos")
  ]);
  const edits = {};
  for (const r of e.results) edits[r.id] = Object.assign(r.price != null ? { price: r.price } : {}, r.hidden ? { hidden: true } : {});
  for (const r of ph.results) edits[r.id] = Object.assign(edits[r.id] || {}, { photo: "/api/photo/" + encodeURIComponent(r.id) + "?v=" + encodeURIComponent(r.updated_at.replace(/\D/g, "")) });
  const added = a.results.map(r => { try { return JSON.parse(r.item); } catch (x) { return null; } }).filter(Boolean);
  const promos = p.results.map(r => ({ code: r.code, kind: r.kind, value: r.value, min_subtotal: r.min_subtotal, active: !!r.active }));
  cache = { at: Date.now(), data: { edits, added, promos } };
  return cache.data;
}
export const menuFor = (shop, includeHidden) => Core.applyShop(MENU, shop, includeHidden);

/* ---------- orders ---------- */
/** One cart line, checked strictly against the menu as it is now. null = it is not on the menu any more (or was never). */
function checkLine(menu, l) {
  if (!l || typeof l !== "object") return null;
  const items = Core.byId(menu), item = typeof l.id === "string" && Object.hasOwn(items, l.id) ? items[l.id] : null;
  if (!item || item.category === "topping") return null;
  const tops = Array.isArray(l.toppings) ? l.toppings : null;
  if (!tops || tops.length > SHOP_LIMITS.toppings || new Set(tops).size !== tops.length || !tops.every(t => typeof t === "string" && Object.hasOwn(items, t) && items[t].category === "topping")) return null;
  if (!["M", "L"].includes(l.size) || !Core.SUGAR.includes(l.sugar) || !Core.ICE.includes(l.ice) || (l.ice === "Hot" && item.hot_ok === false)) return null;
  if (!int(l.qty, 1, SHOP_LIMITS.qty) || (l.note != null && !fits(l.note, SHOP_LIMITS.lineNote))) return null;
  return { id: item.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: tops.slice(), qty: l.qty, note: text(l.note, SHOP_LIMITS.lineNote) };
}
/** A random order code that no order has yet. */
async function freshCode(env) {
  for (let i = 0; i < 5; i++) {
    const b = crypto.getRandomValues(new Uint8Array(8)), code = "PL" + [...b].map(x => Core.CODE_CHARS[x % Core.CODE_CHARS.length]).join("");
    if (!Core.orderCode(code, true) || Core.orderCode(code, true) !== code) continue; // needs a digit and a letter
    if (!(await env.DB.prepare("SELECT 1 FROM orders WHERE code = ?").bind(code).first())) return code;
  }
  no(503, "db_down");
}
/** Places an order. The browser sends what the customer chose and the total it showed; the server works out everything
    again. A total that differs (the menu or a promo code changed meanwhile) is refused, so nobody pays an amount they did not see. */
export async function createOrder(env, b) {
  const f = { name: b.name, phone: b.phone, mode: b.mode, address: b.address || "", slot: b.slot || "", payment: b.payment, note: b.note || "" };
  if (!fits(f.name, SHOP_LIMITS.name) || !fits(f.phone, SHOP_LIMITS.phone) || !fits(f.address, SHOP_LIMITS.address) || !fits(f.note, SHOP_LIMITS.note) || !fits(f.slot, 19) ||
      !["pickup", "delivery"].includes(f.mode) || !["cash", "bank"].includes(f.payment) || !Array.isArray(b.lines) || !b.lines.length || b.lines.length > SHOP_LIMITS.lines ||
      (b.promo != null && !fits(b.promo, 15)) || !int(b.expect, 0, 1e9)) no(400, "bad_request");
  const fields = Core.validateCheckout(f);
  if (Object.keys(fields).length) no(400, "invalid", { fields: Object.keys(fields) });
  const delivery = f.mode === "delivery", now = Core.nowVN();
  const shop = await shopData(env, true), menu = menuFor(shop, false);
  const lines = b.lines.map(l => checkLine(menu, l));
  if (!lines.every(Boolean)) no(409, "changed");
  const promo = typeof b.promo === "string" ? b.promo.trim().toUpperCase() : "";
  const tot = Core.totals(menu, shop.promos, lines, promo, delivery);
  if ((promo && (tot.promoError || !tot.promo)) || tot.total !== b.expect) no(409, "changed", { total: tot.total });
  if (tot.cups > SHOP_LIMITS.cups) no(400, "bad_request");
  let slot = 0;
  if (!delivery) { // a pickup time the checkout offered: one of the next slots, or one that was offered up to 15 minutes ago
    slot = Core.parseVN(f.slot);
    const offered = new Set(Core.pickupSlots(menu, now).slots.concat(Core.pickupSlots(menu, now - 15 * 60000).slots));
    if (!offered.has(slot)) no(400, "invalid", { fields: ["slot"] });
  }
  const active = (await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status IN ('new', 'preparing') AND created_at >= ?").bind(Core.fmtVN(now - DAY)).first()).n;
  const code = await freshCode(env), createdAt = Core.fmtVN(now), readyAt = Core.fmtVN(Core.estimateReady(tot.cups, active, slot, delivery, now));
  const saved = tot.lines.map(l => ({ id: l.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: l.toppings, qty: l.qty, unit: l.unit, note: l.note }));
  await env.DB.prepare(`INSERT INTO orders (code, created_at, status, demo, mode, payment, promo, subtotal, discount, delivery_fee, total, ready_at, slot, lines, name, phone, address, note)
    VALUES (?, ?, 'new', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(code, createdAt, f.mode, f.payment, tot.discount ? tot.promo.code : "", tot.subtotal, tot.discount, tot.deliveryFee, tot.total,
    readyAt, delivery ? "" : f.slot, JSON.stringify(saved), text(f.name, SHOP_LIMITS.name), Core.normalizePhone(f.phone), delivery ? text(f.address, SHOP_LIMITS.address) : "", text(f.note, SHOP_LIMITS.note)).run();
  return { code, createdAt, readyAt, status: "new", mode: f.mode, payment: f.payment, promo: tot.discount ? tot.promo.code : "", subtotal: tot.subtotal, discount: tot.discount,
           deliveryFee: tot.deliveryFee, total: tot.total, demo: false, lines: saved.map(({ note, ...l }) => l) };
}

const COLS = "code, created_at, status, demo, mode, payment, promo, subtotal, discount, delivery_fee, total, ready_at, lines";
/** An order as a site page gets it. who: "public" (tracking page and chat), "viewer" (read-only login) or "admin". Only the
    admin gets the name, phone, address, pickup slot and notes; the others get the same order without them. */
function shape(r, who) {
  let lines = []; try { lines = JSON.parse(r.lines); } catch (e) {}
  const o = { code: r.code, createdAt: r.created_at, readyAt: r.ready_at, status: r.status, mode: r.mode, payment: r.payment, promo: r.promo, subtotal: r.subtotal, discount: r.discount,
              deliveryFee: r.delivery_fee, total: r.total, demo: !!r.demo, lines: lines.map(l => ({ id: l.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: l.toppings || [], qty: l.qty, unit: l.unit, ...(who === "admin" ? { note: l.note || "" } : {}) })) };
  if (who === "admin") Object.assign(o, { name: r.name, phone: r.phone, address: r.address, slot: r.slot, note: r.note });
  else if (who === "viewer") Object.assign(o, { name: "", phone: "", address: "", slot: "", note: "", hidden: true });
  return o;
}
export async function getOrder(env, code) {
  const c = Core.orderCode(code, true);
  if (!c) return null;
  const r = await env.DB.prepare(`SELECT ${COLS} FROM orders WHERE code = ?`).bind(c).first();
  return r ? shape(r, "public") : null;
}
/** Every order, newest first, for the admin page. */
export async function listOrders(env, role) {
  await housekeeping(env);
  const { results } = await env.DB.prepare(`SELECT ${COLS}${role === "admin" ? ", name, phone, address, slot, note" : ""} FROM orders ORDER BY created_at DESC LIMIT 20000`).all();
  return results.map(r => shape(r, role));
}
/** The orders for the admin AI: dates, status, amounts, promo codes and drinks only (Core.packOrders keeps nothing else). */
export async function ordersForAI(env) {
  await housekeeping(env);
  const { results } = await env.DB.prepare(`SELECT ${COLS} FROM orders ORDER BY created_at LIMIT 20000`).all();
  return Core.unpackOrders(Core.packOrders(results.map(r => shape(r, "public"))), 20000);
}
export async function setStatus(env, b) {
  const code = Core.orderCode(b.code, true);
  if (!code || !Core.STATUSES.includes(b.status)) no(400, "bad_request");
  const r = await env.DB.prepare("UPDATE orders SET status = ? WHERE code = ?").bind(b.status, code).run();
  if (!r.meta.changes) no(404, "not_found");
  return { code, status: b.status };
}

/* ---------- the menu and promo codes (full admin only) ---------- */
/** "data:image/jpeg;base64,..." of the admin page's photo reader -> the JPEG bytes, or a refusal. */
function jpeg(dataUrl) {
  const m = typeof dataUrl === "string" && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!m || m[1].length > Math.ceil(SHOP_LIMITS.photo / 3) * 4) no(413, "photo_big");
  const bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
  if (bytes.length < 100 || bytes[0] !== 0xFF || bytes[1] !== 0xD8 || bytes[2] !== 0xFF) no(400, "photo_bad");
  return bytes;
}
const known = async (env, id) => typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id) &&
  (Object.hasOwn(Core.byId(MENU), id) || !!(await env.DB.prepare("SELECT 1 FROM added_items WHERE id = ?").bind(id).first()));
/** Price, shown or hidden, or a new photo of one drink or topping. */
export async function updateItem(env, b) {
  if (!(await known(env, b.id))) no(404, "not_found");
  const at = nowText(), base = Core.byId(MENU)[b.id], steps = [];
  if (b.price !== undefined && !int(b.price, 1000, 1000000)) no(400, "bad_request");
  if (b.hidden !== undefined && typeof b.hidden !== "boolean") no(400, "bad_request");
  if (b.price === undefined && b.hidden === undefined && b.photo === undefined) no(400, "bad_request");
  if (b.photo !== undefined) steps.push(env.DB.prepare("INSERT INTO photos (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(b.id, jpeg(b.photo), at));
  if (base) { // a drink of data/menu.js: the change is a row of its own
    if (b.price !== undefined || b.hidden !== undefined) steps.push(env.DB.prepare(`INSERT INTO menu_edits (id, price, hidden, updated_at) VALUES (?1, ?2, COALESCE(?3, 0), ?4)
      ON CONFLICT(id) DO UPDATE SET price = COALESCE(?2, price), hidden = COALESCE(?3, hidden), updated_at = ?4`).bind(b.id, b.price === undefined ? null : b.price, b.hidden === undefined ? null : b.hidden ? 1 : 0, at));
  } else if (b.price !== undefined || b.hidden !== undefined) { // an added drink: change its stored item
    const row = await env.DB.prepare("SELECT item FROM added_items WHERE id = ?").bind(b.id).first(), item = JSON.parse(row.item);
    if (b.price !== undefined) item.price = b.price;
    if (b.hidden !== undefined) { if (b.hidden) item.hidden = true; else delete item.hidden; }
    steps.push(env.DB.prepare("UPDATE added_items SET item = ? WHERE id = ?").bind(JSON.stringify(item), b.id));
  }
  await env.DB.batch(steps); forget();
  return { id: b.id };
}
/** A new drink. The server makes its id from the name and keeps only known fields. */
export async function addItem(env, b) {
  const cats = MENU.categories.map(c => c.id).filter(c => c !== "topping");
  const name = text(b.name, 40), at = nowText();
  if (name.length < 2 || !cats.includes(b.category) || !int(b.price, 1000, 1000000) || ["name_vi", "description", "description_vi"].some(k => b[k] != null && !fits(b[k], 120)) || !fits(b.name, 40)) no(400, "bad_request");
  const count = (await env.DB.prepare("SELECT COUNT(*) AS n FROM added_items").first()).n;
  if (count >= SHOP_LIMITS.added) no(409, "full_items", { max: SHOP_LIMITS.added });
  const shop = await shopData(env, true), taken = new Set(menuFor(shop, true).items.map(i => i.id));
  let id = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "drink";
  while (taken.has(id)) id += "-2";
  const item = { id, category: b.category, name, price: b.price, description: text(b.description, 120), milk: b.milk === true };
  if (b.caffeine === 0) item.caffeine = 0;
  if (text(b.name_vi, 40)) item.name_vi = text(b.name_vi, 40);
  if (text(b.description_vi, 120)) item.description_vi = text(b.description_vi, 120);
  if (b.hot_ok === false || b.category === "smoothie" || b.category === "juice") item.hot_ok = false;
  const steps = [env.DB.prepare("INSERT INTO added_items (id, item, created_at) VALUES (?, ?, ?)").bind(id, JSON.stringify(item), at)];
  if (b.photo != null) steps.push(env.DB.prepare("INSERT OR REPLACE INTO photos (id, data, updated_at) VALUES (?, ?, ?)").bind(id, jpeg(b.photo), at));
  await env.DB.batch(steps); forget();
  return { id };
}
export async function savePromo(env, b) {
  const p = { code: typeof b.code === "string" ? b.code.trim().toUpperCase() : "", kind: b.kind, value: b.value, min_subtotal: b.min_subtotal == null ? 0 : b.min_subtotal, active: b.active !== false };
  if (!/^[A-Z0-9]{3,15}$/.test(p.code) || !["percent", "fixed"].includes(p.kind) || !int(p.min_subtotal, 0, 1e7) || !(p.kind === "percent" ? int(p.value, 1, 90) : int(p.value, 1000, 1e7))) no(400, "bad_request");
  const exists = await env.DB.prepare("SELECT 1 FROM promos WHERE code = ?").bind(p.code).first();
  if (!exists && (await env.DB.prepare("SELECT COUNT(*) AS n FROM promos").first()).n >= SHOP_LIMITS.promos) no(409, "full_promos", { max: SHOP_LIMITS.promos });
  await env.DB.prepare(`INSERT INTO promos (code, kind, value, min_subtotal, active, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET kind = excluded.kind, value = excluded.value, min_subtotal = excluded.min_subtotal, active = excluded.active, updated_at = excluded.updated_at`)
    .bind(p.code, p.kind, p.value, p.min_subtotal, p.active ? 1 : 0, nowText()).run();
  forget();
  return p;
}
export async function photo(env, id) {
  const r = typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id) ? await env.DB.prepare("SELECT data FROM photos WHERE id = ?").bind(id).first() : null;
  return r ? new Uint8Array(r.data) : null;
}

/* ---------- housekeeping: the cron in wrangler.jsonc runs it daily, and every admin read checks the demo dates (1 row) ---------- */
let doneFor = "";
export async function housekeeping(env, force) {
  const now = Core.nowVN(), today = Core.dayKey(now);
  // 1. Demo orders move forward by whole days, so the newest is less than a day old and the dashboard always shows the last
  //    30 days. The number of days already moved is stored, and the update only runs if it is still behind, so two copies
  //    of the Worker at the same moment cannot move them twice.
  const m = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM meta WHERE key IN ('demo_newest', 'demo_shift')").all()).results.map(r => [r.key, r.value]));
  if (m.demo_newest) {
    const want = Math.floor((now - Core.parseVN(m.demo_newest)) / DAY);
    const shift = col => `CASE WHEN ${col} = '' THEN '' ELSE strftime('%Y-%m-%dT%H:%M:%S', ${col}, printf('%+d days', ?1 - (SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'demo_shift'))) END`;
    if (want > (parseInt(m.demo_shift, 10) || 0)) await env.DB.batch([
      env.DB.prepare(`UPDATE orders SET created_at = ${shift("created_at")}, ready_at = ${shift("ready_at")}, slot = ${shift("slot")}
        WHERE demo = 1 AND ?1 > (SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'demo_shift')`).bind(want),
      env.DB.prepare("UPDATE meta SET value = CAST(?1 AS TEXT) WHERE key = 'demo_shift' AND CAST(value AS INTEGER) < ?1").bind(want)
    ]);
  }
  // 2. Orders placed on the site lose their personal details after 7 days and are deleted after 30 (once a day per Worker copy).
  if (doneFor === today && !force) return;
  const erase = Core.fmtVN(now - SHOP_LIMITS.personalDays * DAY), drop = Core.fmtVN(now - SHOP_LIMITS.keepDays * DAY);
  const old = (await env.DB.prepare("SELECT code, lines FROM orders WHERE demo = 0 AND created_at < ? AND (name <> '' OR phone <> '' OR address <> '' OR note <> '' OR lines LIKE '%\"note\":\"_%') LIMIT 500").bind(erase).all()).results;
  const steps = old.map(r => { let ls = []; try { ls = JSON.parse(r.lines).map(l => Object.assign(l, { note: "" })); } catch (e) {}
    return env.DB.prepare("UPDATE orders SET name = '', phone = '', address = '', note = '', lines = ? WHERE code = ?").bind(JSON.stringify(ls), r.code); });
  steps.push(env.DB.prepare("DELETE FROM orders WHERE demo = 0 AND created_at < ?").bind(drop));
  await env.DB.batch(steps);
  doneFor = today;
}
