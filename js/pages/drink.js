/* Drink detail: size, sugar, ice (or hot), toppings, quantity, note, live price, add to cart. */
(function () {
  const { t, field } = I18N, { esc, $, $$ } = UI;
  UI.watch = ["pearlie.menuEdits.v1"];
  const id = UI.param("id");
  // The choices survive a language switch or a menu refresh.
  const pick = { size: "M", sugar: 100, ice: null, toppings: [], qty: 1, note: "" };

  function price(menu) { return (Core.unitPrice(menu, Object.assign({ id }, pick)) || 0) * pick.qty; }
  function chips(name, values, label, disabled) {
    return values.map(v => `<label class="chip"><input type="radio" name="${name}" value="${v}"${String(pick[name]) === String(v) ? " checked" : ""}${disabled && disabled(v) ? " disabled" : ""}><span>${label(v)}</span></label>`).join("");
  }

  UI.start(() => {
    const menu = Store.menuSync();
    const item = menu.items.find(i => i.id === id && i.category !== "topping");
    const main = document.getElementById("main");
    if (!item) {
      main.innerHTML = `<div class="empty"><h1>${t("not_found_drink")}</h1><a class="btn" href="menu.html">${t("back_menu")}</a></div>`;
      return;
    }
    document.title = field(item, "name") + " · Pearlie";
    const hotOk = item.hot_ok !== false;
    if (!pick.ice || (!hotOk && pick.ice === "Hot")) pick.ice = Core.defaultIce(item);
    const tops = menu.items.filter(i => i.category === "topping");
    pick.toppings = pick.toppings.filter(x => tops.some(tp => tp.id === x));
    const credit = item.credit ? `<p class="credit">${t("photo_by")}: ${esc(item.credit.author)}, ${esc(item.credit.license || "")}${item.credit.source ? `, <a href="${esc(item.credit.source)}" rel="noopener">${esc(item.credit.site)}</a>` : ""}</p>` : "";
    const facts = [item.caffeine == null ? "" : t("caf" + item.caffeine), item.milk == null ? "" : t(item.milk ? "has_milk" : "f_nomilk"), t(hotOk ? "f_hot" : "cold_only")].filter(Boolean);
    // Same category first, then drinks that share a taste.
    const like = i => (i.category === item.category ? 3 : 0) + (i.taste || []).filter(x => (item.taste || []).includes(x)).length;
    const also = menu.items.filter(i => i.category !== "topping" && i.id !== id).sort((a, b) => like(b) - like(a)).slice(0, 4);
    main.innerHTML = `
      <a class="back" href="menu.html">← ${t("back_menu")}</a>
      <div class="drink fade">
        <div class="pic">${UI.photo(item, 420, field(item, "name"), true)}${credit}</div>
        <form id="f" novalidate>
          ${item.badge ? `<span class="pill">${esc(field(item, "badge"))}</span>` : ""}
          <h1>${esc(field(item, "name"))}</h1>
          <p class="lead">${esc(field(item, "description"))}</p>
          <p class="facts">${facts.map(f => `<span class="pill">${esc(f)}</span>`).join("")}</p>
          <p class="price" style="font-size:1.25rem">${Core.vnd(item.price)}</p>
          <fieldset><legend>${t("size")}</legend><div class="chips">${chips("size", ["M", "L"], v => `${v} · ${t(v === "M" ? "size_m" : "size_l")} <small>${v === "L" ? "+" + Core.vnd(menu.size_l_extra) : ""}</small>`)}</div></fieldset>
          <fieldset><legend>${t("sugar")}</legend><div class="chips">${chips("sugar", Core.SUGAR, v => v + "%")}</div></fieldset>
          <fieldset><legend>${t("ice")}${hotOk ? "" : ` <small>· ${t("hot_no")}</small>`}</legend><div class="chips">${chips("ice", Core.ICE, v => v === "Hot" ? "🔥 " + t("hot") : v, v => v === "Hot" && !hotOk)}</div></fieldset>
          <fieldset><legend>${t("toppings")} <small>· ${t("toppings_hint")}</small></legend><div class="chips">
            ${tops.map(tp => `<label class="chip"><input type="checkbox" name="top" value="${tp.id}"${pick.toppings.includes(tp.id) ? " checked" : ""}><span>${esc(field(tp, "name"))} <small>+${Core.vnd(tp.price)}</small></span></label>`).join("")}
          </div></fieldset>
          <fieldset><legend id="qty-l">${t("quantity")}</legend>
            <div class="qty" role="group" aria-labelledby="qty-l"><button type="button" id="minus" aria-label="${t("less")}">−</button><output id="qty" aria-live="polite">${pick.qty}</output><button type="button" id="plus" aria-label="${t("more")}">+</button></div>
          </fieldset>
          <div class="field"><label for="note">${t("barista_note")}</label><input id="note" type="text" maxlength="120" placeholder="${t("barista_ph")}" value="${esc(pick.note)}"></div>
          <div class="addbar"><button class="btn block" type="submit" id="add"></button></div>
        </form>
      </div>
      <section aria-labelledby="also-h" style="margin-top:36px"><div class="section-head"><h2 id="also-h">${t("also")}</h2></div><div class="grid">${also.map(i => UI.card(i)).join("")}</div></section>`;
    const refresh = () => { $("#add").textContent = t("add_to_cart", { amount: Core.vnd(price(menu)) }); $("#qty").textContent = pick.qty; };
    $$('input[type=radio]').forEach(r => r.addEventListener("change", () => { pick[r.name] = r.name === "sugar" ? +r.value : r.value; refresh(); }));
    $$('input[name=top]').forEach(c => c.addEventListener("change", () => { pick.toppings = $$('input[name=top]:checked').map(x => x.value); refresh(); }));
    $("#minus").onclick = () => { pick.qty = Math.max(1, pick.qty - 1); refresh(); };
    $("#plus").onclick = () => { pick.qty = Math.min(20, pick.qty + 1); refresh(); };
    $("#note").addEventListener("input", e => { pick.note = e.target.value; });
    $("#f").addEventListener("submit", e => {
      e.preventDefault();
      const line = { id, size: pick.size, sugar: pick.sugar, ice: pick.ice, toppings: pick.toppings.slice(), qty: pick.qty, note: pick.note.trim() };
      Store.setCart(Core.addLine(Store.getCart(), line));
      UI.header();
      UI.toast(t("added", { qty: pick.qty, name: field(item, "name") }), { href: "cart.html", text: t("view_cart") });
      pick.qty = 1; pick.note = ""; $("#note").value = ""; refresh();
    });
    refresh();
  });
})();
