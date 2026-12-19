/* Checkout: details, pickup slot or delivery address, payment, validation, place the order.
   The shop's server works out the prices again and gives the order its code (js/store.js, worker/src/shop.js). */
(function () {
  const { t, field } = I18N, { esc, $, $$ } = UI;
  UI.watch = ["pearlie.menuEdits.v1", "pearlie.promos.v1"];
  const form = { name: "", phone: "", mode: "pickup", slot: "", address: "", payment: "cash", note: "" };
  let errors = {}, busy = false, failed = "";
  /** What a refusal of the server means for the customer (reasons from worker/src/shop.js and worker/src/index.js). */
  const WHY = { changed: "err_changed", invalid: "err_invalid", visitor_minute: "err_rate", visitor_day: "err_rate_day", shop_day: "err_shop_day", db_limit: "err_db_limit", local: "err_local", bad_request: "err_save" };

  /** A placeholder QR-like pattern. It is decoration only, not a payable code. */
  function qr() {
    let cells = "", seed = 7;
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      seed = (seed * 9301 + 49297) % 233280;
      const on = finder ? (x % 6 === 0 || y % 6 === 0 || (x % 20 > 1 && x % 20 < 5 && y % 20 > 1 && y % 20 < 5) || (x > 15 && x < 19 && y > 1 && y < 5) || (x > 1 && x < 5 && y > 15 && y < 19) || x === 20 || y === 20) && !(x > 6 && x < 14) && !(y > 6 && y < 14)
                        : seed / 233280 > 0.52;
      if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    }
    return `<svg width="104" height="104" viewBox="0 0 21 21" role="img" aria-label="${t("qr_title")}" shape-rendering="crispEdges"><g fill="#2E1F17">${cells}</g></svg>`;
  }
  const err = k => errors[k] ? t(errors[k]) : "";
  const inv = k => errors[k] ? ' aria-invalid="true"' : "";

  UI.start(render);
  function render() {
    const menu = Store.menuSync(), promos = Store.promosSync(), cart = Store.getCart();
    const tot = Core.totals(menu, promos, cart, Store.getCartPromo(), form.mode === "delivery");
    const main = document.getElementById("main");
    if (!tot.lines.length) {
      main.innerHTML = `<h1>${t("checkout")}</h1><div class="panel empty"><h2>${t("nothing_t")}</h2><p>${t("nothing")}</p><a class="btn" href="menu.html">${t("browse")}</a></div>`;
      return;
    }
    const { slots, tomorrow } = Core.pickupSlots(menu);
    if (form.slot && !slots.some(s => Core.fmtVN(s) === form.slot)) form.slot = "";
    const items = Core.byId(menu);
    const d = menu.delivery;
    const radio = (name, v, label, cap) => `<label class="chip${cap ? " wide" : ""}"><input type="radio" name="${name}" value="${v}"${form[name] === v ? " checked" : ""}><span>${label}${cap ? ` <small>· ${cap}</small>` : ""}</span></label>`;
    main.innerHTML = `
      <h1>${t("checkout")}</h1>
      <div class="two">
        <form class="panel" id="f" novalidate>
          <p class="alert info" id="demo-note">${t("demo_notice")}</p>
          <p class="alert err" id="form-err" role="alert">${failed || (Object.keys(errors).length ? t("fix_fields") : "")}</p>
          <section class="form-section"><h2>${t("your_details")}</h2>
            <div class="form-grid">
              <div class="field"><label for="name">${t("your_name")}</label><input id="name" type="text" autocomplete="name" maxlength="60" value="${esc(form.name)}"${inv("name")} aria-describedby="name-e"><p class="error" id="name-e">${err("name")}</p></div>
              <div class="field"><label for="phone">${t("phone")}</label><input id="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="16" value="${esc(form.phone)}"${inv("phone")} aria-describedby="phone-h phone-e"><p class="hint" id="phone-h">${t("phone_hint")}</p><p class="error" id="phone-e">${err("phone")}</p></div>
            </div></section>
          <section class="form-section"><h2>${t("how")}</h2>
            <fieldset class="chips" aria-label="${t("how")}" style="margin-bottom:14px">${radio("mode", "pickup", "🏪 " + t("pickup"))}${radio("mode", "delivery", "🛵 " + t("deliver"))}</fieldset>
            ${form.mode === "pickup" ? `
              ${tomorrow ? `<p class="alert info">${t("closed", { when: t("tomorrow") + " " + (slots[0] ? Core.hhmm(slots[0]) : "") })}</p>` : ""}
              <div class="field"><label for="slot">${t("pickup_time")}</label><select id="slot"${inv("slot")} aria-describedby="slot-e"><option value="">${t("choose")}</option>
                ${slots.map(s => `<option value="${Core.fmtVN(s)}"${form.slot === Core.fmtVN(s) ? " selected" : ""}>${Core.hhmm(s)}${tomorrow ? " · " + t("tomorrow") : ""}</option>`).join("")}</select><p class="error" id="slot-e">${err("slot")}</p>
                <p class="hint">${t("shop_address")}</p></div>` : `
              <div class="field"><label for="address">${t("address")}</label><textarea id="address" autocomplete="street-address" maxlength="200" placeholder="${t("address_ph")}"${inv("address")} aria-describedby="addr-h address-e">${esc(form.address)}</textarea>
                <p class="hint" id="addr-h">${t("fee_note", { fee: Core.vnd(d.fee), free: Core.vnd(d.free_over) })}</p><p class="error" id="address-e">${err("address")}</p></div>`}
          </section>
          <section class="form-section"><h2>${t("payment")}</h2>
            <fieldset class="chips" aria-label="${t("payment")}">${radio("payment", "cash", "💵 " + t("cash"), t("cash_cap"))}${radio("payment", "bank", "🏦 " + t("bank"), t("bank_cap"))}</fieldset>
            ${form.payment === "bank" ? `<div class="qr">${qr()}<div><b>${t("qr_title")}</b><p class="small muted" style="margin:4px 0 0">${t("qr_note")}</p></div></div>` : ""}
          </section>
          <div class="field"><label for="note">${t("order_note")}</label><textarea id="note" maxlength="200">${esc(form.note)}</textarea></div>
          <button class="btn block" type="submit" id="place"${busy ? " disabled" : ""}>${t("place", { amount: Core.vnd(tot.total) })}</button>
        </form>
        <aside class="panel"><h2>${t("summary")}</h2>
          ${tot.invalid.length ? `<p class="alert info">${esc(t("gone", { names: tot.invalid.map(l => { const i = Store.menuSync(true).items.find(x => x.id === l.id); return i ? field(i, "name") : l.id; }).join(", ") }))}</p>` : ""}
          ${tot.lines.map(l => `<div class="mini-line"><span>${l.qty} × ${esc(field(items[l.id], "name"))}<br><span class="small muted">${esc(UI.optionsText(l, menu))}</span></span><span>${Core.vnd(l.total)}</span></div>`).join("")}
          <div style="margin-top:10px">
            <div class="sum-row"><span>${t("subtotal")}</span><span>${Core.vnd(tot.subtotal)}</span></div>
            ${tot.discount ? `<div class="sum-row discount"><span>${t("discount")} (${esc(tot.promo.code)})</span><span>−${Core.vnd(tot.discount)}</span></div>` : ""}
            ${form.mode === "delivery" ? `<div class="sum-row"><span>${t("delivery")}</span><span>${tot.deliveryFee ? Core.vnd(tot.deliveryFee) : t("free")}</span></div>` : ""}
            <div class="sum-row total"><span>${t("total")}</span><span id="total">${Core.vnd(tot.total)}</span></div>
          </div>
          <a class="small" href="cart.html">← ${t("nav_cart")}</a></aside>
      </div>`;

    ["name", "phone", "address", "note"].forEach(k => { const el = $("#" + k); if (el) el.addEventListener("input", () => { form[k] = el.value; }); });
    if ($("#slot")) $("#slot").addEventListener("change", e => { form.slot = e.target.value; });
    $$('input[name=mode], input[name=payment]').forEach(r => r.addEventListener("change", () => { form[r.name] = r.value; delete errors.address; delete errors.slot; render(); $(`input[name=${r.name}][value=${r.value}]`).focus(); }));
    $("#f").addEventListener("submit", e => { e.preventDefault(); place(menu, promos, cart); });
  }

  async function place(menu, promos, cart) {
    if (busy) return;
    failed = "";
    errors = Core.validateCheckout(form);
    if (Object.keys(errors).length) {
      render();
      const first = ["name", "phone", "slot", "address"].find(k => errors[k]);
      $("#" + first).focus();
      return;
    }
    busy = true;
    const delivery = form.mode === "delivery";
    const tot = Core.totals(menu, promos, cart, Store.getCartPromo(), delivery);
    const order = { // the server sets the time, the ready time, the code and the status
      name: form.name.trim(), phone: Core.normalizePhone(form.phone), mode: form.mode,
      address: delivery ? form.address.trim() : "", slot: delivery ? "" : form.slot, payment: form.payment, note: form.note.trim(),
      subtotal: tot.subtotal, discount: tot.discount, deliveryFee: tot.deliveryFee, total: tot.total,
      promo: tot.discount ? tot.promo.code : "",
      lines: tot.lines.map(l => ({ id: l.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: l.toppings, qty: l.qty, unit: l.unit, note: l.note || "" }))
    };
    try {
      const saved = await Store.createOrder(order);
      Store.setCart([]); Store.setCartPromo("");
      location.href = "track.html?code=" + encodeURIComponent(saved.code) + "&new=1";
    } catch (e) {
      busy = false; failed = t(WHY[e.reason] || (e.reason === "down" || e.reason === "db_down" ? "err_down" : "err_save"));
      if (e.reason === "invalid") (e.data.fields || []).forEach(k => { errors[k] = k === "slot" ? "err_slot" : "fix_fields"; });
      render(); $("#form-err").scrollIntoView({ block: "center" });
    }
  }
})();
