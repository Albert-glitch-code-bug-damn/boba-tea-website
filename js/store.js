/* Pearlie storage: the ONLY file that reads or writes saved data: the browser's own storage and the shop's database.
 *
 * Kept in this browser, per visitor: the cart and its promo code, the language (js/i18n.js), the chat, the admin session.
 * Shared by everyone, in the shop's database (Cloudflare D1) behind the shop's server (folder worker/): orders, menu
 * changes, added drinks, photos and promo codes. Pages never call the server themselves; they call the functions below.
 * The server checks everything again (prices, totals, who may change what), so nothing here has to be trusted.
 *
 * When the server cannot be reached (or the page was opened by double-click), the menu still works from data/menu.js with
 * the last menu changes this browser saw, Store.status() says what is wrong, and ordering and tracking say so too.
 */
(function () {
  const API = Object.assign({ url: "https://pearlie-chat.pearlie-chat.workers.dev", timeout: 15000 }, window.PEARLIE_API); // PEARLIE_API: only set by the tests
  const web = /^https?:$/.test(location.protocol); // a page opened by double-click may not call the server
  const K = {
    cart: "pearlie.cart.v1", promo: "pearlie.cartPromo.v1", session: "pearlie.adminSession.v2", chat: "pearlie.chat.v1", ownerKey: "pearlie.ownerKey.v1",
    shop: "pearlie.shopCopy.v1" // the last menu changes and promo codes this browser saw: shown at once on the next visit, then refreshed
  };
  // Names of the changes pages can listen to with Store.onChange (they are not storage keys any more).
  const EV = { orders: "pearlie.orders.v1", menu: "pearlie.menuEdits.v1", promos: "pearlie.promos.v1", server: "pearlie.server", session: "pearlie.session" };
  const STATUSES = ["new", "preparing", "ready", "done", "cancelled"];

  const ls = {
    get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode or full: it still works for this page */ } notify(k); },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} notify(k); }
  };
  const ss = {
    get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const listeners = [];
  function notify(key) { listeners.forEach(fn => fn(key)); }
  // The cart changed in another tab: refresh this one too.
  window.addEventListener("storage", e => { if (e.key && e.key.startsWith("pearlie.")) notify(e.key); });

  /* ---------- talking to the server ---------- */
  let health = web ? { ok: null } : { ok: false, reason: "local" }; // null = not known yet
  const SERVER_TROUBLE = ["down", "db_down", "db_limit"];
  function setHealth(h) { if (health.ok !== h.ok || health.reason !== h.reason) { health = h; notify(EV.server); } }
  /** One call. Resolves with the JSON answer, or throws an Error whose .reason says why (and .data holds the answer). */
  async function api(path, body, auth) {
    const fail = (reason, data) => { const e = new Error(reason); e.reason = reason; e.data = data || {}; return e; };
    if (!web) throw fail("local");
    const headers = body ? { "Content-Type": "application/json" } : {};
    if (auth) { const s = session(); if (!s) throw fail("session"); headers.Authorization = "Bearer " + s.token; }
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), API.timeout);
    let r, data;
    try {
      r = await fetch(API.url + path, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, signal: stop.signal, credentials: "omit" });
      data = await r.json();
    } catch (e) { setHealth({ ok: false, reason: "down" }); throw fail("down"); } finally { clearTimeout(timer); }
    if (r.ok && data && data.ok) { setHealth({ ok: true }); return data; }
    const reason = data && typeof data.reason === "string" ? data.reason : "down";
    if (SERVER_TROUBLE.includes(reason) || r.status >= 500 && reason !== "shop_day") setHealth({ ok: false, reason: SERVER_TROUBLE.includes(reason) ? reason : "down" });
    else setHealth({ ok: true });
    if (reason === "session") { ss.set(K.session, null); orders = null; notify(EV.session); }
    throw fail(reason, data);
  }

  /* ---------- menu changes and promo codes ---------- */
  let shop = ls.get(K.shop, null), fresh = false, retry = 15000;
  function loadShop() {
    return api("/api/shop").then(d => {
      const next = { edits: d.edits || {}, added: d.added || [], promos: d.promos || [] }, before = JSON.stringify(shop);
      fresh = true; retry = 15000;
      if (JSON.stringify(next) !== before) {
        const menuChanged = !shop || JSON.stringify([next.edits, next.added]) !== JSON.stringify([shop.edits, shop.added]);
        shop = next; ls.set(K.shop, next);
        if (menuChanged) notify(EV.menu);
        notify(EV.promos);
      }
    }, e => { if (web && SERVER_TROUBLE.includes(e.reason)) { setTimeout(loadShop, retry); retry = Math.min(retry * 2, 300000); } }); // try again later, less and less often
  }
  const ready = loadShop();
  function menuNow(includeHidden) { return Core.applyShop(window.PEARLIE_MENU, shop, includeHidden, API.url); }
  function promosNow() { return shop && Array.isArray(shop.promos) && shop.promos.length ? shop.promos : window.PEARLIE_MENU.promos.map(p => Object.assign({ active: true, min_subtotal: 0 }, p)); }
  /** After an admin change: read the shop data again at once, and tell the pages. */
  const changed = () => api("/api/shop").then(d => { shop = { edits: d.edits || {}, added: d.added || [], promos: d.promos || [] }; ls.set(K.shop, shop); notify(EV.menu); notify(EV.promos); }, () => {});

  /* ---------- admin session ---------- */
  function session() { const s = ss.get(K.session); return s && typeof s.token === "string" && s.until > Date.now() ? s : null; }

  /* ---------- orders (admin page) ---------- */
  let orders = null, ordersAt = 0;
  const STALE = 20000; // the admin list is read again when it is older than this and the page asks for it, or the tab comes back into view
  async function fetchOrders() { const d = await api("/api/admin/orders", null, true); orders = d.orders; ordersAt = Date.now(); return orders; }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !session() || !orders || Date.now() - ordersAt < STALE) return;
    fetchOrders().then(() => notify(EV.orders), () => {});
  });

  window.Store = {
    STATUSES,
    onChange(fn) { listeners.push(fn); },
    /** Resolves once the shop's menu changes and promo codes were read (or could not be). */
    ready,
    /** { ok: true } when the server answers; { ok: false, reason: "local" | "down" | "db_down" | "db_limit" } when it does not; { ok: null } before the first answer. */
    status() { return health; },
    /** true once this page has the current menu changes from the server (not only the copy from the last visit). */
    menuFresh() { return fresh; },
    API_URL: API.url,

    // Menu (with admin changes applied). includeHidden = true for the admin editor.
    async getMenu(includeHidden) { await ready; return menuNow(includeHidden); },
    menuSync(includeHidden) { return menuNow(includeHidden); },
    /** patch: { price } or { hidden } or { photo: "data:image/jpeg;base64,..." }. Full admin only; the server checks it. */
    async updateItem(id, patch) { await api("/api/admin/item", Object.assign({ id }, patch), true); await changed(); },
    async addItem(item) { const d = await api("/api/admin/add-item", item, true); await changed(); return d.id; },

    // Promo codes
    async getPromos() { await ready; return promosNow(); },
    promosSync() { return promosNow(); },
    async savePromo(p) { await api("/api/admin/promo", p, true); await changed(); },

    // Orders. Codes look like PL7K3M9QX2 (demo orders: PL1500). Newest first. Needs a signed-in admin page.
    async listOrders() { if (orders && Date.now() - ordersAt < STALE) return orders; return fetchOrders(); },
    /** One order for the tracking page and the chat, without personal details. null = no such order. */
    async getOrder(code) {
      const c = Core.orderCode(code, true);
      if (!c) return null;
      try { return (await api("/api/order/" + encodeURIComponent(c))).order; } catch (e) { if (e.reason === "not_found") return null; throw e; }
    },
    /** Places an order. The server works out the prices again; if its total differs from order.total, it refuses with reason "changed". */
    async createOrder(order) {
      const body = { name: order.name, phone: order.phone, mode: order.mode, address: order.address, slot: order.slot, payment: order.payment, note: order.note, promo: order.promo, expect: order.total,
        lines: order.lines.map(l => ({ id: l.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: l.toppings, qty: l.qty, note: l.note || "" })) };
      try { return (await api("/api/order", body)).order; } catch (e) { if (e.reason === "changed") await changed(); throw e; }
    },
    async updateStatus(code, status) {
      if (!STATUSES.includes(status)) throw new Error("Unknown status " + status);
      await api("/api/admin/status", { code, status }, true);
      const o = orders && orders.find(x => x.code === code); if (o) o.status = status;
      notify(EV.orders);
    },

    // Cart and its promo code (always on this device)
    getCart() { return ls.get(K.cart, []); },
    setCart(lines) { ls.set(K.cart, lines); },
    getCartPromo() { return ls.get(K.promo, ""); },
    setCartPromo(code) { code ? ls.set(K.promo, code) : ls.del(K.promo); },

    // Chat with the assistant (sessionStorage: forgotten when the tab closes)
    getChat() { return ss.get(K.chat); },
    setChat(c) { ss.set(K.chat, c || null); },

    // Admin sign-in, checked by the server. The session is a signed note from the server, kept for this tab only.
    /** { ok: true, role: "admin" | "viewer" } or { ok: false, reason: "bad_login" | "visitor_minute" | "visitor_day" | "down" | ... } */
    async signIn(user, pass) {
      try {
        const d = await api("/api/login", { user: String(user).trim(), pass: String(pass) });
        ss.set(K.session, { token: d.token, role: d.role, until: Math.min(d.until, Date.now() + 8 * 3600000) }); orders = null;
        return { ok: true, role: d.role };
      } catch (e) { return { ok: false, reason: e.reason }; }
    },
    isSignedIn() { return !!session(); },
    /** "admin" (may change things), "viewer" (the read-only demo) or "" (signed out). */
    role() { const s = session(); return s ? s.role : ""; },
    canEdit() { return this.role() === "admin"; },
    /** Headers that show the server who is signed in (used by the admin AI tab). */
    authHeaders() { const s = session(); return s ? { Authorization: "Bearer " + s.token } : {}; },
    signOut() { ss.set(K.session, null); ss.set(K.ownerKey, null); orders = null; },

    // Owner key of the admin AI (sessionStorage: forgotten when the tab closes or on sign-out). It is checked by the server, never here.
    getOwnerKey() { const k = ss.get(K.ownerKey); return typeof k === "string" ? k : ""; },
    setOwnerKey(k) { ss.set(K.ownerKey, k || null); }
  };
})();
