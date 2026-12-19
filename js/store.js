/* Pearlie storage: the ONLY file that reads or writes saved data.
 *
 * Today everything lives in this browser (localStorage + sessionStorage).
 * To move to a real database such as Supabase, rewrite the functions in this file
 * with the same names and return values; no page needs to change. That is why the
 * shared-data functions (menu, promos, orders, sign-in) already return Promises.
 * Cart and language stay on the device even with a real database.
 */
(function () {
  const K = {
    orders: "pearlie.orders.v1", menu: "pearlie.menuEdits.v1", promos: "pearlie.promos.v1",
    cart: "pearlie.cart.v1", promo: "pearlie.cartPromo.v1", session: "pearlie.adminSession.v1",
    demoVersion: "pearlie.demoVersion.v1", chat: "pearlie.chat.v1", ownerKey: "pearlie.ownerKey.v1"
  };
  // Raise this number whenever data/demo-orders.js changes: browsers that still hold the old demo orders
  // then swap them for the new ones. Orders placed by the customer are kept.
  const DEMO_VERSION = 3;
  // SHA-256 of "username:password". The password itself is never stored in the site.
  const ADMIN_HASH = "206763ee0a4ad2dbd8992c73eb1d69dd7b259c2d1f1c6884949fb7da31e44e17";
  const SESSION_HOURS = 8;
  const DAY = 86400000;
  const STATUSES = ["new", "preparing", "ready", "done", "cancelled"];

  const ls = {
    get(k, fallback) {
      try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(k, v) { localStorage.setItem(k, JSON.stringify(v)); notify(k); }, // may throw QuotaExceededError: callers report it
    del(k) { try { localStorage.removeItem(k); } catch (e) {} notify(k); }
  };
  const listeners = [];
  function notify(key) { listeners.forEach(fn => fn(key)); }
  // Changes made in another tab (e.g. admin changes a status) reach this tab too.
  window.addEventListener("storage", e => { if (e.key && e.key.startsWith("pearlie.")) notify(e.key); });

  /* ---------- demo orders ---------- */
  // Move demo orders forward by whole days so the newest one is less than a day old:
  // the dashboard then always shows the last 30 days, whenever the site is opened.
  function shiftDemo(orders) {
    const demo = orders.filter(o => o.demo);
    if (!demo.length) return false;
    const newest = Math.max(...demo.map(o => Core.parseVN(o.createdAt)));
    const days = Math.floor((Core.nowVN() - newest) / DAY);
    if (days < 1) return false;
    demo.forEach(o => { o.createdAt = Core.fmtVN(new Date(Core.parseVN(o.createdAt) + days * DAY)); });
    return true;
  }
  /** The demo file is 300 KB, so it is loaded only when a page first needs orders, not on every page. */
  let demoLoading = null;
  function loadDemo() {
    if (window.PEARLIE_DEMO_ORDERS) return Promise.resolve();
    if (ls.get(K.orders, null) && ls.get(K.demoVersion, 0) === DEMO_VERSION) return Promise.resolve(); // already saved here
    if (!demoLoading) demoLoading = new Promise(resolve => {
      const s = document.createElement("script");
      s.src = "data/demo-orders.js"; s.onload = resolve;
      s.onerror = () => { demoLoading = null; resolve(); }; // the shop still works without demo orders
      document.head.appendChild(s);
    });
    return demoLoading;
  }
  function freshDemo() {
    const copy = JSON.parse(JSON.stringify(window.PEARLIE_DEMO_ORDERS));
    shiftDemo(copy);
    return copy;
  }
  async function allOrders() {
    await loadDemo();
    let orders = ls.get(K.orders, null);
    const stale = ls.get(K.demoVersion, 0) !== DEMO_VERSION;
    if ((!orders || stale) && window.PEARLIE_DEMO_ORDERS) {
      orders = freshDemo().concat((orders || []).filter(o => !o.demo));
      save(orders); ls.set(K.demoVersion, DEMO_VERSION);
    } else if (orders && shiftDemo(orders)) save(orders);
    return orders || [];
  }
  const save = orders => ls.set(K.orders, orders);

  /* ---------- menu + promos ---------- */
  function edits() { return ls.get(K.menu, { items: {}, added: [] }); }
  function menuNow(includeHidden) {
    const base = window.PEARLIE_MENU, e = edits();
    const items = base.items.concat(e.added.map(i => Object.assign({ added: true }, i))).map(i => Object.assign({}, i, e.items[i.id] || {}));
    return Object.assign({}, base, { items: includeHidden ? items : items.filter(i => !i.hidden) });
  }
  function promosNow() {
    return ls.get(K.promos, null) || window.PEARLIE_MENU.promos.map(p => Object.assign({ active: true, min_subtotal: 0 }, p));
  }

  /* ---------- admin sign-in ---------- */
  async function sha256(text) {
    const bytes = new TextEncoder().encode(text);
    if (window.crypto && crypto.subtle) {
      try {
        const buf = await crypto.subtle.digest("SHA-256", bytes);
        return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
      } catch (e) { /* fall through to the plain-JS version */ }
    }
    return Core.sha256Hex(bytes);
  }

  window.Store = {
    STATUSES,
    onChange(fn) { listeners.push(fn); },

    // Menu (with admin edits applied). includeHidden = true for the admin editor.
    async getMenu(includeHidden) { return menuNow(includeHidden); },
    menuSync(includeHidden) { return menuNow(includeHidden); },
    async updateItem(id, patch) {
      const e = edits();
      const added = e.added.find(i => i.id === id);
      if (added) Object.assign(added, patch); else e.items[id] = Object.assign(e.items[id] || {}, patch);
      ls.set(K.menu, e);
    },
    async addItem(item) { const e = edits(); e.added.push(item); ls.set(K.menu, e); },

    // Promo codes
    async getPromos() { return promosNow(); },
    promosSync() { return promosNow(); },
    async savePromo(p) {
      const list = promosNow(), i = list.findIndex(x => x.code === p.code);
      if (i >= 0) list[i] = p; else list.push(p);
      ls.set(K.promos, list);
    },

    // Orders. Codes look like PL1688. Newest first.
    async listOrders() { return (await allOrders()).slice().sort((a, b) => b.createdAt < a.createdAt ? -1 : 1); },
    async getOrder(code) {
      const c = String(code || "").trim().toUpperCase();
      return (await allOrders()).find(o => o.code === c) || null;
    },
    async createOrder(order) {
      const orders = await allOrders();
      const n = orders.reduce((m, o) => Math.max(m, parseInt(o.code.slice(2), 10) || 0), 1000) + 1;
      const saved = Object.assign({}, order, { code: "PL" + n, status: "new", demo: false });
      save(orders.concat(saved));
      return saved;
    },
    async updateStatus(code, status) {
      if (!STATUSES.includes(status)) throw new Error("Unknown status " + status);
      const orders = await allOrders(), o = orders.find(x => x.code === code);
      if (!o) throw new Error("No order " + code);
      o.status = status;
      save(orders);
    },

    // Cart and its promo code (always on this device)
    getCart() { return ls.get(K.cart, []); },
    setCart(lines) { ls.set(K.cart, lines); },
    getCartPromo() { return ls.get(K.promo, ""); },
    setCartPromo(code) { code ? ls.set(K.promo, code) : ls.del(K.promo); },

    // Chat with the assistant (sessionStorage: forgotten when the tab closes)
    getChat() { try { return JSON.parse(sessionStorage.getItem(K.chat)) || null; } catch (e) { return null; } },
    setChat(c) { try { c ? sessionStorage.setItem(K.chat, JSON.stringify(c)) : sessionStorage.removeItem(K.chat); } catch (e) { /* chat still works, it is just not remembered */ } },

    // Admin session (sessionStorage: ends when the tab closes)
    async signIn(user, pass) {
      const ok = (await sha256(String(user).trim().toLowerCase() + ":" + pass)) === ADMIN_HASH;
      if (ok) sessionStorage.setItem(K.session, JSON.stringify({ user: "admin", until: Date.now() + SESSION_HOURS * 3600000 }));
      return ok;
    },
    isSignedIn() {
      try { const s = JSON.parse(sessionStorage.getItem(K.session)); return !!s && s.until > Date.now(); } catch (e) { return false; }
    },
    signOut() { sessionStorage.removeItem(K.session); try { sessionStorage.removeItem(K.ownerKey); } catch (e) {} },

    // Owner key of the admin AI (sessionStorage: forgotten when the tab closes or on sign-out). It is checked by the server, never here.
    getOwnerKey() { try { return sessionStorage.getItem(K.ownerKey) || ""; } catch (e) { return ""; } },
    setOwnerKey(k) { try { k ? sessionStorage.setItem(K.ownerKey, k) : sessionStorage.removeItem(K.ownerKey); } catch (e) { /* kept for this page only */ } }
  };
})();
