/* Cart: change quantity, remove, clear, promo code, totals. */
(function () {
  const { t, field } = I18N, { esc, $ } = UI;
  UI.watch = ["pearlie.cart.v1", "pearlie.menuEdits.v1", "pearlie.promos.v1", "pearlie.cartPromo.v1"];
  let promoMsg = null, typed = null, gone = "";

  function summary(tot) {
    return `<div class="sum-row"><span>${t("subtotal")}</span><span>${Core.vnd(tot.subtotal)}</span></div>
      ${tot.discount ? `<div class="sum-row discount"><span>${t("discount")} (${esc(tot.promo.code)})</span><span>−${Core.vnd(tot.discount)}</span></div>` : ""}
      <div class="sum-row total"><span>${t("total")}</span><span id="total">${Core.vnd(tot.total)}</span></div>`;
  }
  UI.start(render);
  function render() {
    const menu = Store.menuSync(), promos = Store.promosSync();
    let cart = Store.getCart();
    const code = Store.getCartPromo();
    let tot = Core.totals(menu, promos, cart, code, false);
    if (tot.invalid.length && Store.menuFresh()) { // a drink or topping was taken off the menu: drop it and say so (only once the current menu is known)
      const all = Core.byId(Store.menuSync(true));
      gone = t("gone", { names: [...new Set(tot.invalid.map(l => all[l.id] ? field(all[l.id], "name") : l.id))].join(", ") });
      cart = cart.filter(l => !tot.invalid.includes(l));
      tot = Core.totals(menu, promos, cart, code, false);
      Store.setCart(cart);
    }
    const notice = gone ? `<p class="alert info" role="status" id="gone">${esc(gone)}</p>` : "";
    const main = document.getElementById("main");
    if (!cart.length) {
      main.innerHTML = `<h1>${t("your_cart")}</h1>${notice}<div class="panel empty fade">
        <svg width="72" height="72" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1.2 12.1a2 2 0 0 1-2 1.9H9.2a2 2 0 0 1-2-1.9z M9 7a3 3 0 0 1 6 0" fill="none" stroke="#C9A98C" stroke-width="1.5" stroke-linejoin="round"/></svg>
        <h2>${t("empty_cart_t")}</h2><p>${t("empty_cart")}</p><a class="btn" href="menu.html">${t("browse")}</a></div>`;
      return;
    }
    const items = Core.byId(menu);
    const label = p => p.kind === "percent" ? t("pct_off", { n: p.value }) : t("fixed_off", { amount: Core.vnd(p.value) }) + (p.min_subtotal ? ", " + t("min_order", { amount: Core.vnd(p.min_subtotal) }) : "");
    let msg = "";
    const safe = vars => Object.fromEntries(Object.entries(vars || {}).map(([k, v]) => [k, esc(v)])); // the code is what the visitor typed
    if (tot.promoError) msg = `<p class="error" role="alert">${t(tot.promoError[0], safe(tot.promoError[1]))}</p>`;
    else if (tot.promo) msg = `<p class="alert ok" role="status">${t("promo_applied", { label: esc(label(tot.promo)) })}</p>`;
    if (promoMsg) { msg = `<p class="error" role="alert">${promoMsg}</p>`; }
    main.innerHTML = `
      <h1>${t("your_cart")}</h1>${notice}
      <div class="two">
        <section class="panel" aria-label="${t("your_cart")}">
          ${tot.lines.map((l, i) => `<article class="line">
            ${UI.photo(items[l.id], 72)}
            <div><h3>${esc(field(items[l.id], "name"))}</h3>
              <p class="opts">${esc(UI.optionsText(l, menu))}${l.note ? `<br>${t("note")}: ${esc(l.note)}` : ""}</p>
              <div class="row2">
                <div class="qty" role="group" aria-label="${t("quantity")}"><button type="button" data-dec="${i}" aria-label="${t("less")}">−</button><span>${l.qty}</span><button type="button" data-inc="${i}" aria-label="${t("more")}">+</button></div>
                <span class="small muted">${t("each", { amount: Core.vnd(l.unit) })}</span>
                <b class="line-total">${Core.vnd(l.total)}</b>
                <button type="button" class="linkbtn" data-rm="${i}">${t("remove")}</button>
              </div></div></article>`).join("")}
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:16px">
            <a class="btn ghost small" href="menu.html">+ ${t("add_more")}</a><button type="button" class="btn ghost small" id="clear">${t("clear_cart")}</button></div>
        </section>
        <aside class="panel">
          <h2>${t("summary")}</h2>
          <form class="promo-form" id="pf" novalidate><label for="promo" class="visually-hidden">${t("promo_code")}</label>
            <input id="promo" type="text" placeholder="${t("promo_code")} · ${t("promo_ph")}" value="${esc(typed != null ? typed : code)}" autocomplete="off" maxlength="15">
            ${code ? `<button type="button" class="btn ghost small" id="unpromo">${t("remove_promo")}</button>` : `<button class="btn ghost small" type="submit">${t("apply")}</button>`}</form>
          <div id="promo-msg">${msg}</div>
          ${summary(tot)}
          <p class="small muted" style="margin-top:8px">${t("fee_later")}</p>
          <a class="btn block" href="checkout.html" id="go">${t("to_checkout")} →</a>
        </aside>
      </div>`;
    const change = (i, d) => { gone = ""; cart[i].qty = Math.max(0, Math.min(50, cart[i].qty + d)); Store.setCart(cart.filter(l => l.qty > 0)); };
    UI.$$("[data-inc]").forEach(b => b.onclick = () => change(+b.dataset.inc, 1));
    UI.$$("[data-dec]").forEach(b => b.onclick = () => change(+b.dataset.dec, -1));
    UI.$$("[data-rm]").forEach(b => b.onclick = () => { cart.splice(+b.dataset.rm, 1); Store.setCart(cart); });
    UI.confirmButton($("#clear"), "clear_confirm", () => { Store.setCart([]); Store.setCartPromo(""); });
    $("#pf").addEventListener("submit", e => {
      e.preventDefault();
      const c = $("#promo").value.trim().toUpperCase();
      promoMsg = null; typed = c;
      if (!c) return;
      const r = Core.promoDiscount(promos, c, tot.subtotal);
      // Unknown codes are not saved; a known code below its minimum is saved so it applies once the cart grows.
      if (!r.promo) { promoMsg = t(r.error[0], Object.fromEntries(Object.entries(r.error[1] || {}).map(([k, v]) => [k, esc(v)]))); render(); $("#promo").focus(); return; }
      typed = null;
      Store.setCartPromo(r.promo.code);
    });
    if ($("#unpromo")) $("#unpromo").onclick = () => { promoMsg = null; typed = ""; Store.setCartPromo(""); };
    promoMsg = null; typed = null;
  }
})();
