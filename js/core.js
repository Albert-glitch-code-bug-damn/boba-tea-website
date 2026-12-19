/* Pure logic, no page access: Vietnam time, money, prices, cart totals, promo codes,
   checkout checks, pickup slots, ready-time estimate, menu filters, photo paths. */
(function () {
  const MIN = 60000, HOUR = 3600000, VN_OFFSET = 7 * HOUR; // Vietnam is UTC+7 all year

  /* ---------- time: values are "Vietnam wall clock" milliseconds, read with getUTC* ---------- */
  const pad = n => String(n).padStart(2, "0");
  const nowVN = () => Date.now() + VN_OFFSET;
  function parseVN(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/.exec(s || "");
    return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : NaN;
  }
  function fmtVN(ms) {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
  const hhmm = ms => { const d = new Date(ms); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };
  const dayKey = ms => fmtVN(ms).slice(0, 10);
  const dmy = ms => { const d = new Date(ms); return pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1); };

  /* ---------- money ---------- */
  const vnd = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + " ₫";

  /* ---------- menu + prices ---------- */
  const byId = menu => Object.fromEntries(menu.items.map(i => [i.id, i]));
  /** One cup: base price + size L extra + toppings. Returns null if anything is off the menu. */
  function unitPrice(menu, line) {
    const items = byId(menu), item = items[line.id];
    if (!item || item.category === "topping") return null;
    let p = item.price + (line.size === "L" ? menu.size_l_extra : 0);
    for (const tid of line.toppings || []) {
      if (!items[tid] || items[tid].category !== "topping") return null;
      p += items[tid].price;
    }
    return p;
  }
  /** Lines with the same drink and options are merged into one. */
  const lineKey = l => [l.id, l.size, l.sugar, l.ice, (l.toppings || []).slice().sort().join("+"), (l.note || "").trim()].join("|");
  function addLine(cart, line) {
    const same = cart.find(l => lineKey(l) === lineKey(line));
    if (same) same.qty = Math.min(same.qty + line.qty, 50); else cart.push(line);
    return cart;
  }

  /* ---------- promos + totals ---------- */
  function findPromo(promos, code) {
    const c = String(code || "").trim().toUpperCase();
    return promos.find(p => p.code === c && p.active !== false) || null;
  }
  /** {discount, error, promo}. error is an i18n key + vars, or null. */
  function promoDiscount(promos, code, sub) {
    if (!String(code || "").trim()) return { discount: 0, error: null, promo: null };
    const p = findPromo(promos, code);
    if (!p) return { discount: 0, error: ["promo_invalid", { code: String(code).trim() }], promo: null };
    if (sub < (p.min_subtotal || 0)) return { discount: 0, error: ["promo_min", { code: p.code, min: vnd(p.min_subtotal) }], promo: p };
    const d = p.kind === "percent" ? Math.floor(sub * p.value / 100) : Math.min(p.value, sub);
    return { discount: d, error: null, promo: p };
  }
  function deliveryFee(menu, afterDiscount, delivery) {
    if (!delivery) return 0;
    return afterDiscount >= menu.delivery.free_over ? 0 : menu.delivery.fee;
  }
  /** All money for a cart in VND. Lines whose drink left the menu are returned in `invalid`. */
  function totals(menu, promos, cart, code, delivery) {
    const priced = [], invalid = [];
    for (const l of cart) {
      const u = unitPrice(menu, l);
      if (u == null) invalid.push(l); else priced.push(Object.assign({}, l, { unit: u, total: u * l.qty }));
    }
    const subtotal = priced.reduce((s, l) => s + l.total, 0);
    const pd = promoDiscount(promos, code, subtotal);
    const fee = deliveryFee(menu, subtotal - pd.discount, delivery);
    return { lines: priced, invalid, subtotal, discount: pd.discount, promo: pd.promo, promoError: pd.error,
             deliveryFee: fee, total: subtotal - pd.discount + fee, cups: priced.reduce((s, l) => s + l.qty, 0) };
  }

  /* ---------- checkout ---------- */
  function normalizePhone(raw) {
    let p = String(raw || "").replace(/[\s.\-()]/g, "");
    if (p.startsWith("+84")) p = "0" + p.slice(3);
    else if (p.startsWith("84") && p.length === 11) p = "0" + p.slice(2);
    return p;
  }
  const isValidPhone = raw => /^0(3|5|7|8|9)\d{8}$/.test(normalizePhone(raw));
  /** {field: i18n key} for every problem; {} means the form is fine. */
  function validateCheckout(f) {
    const e = {};
    if (String(f.name || "").trim().length < 2) e.name = "err_name";
    if (!String(f.phone || "").trim()) e.phone = "err_phone_empty";
    else if (!isValidPhone(f.phone)) e.phone = "err_phone";
    if (f.mode === "delivery" && String(f.address || "").trim().length < 10) e.address = "err_address";
    if (f.mode === "pickup" && !f.slot) e.slot = "err_slot";
    return e;
  }
  /** 15-minute pickup slots from 15 minutes from now until last order; tomorrow's if the shop is closed. */
  function pickupSlots(menu, now) {
    now = now == null ? nowVN() : now;
    const [oh, om] = menu.hours.open.split(":").map(Number), [lh, lm] = menu.hours.last_order.split(":").map(Number);
    for (let dOff = 0; dOff < 2; dOff++) {
      const day = new Date(now + dOff * 24 * HOUR);
      const base = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
      const first = base + oh * HOUR + om * MIN + 15 * MIN, last = base + lh * HOUR + lm * MIN;
      let t = Math.max(first, now + 15 * MIN);
      t = Math.ceil(t / (15 * MIN)) * 15 * MIN;
      const slots = [];
      for (; t <= last; t += 15 * MIN) slots.push(t);
      if (slots.length) return { slots, tomorrow: dOff === 1 };
    }
    return { slots: [], tomorrow: false };
  }
  /** Ready time = 5 min + 2 min per cup + 2 min per order ahead (both capped at 10), never before the chosen slot.
      Delivery adds 20 minutes on the road. */
  function estimateReady(cups, activeOrders, slot, delivery, start) {
    start = start == null ? nowVN() : start;
    const ready = start + (5 + 2 * Math.min(cups, 10) + 2 * Math.min(activeOrders, 10)) * MIN;
    return Math.max(ready, slot || 0) + (delivery ? 20 * MIN : 0);
  }

  /* ---------- photos, filters, sorting ---------- */
  /** Photo of a menu item. By rule it is assets/photos/<item id>.jpg, so a new file dropped there is picked up by itself.
      item.photo is only set for photos uploaded on the admin page. "" = no photo (a drink added by an older version). */
  const imageSrc = item => item.photo || (item.added ? "" : "assets/photos/" + item.id + ".jpg");
  /** Lower case, no accents: "Trà đào" -> "tra dao". Used by search and by the assistant. */
  const plain = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const FILTERS = {
    nocaf: i => i.caffeine === 0, hot: i => i.hot_ok !== false, nomilk: i => i.milk === false, under50: i => i.price < 50000
  };
  /** Drinks that pass every chosen filter. Toppings are never filtered out by drink-only rules such as "can be hot". */
  const passes = (item, keys) => keys.every(k => FILTERS[k] && (item.category === "topping" && k === "hot" ? false : FILTERS[k](item)));
  function matchesText(item, query) {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const hay = plain(["name", "name_vi", "description", "description_vi"].map(f => item[f]).concat(item.aka || []).join(" "));
    return words.every(w => hay.includes(w));
  }
  /** Ice setting a drink starts with: "Hot" for cappuccino and egg coffee, otherwise full ice. */
  const defaultIce = item => item.serve === "Hot" && item.hot_ok !== false ? "Hot" : "100%";
  const SUGAR = [0, 30, 50, 70, 100], ICE = ["0%", "30%", "50%", "70%", "100%", "Hot"];
  /** A cart line suggested by the AI, checked against the menu: only known drinks, toppings and options get through.
      Returns a clean line, or null. Used by the chat (js/chatbot.js) and by the server part (worker/). */
  function cleanLine(menu, raw) {
    const item = raw && menu.items.find(i => i.id === raw.id && i.category !== "topping");
    if (!item || item.hidden) return null;
    const tops = (Array.isArray(raw.toppings) ? raw.toppings : []).filter(t => menu.items.some(i => i.id === t && i.category === "topping" && !i.hidden));
    const ice = ICE.includes(raw.ice) ? raw.ice : defaultIce(item), qty = Math.floor(Number(raw.qty));
    return { id: item.id, size: raw.size === "L" ? "L" : "M", sugar: SUGAR.includes(raw.sugar) ? raw.sugar : 100, ice: ice === "Hot" && item.hot_ok === false ? "100%" : ice,
             toppings: [...new Set(tops)], qty: qty >= 1 ? Math.min(qty, 20) : 1, note: "" };
  }
  const SORTS = { menu: null, low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price };

  /* ---------- the shop's shared data (from the database, through the Worker) ---------- */
  /** The menu with the admin's changes: shop = { edits: { id: { price, hidden, photo } }, added: [items] }.
      photoBase (the server's address) is put in front of the photo paths the server gives. Used by js/store.js and by the Worker. */
  function applyShop(base, shop, includeHidden, photoBase) {
    const edits = (shop && shop.edits) || {}, added = (shop && Array.isArray(shop.added)) ? shop.added : [];
    const items = base.items.concat(added.map(i => Object.assign({}, i, { added: true }))).map(i => {
      const e = edits[i.id], out = Object.assign({}, i);
      if (e) {
        if (Number.isInteger(e.price)) out.price = e.price;
        if (e.hidden) out.hidden = true;
        if (typeof e.photo === "string" && e.photo) out.photo = (photoBase || "") + e.photo;
      }
      return out;
    });
    return Object.assign({}, base, { items: includeHidden ? items : items.filter(i => !i.hidden) });
  }
  /** Order codes: "PL" + 8 characters without 0, 1, I, L or O (so they are easy to read out), always with a digit and
      a letter; the demo orders have "PL" + 4 digits. Finds a code in a text and writes it the standard way, or returns "".
      whole = the text must be only a code (the "PL" may be left out). */
  const CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  function orderCode(text, whole) {
    const s = String(text || "");
    const m = whole ? /^\s*(?:pl\s*-?\s*)?(\d{3,6}|(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{8})\s*$/i.exec(s) : /\bpl\s*-?\s*(\d{3,6}|(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{8})\b/i.exec(s);
    return m ? "PL" + m[1].toUpperCase() : "";
  }

  /* ---------- sales figures: one definition for the dashboard (js/pages/admin.js) and the admin AI (worker/) ---------- */
  // Net sales = subtotal - discount. Delivery fees are left out, and so are cancelled orders (except in the status rows).
  const STATUSES = ["new", "preparing", "ready", "done", "cancelled"];
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const GROUPS = ["total", "day", "weekday", "hour", "item", "category", "size", "topping", "promo", "mode", "payment", "status"];
  const noon = day => parseVN(day + "T12:00:00");
  /** The n Vietnam days that end today, oldest first, like the dashboard's "Last 7 days". */
  function lastDays(n, now) {
    const today = dayKey(now == null ? nowVN() : now), out = [];
    for (let i = n - 1; i >= 0; i--) out.push(dayKey(noon(today) - i * 24 * HOUR));
    return out;
  }
  const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(noon(s)) && dayKey(noon(s)) === s;
  /** Figures for the orders between two Vietnam days, both included, grouped one way.
      q: { from, to, by, item, category, promo, mode, payment, weekday, hour, sort, limit }. cat: item id -> category id.
      Order rows: key, orders, cups, net_sales, discount, delivery_fees. With by item, category, size or topping, or with an
      item or category filter, rows count the matching cups instead: key, orders (that contain them), cups, item_sales
      (cup prices with toppings, before order discounts). */
  function salesReport(orders, q, cat) {
    q = q || {}; cat = cat || {};
    const by = GROUPS.includes(q.by) ? q.by : "total", cups = !!(q.item || q.category) || ["item", "category", "size", "topping"].includes(by);
    const from = q.from, to = q.to, days = Math.max(1, Math.round((noon(to) - noon(from)) / (24 * HOUR)) + 1);
    const rows = new Map(), row = k => { if (!rows.has(k)) rows.set(k, { key: k, orders: 0, cups: 0, ...(cups ? { item_sales: 0 } : { net_sales: 0, discount: 0, delivery_fees: 0 }), last: null }); return rows.get(k); };
    if (by === "day") for (let t = noon(from); t <= noon(to); t += 24 * HOUR) row(dayKey(t));
    if (by === "hour") for (let h = 8; h <= 21; h++) row(h);
    const total = { orders: 0, cups: 0, ...(cups ? { item_sales: 0 } : { net_sales: 0, discount: 0, delivery_fees: 0 }) };
    let cancelled = 0;
    for (const o of orders) {
      const at = parseVN(o.createdAt), day = dayKey(at), d = new Date(at);
      if (!(day >= from && day <= to)) continue;
      if ((q.promo != null && q.promo !== "" && (o.promo || "") !== (q.promo === "none" ? "" : q.promo)) || (q.mode && o.mode !== q.mode) || (q.payment && o.payment !== q.payment) ||
          (q.weekday != null && q.weekday !== "" && WEEKDAYS[d.getUTCDay()] !== q.weekday) || (q.hour != null && q.hour !== "" && d.getUTCHours() !== +q.hour)) continue;
      const lines = o.lines.filter(l => (!q.item || l.id === q.item) && (!q.category || cat[l.id] === q.category));
      if (!lines.length) continue;
      if (o.status === "cancelled") { cancelled++; if (by !== "status") continue; }
      const keyOf = { total: () => "all", day: () => day, weekday: () => WEEKDAYS[d.getUTCDay()], hour: () => d.getUTCHours(), promo: () => o.promo || "none",
                      mode: () => o.mode, payment: () => o.payment, status: () => o.status }[by];
      const n = lines.reduce((s, l) => s + l.qty, 0), counted = o.status !== "cancelled";
      if (counted) { total.orders++; total.cups += n; }
      if (cups) {
        const sales = lines.reduce((s, l) => s + l.unit * l.qty, 0);
        if (counted) total.item_sales += sales;
        const keys = keyOf ? [[keyOf(), lines]] : by === "topping" ? lines.flatMap(l => (l.toppings || []).map(t => [t, [l]])) :
          lines.map(l => [by === "item" ? l.id : by === "size" ? l.size : cat[l.id] || "other", [l]]);
        for (const [k, ls] of keys) {
          const r = row(k);
          if (r.last !== o) { r.orders++; r.last = o; }
          r.cups += ls.reduce((s, l) => s + l.qty, 0);
          if (by !== "topping") r.item_sales += ls.reduce((s, l) => s + l.unit * l.qty, 0);
        }
      } else {
        const net = o.subtotal - o.discount, r = row(keyOf());
        if (counted) { total.net_sales += net; total.discount += o.discount; total.delivery_fees += o.deliveryFee; }
        r.orders++; r.cups += n; r.net_sales += net; r.discount += o.discount; r.delivery_fees += o.deliveryFee;
      }
    }
    let list = [...rows.values()].map(({ last, ...r }) => (by === "hour" ? Object.assign(r, { avg_orders_per_day: Math.round(r.orders / days * 100) / 100 }) : r));
    if (by === "topping") list.forEach(r => { delete r.item_sales; });
    const main = cups ? "cups" : "net_sales", sort = q.sort && list.length && q.sort in list[0] ? q.sort : ["day", "hour", "weekday"].includes(by) ? "key" : main;
    const order = by === "weekday" ? k => (WEEKDAYS.indexOf(k) + 6) % 7 : k => k; // weeks start on Monday
    list.sort((a, b) => sort === "key" ? (order(a.key) < order(b.key) ? -1 : 1) : b[sort] - a[sort] || (a.key < b.key ? -1 : 1));
    if (q.limit) list = list.slice(0, Math.max(1, Math.min(+q.limit || 60, 60)));
    return { from, to, days, by, total, cancelled_orders: cancelled, rows: list };
  }
  /** Orders as the admin AI receives them: dates, amounts and drinks only. No code, name, phone, address, slot or note. */
  const packOrders = orders => orders.map(o => [String(o.createdAt).slice(0, 16), o.status, o.mode, o.payment, o.promo || "", o.subtotal, o.discount, o.deliveryFee,
    o.lines.map(l => [l.id, l.size, l.qty, l.unit, (l.toppings || []).slice(0, 10)])]);
  /** The other way, checking every field: anything malformed is dropped. */
  function unpackOrders(list, max) {
    const int = (n, hi) => Number.isInteger(n) && n >= 0 && n <= hi, id = s => typeof s === "string" && /^[a-z0-9-]{1,60}$/.test(s);
    const out = [];
    for (const p of Array.isArray(list) ? list.slice(0, max || 5000) : []) {
      if (!Array.isArray(p) || p.length !== 9 || !Array.isArray(p[8]) || !p[8].length || p[8].length > 30) continue;
      const [at, status, mode, payment, promo, subtotal, discount, deliveryFee, ls] = p;
      if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) || isNaN(parseVN(at)) || !STATUSES.includes(status) || !["pickup", "delivery"].includes(mode) ||
          !["cash", "bank"].includes(payment) || typeof promo !== "string" || !/^[A-Z0-9]{0,15}$/.test(promo) || !int(subtotal, 1e8) || !int(discount, subtotal) || !int(deliveryFee, 1e6)) continue;
      const lines = ls.map(l => Array.isArray(l) && l.length === 5 && id(l[0]) && (l[1] === "M" || l[1] === "L") && int(l[2], 50) && l[2] >= 1 && int(l[3], 1e7) && Array.isArray(l[4]) && l[4].length <= 10 && l[4].every(id)
        ? { id: l[0], size: l[1], qty: l[2], unit: l[3], toppings: l[4] } : null);
      if (lines.every(Boolean)) out.push({ createdAt: at + ":00", status, mode, payment, promo, subtotal, discount, deliveryFee, lines });
    }
    return out;
  }
  /** One CSV cell. Text that starts like a formula gets a leading ' so Excel shows it instead of running it. */
  function csvCell(v) {
    let s = String(v == null ? "" : v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /* ---------- SHA-256 in plain JS, for browsers without crypto.subtle ---------- */
  function sha256Hex(bytes) {
    const K = [], H = [];
    const isPrime = n => { for (let f = 2; f * f <= n; f++) if (n % f === 0) return false; return true; };
    for (let n = 2, i = 0; i < 64; n++) if (isPrime(n)) {
      if (i < 8) H[i] = (Math.pow(n, 1 / 2) * 2 ** 32) | 0;
      K[i++] = (Math.pow(n, 1 / 3) * 2 ** 32) | 0;
    }
    const len = bytes.length, words = [];
    const total = ((len + 9 + 63) >> 6) << 4;
    for (let i = 0; i < total; i++) words[i] = 0;
    for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    words[total - 1] = len * 8;
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let j = 0; j < total; j += 16) {
      const w = words.slice(j, j + 16);
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        if (i >= 16) {
          const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  window.Core = { nowVN, parseVN, fmtVN, hhmm, dayKey, dmy, vnd, byId, unitPrice, lineKey, addLine, findPromo, promoDiscount,
                  deliveryFee, totals, normalizePhone, isValidPhone, validateCheckout, pickupSlots, estimateReady,
                  imageSrc, plain, FILTERS, passes, matchesText, SORTS, defaultIce, cleanLine, sha256Hex, SUGAR, ICE,
                  STATUSES, WEEKDAYS, GROUPS, lastDays, isDay, salesReport, packOrders, unpackOrders, csvCell, applyShop, orderCode, CODE_CHARS };
})();
