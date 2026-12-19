/* Shared page pieces: header with cart count and EN/VI switch, footer, toast, small helpers.
   Each page calls UI.start(render): render() runs now and again whenever the language or saved data changes. */
(function () {
  const { t, field } = I18N;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const page = document.body.dataset.page;

  const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true" width="30" height="30"><circle cx="16" cy="16" r="16" fill="#A4552B"/>' +
    '<path d="M10 11h12l-1.4 12.2a2 2 0 0 1-2 1.8h-5.2a2 2 0 0 1-2-1.8z" fill="#FBF5EC"/><rect x="9" y="9" width="14" height="2.4" rx="1.2" fill="#FBF5EC"/>' +
    '<path d="M18.5 4.5 17 12" stroke="#FBF5EC" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="13.6" cy="21.4" r="1.3" fill="#3B2418"/><circle cx="16.4" cy="22" r="1.3" fill="#3B2418"/><circle cx="18.6" cy="20.6" r="1.3" fill="#3B2418"/></svg>';

  function cartCount() { return Store.getCart().reduce((s, l) => s + l.qty, 0); }

  function header() {
    const link = (href, key, id) => `<a href="${href}" class="nav-link${page === id ? " active" : ""}"${page === id ? ' aria-current="page"' : ""}>${t(key)}</a>`;
    const n = cartCount();
    $("#site-header").innerHTML = `
      <a class="skip" href="#main">${t("skip")}</a>
      <div class="bar">
        <a class="brand" href="index.html" aria-label="Pearlie, ${t("nav_home")}">${LOGO}<span>Pearlie</span></a>
        <nav aria-label="Main">${link("menu.html", "nav_menu", "menu")}${link("track.html", "nav_track", "track")}</nav>
        <div class="bar-end">
          <button type="button" class="lang" id="lang-btn" lang="${I18N.lang === "en" ? "vi" : "en"}" aria-label="${t("lang_label")}: ${t("lang_switch")}">${I18N.lang === "en" ? "VI" : "EN"}</button>
          <a href="cart.html" class="cart-link${page === "cart" ? " active" : ""}" aria-label="${t("nav_cart")}, ${t("cart_count", { n })}">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 7h12l-1.2 12.1a2 2 0 0 1-2 1.9H9.2a2 2 0 0 1-2-1.9z M9 7a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
            <span class="cart-label">${t("nav_cart")}</span><span class="count" aria-hidden="true"${n ? "" : " hidden"}>${n}</span>
          </a>
        </div>
      </div>${serverNote()}`;
    $("#lang-btn").onclick = () => { I18N.setLang(I18N.lang === "en" ? "vi" : "en"); rerender(); };
  }
  /** A plain notice under the header when the shop's server or database cannot be used: browsing still works, ordering does not. */
  function serverNote() {
    const s = Store.status();
    return s.ok === false ? `<p class="server-note" id="server-note" role="status">${t("srv_" + (["local", "down", "db_down", "db_limit"].includes(s.reason) ? s.reason : "down"))}</p>` : "";
  }
  function footer() {
    $("#site-footer").innerHTML = `<p>${t("footer")}</p><p><a href="credits.html">${t("credits")}</a> · <a href="admin.html">${t("nav_admin")}</a></p>`;
  }

  /* ---------- photos and drink cards ---------- */
  const noPhoto = name => `<span class="nophoto"><b>${esc(name)}</b><small>${t("photo_soon")}</small></span>`;
  /** The photo of a menu item, or a plain text tile if it has none. alt stays empty where the name is written next to it. */
  function photo(item, size, alt, eager) {
    const src = Core.imageSrc(item), name = field(item, "name");
    return src ? `<img src="${esc(src)}" alt="${esc(alt || "")}" width="${size}" height="${size}"${eager ? "" : ' loading="lazy"'} data-name="${esc(name)}">` : noPhoto(name);
  }
  // A photo file that is missing or broken turns into the text tile, never into a broken-image icon.
  document.addEventListener("error", e => { const i = e.target; if (i.tagName === "IMG" && i.dataset.name) i.outerHTML = noPhoto(i.dataset.name); }, true);

  /** Card used on the home, menu and drink pages. The whole card opens the drink; "+" adds it with the usual options. */
  function card(i, eager) {
    const topping = i.category === "topping", name = field(i, "name");
    return `<article class="card${topping ? "" : " go"}">${i.badge ? `<span class="badge">${esc(field(i, "badge"))}</span>` : ""}
      ${photo(i, 300, "", eager)}
      <h3>${topping ? esc(name) : `<a href="drink.html?id=${encodeURIComponent(i.id)}">${esc(name)}</a>`}</h3><p>${esc(field(i, "description"))}</p>
      <div class="foot"><span class="price">${topping ? "+" : ""}${Core.vnd(i.price)}</span>${topping ? `<span class="pill">${t("addon")}</span>` : `<button type="button" class="plus" data-quick="${esc(i.id)}" aria-label="${esc(t("quick_add", { name }))}">+</button>`}</div></article>`;
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-quick]");
    if (!b) return;
    const item = Store.menuSync().items.find(i => i.id === b.dataset.quick);
    if (!item) return;
    Store.setCart(Core.addLine(Store.getCart(), { id: item.id, size: "M", sugar: 100, ice: Core.defaultIce(item), toppings: [], qty: 1, note: "" }));
    toast(t("added", { qty: 1, name: field(item, "name") }), { href: "cart.html", text: t("view_cart") });
  });

  let renderFn = () => {};
  const after = [];
  /** fn runs after every render, e.g. when the language changes. Used by the chat window. */
  const onRender = fn => after.push(fn);
  function rerender() {
    document.documentElement.lang = I18N.lang;
    header(); footer();
    $$("[data-i18n]").forEach(e => { e.textContent = t(e.dataset.i18n); });
    $$("[data-i18n-ph]").forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
    renderFn();
    after.forEach(fn => fn());
  }
  function start(fn) {
    renderFn = fn || renderFn;
    rerender();
    // Another tab changed the cart, orders or menu: refresh. Only re-render for keys this page cares about.
    Store.onChange(key => { if (key === "pearlie.cart.v1" || key === "pearlie.server") header(); if (UI.watch.includes(key)) renderFn(); });
  }

  let toastTimer;
  function toast(msg, link) {
    let box = $("#toast");
    if (!box) { box = document.createElement("div"); box.id = "toast"; box.setAttribute("role", "status"); document.body.appendChild(box); }
    box.innerHTML = esc(msg) + (link ? ` <a href="${link.href}">${esc(link.text)}</a>` : "");
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove("show"), 4000);
  }

  /** "Size L · 50% sugar · 70% ice · Egg Pudding" */
  function optionsText(line, menu) {
    const items = Core.byId(menu);
    const tops = (line.toppings || []).map(id => items[id] ? field(items[id], "name") : id).join(", ") || t("no_toppings");
    const ice = line.ice === "Hot" ? t("hot") : t("ice_pct", { n: line.ice });
    return `${t("size")} ${line.size} · ${t("sugar_pct", { n: line.sugar })} · ${ice} · ${tops}`;
  }
  /** A two-click button: first click arms it, second click within 4 s runs fn. Avoids browser confirm() pop-ups. */
  function confirmButton(btn, armedKey, fn) {
    let armed = false, timer;
    const label = btn.textContent;
    btn.addEventListener("click", () => {
      if (!armed) {
        armed = true; btn.textContent = t(armedKey); btn.classList.add("armed");
        timer = setTimeout(() => { armed = false; btn.textContent = label; btn.classList.remove("armed"); }, 4000);
        return;
      }
      clearTimeout(timer); armed = false; btn.classList.remove("armed"); fn();
    });
  }
  const statusLabel = s => t("st_" + s);
  const param = name => new URLSearchParams(location.search).get(name);

  window.UI = { esc, $, $$, start, rerender, header, toast, optionsText, confirmButton, statusLabel, param, photo, card, onRender, watch: [] };
})();
