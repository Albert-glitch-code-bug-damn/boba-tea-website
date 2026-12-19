/* Track an order by its code. Also the confirmation page after checkout (?new=1). Updates live when staff change the status. */
(function () {
  const { t, field } = I18N, { esc, $ } = UI;
  let code = (UI.param("code") || "").toUpperCase();
  const newCode = UI.param("new") === "1" ? code : null; // show "thank you" only for the order just placed
  const STEPS = ["new", "preparing", "ready", "done"];

  async function show() {
    const box = $("#result");
    if (!code) { box.innerHTML = ""; return; }
    const o = await Store.getOrder(code);
    if (!o) { box.innerHTML = `<p class="alert err" role="alert">${t("not_found", { code: esc(code) })}</p>`; return; }
    const menu = Store.menuSync(true), items = Core.byId(menu);
    const idx = STEPS.indexOf(o.status);
    const tracker = o.status === "cancelled" ? `<p class="alert err">${t("cancelled_msg")}</p>` :
      `<ol class="tracker" aria-label="${t("status")}">${STEPS.map((s, i) => `<li class="${i < idx || o.status === "done" ? "done" : i === idx ? "now" : ""}"${i === idx ? ' aria-current="step"' : ""}><div class="dot" aria-hidden="true">${i < idx || o.status === "done" ? "✓" : i + 1}</div>${UI.statusLabel(s)}</li>`).join("")}</ol>`;
    const eta = o.readyAt ? Core.hhmm(Core.parseVN(o.readyAt)) + (Core.dayKey(Core.parseVN(o.readyAt)) !== Core.dayKey(Core.parseVN(o.createdAt)) ? " · " + t("tomorrow") : "") : "";
    const name = l => items[l.id] ? field(items[l.id], "name") : l.id;
    box.innerHTML = `
      ${o.code === newCode ? `<div class="alert ok fade"><b>${t("thanks_t")}</b> ${t("thanks")}</div>` : ""}
      <article class="panel order-card fade" aria-live="polite">
        <div class="order-head"><div><div class="muted small">${t("order_code")}</div><div class="code" id="code">${esc(o.code)}</div>
          <button type="button" class="linkbtn small" id="copy">${t("copy")}</button></div>
          <span class="st st-${esc(o.status)}" id="status">${UI.statusLabel(o.status)}</span></div>
        ${tracker}
        <dl class="kv">
          <dt>${t("placed")}</dt><dd>${Core.dmy(Core.parseVN(o.createdAt))} ${Core.hhmm(Core.parseVN(o.createdAt))}</dd>
          ${eta && o.status !== "cancelled" && o.status !== "done" ? `<dt>${t(o.mode === "delivery" ? "eta_delivery" : "eta_pickup")}</dt><dd>${eta}</dd>` : ""}
          <dt>${t("name")}</dt><dd>${esc(o.name)}</dd>
          <dt>${t("how")}</dt><dd>${o.mode === "delivery" ? t("deliver_to", { address: esc(o.address) }) : t("shop_address")}</dd>
          <dt>${t("payment")}</dt><dd>${t(o.payment === "bank" ? "bank" : "cash")}</dd>
        </dl>
        ${o.lines.map(l => `<div class="mini-line"><span>${esc(l.qty)} × ${esc(name(l))}<br><span class="small muted">${esc(UI.optionsText(l, menu))}${l.note ? " · " + esc(l.note) : ""}</span></span><span>${Core.vnd(l.unit * l.qty)}</span></div>`).join("")}
        <div style="margin-top:10px">
          <div class="sum-row"><span>${t("subtotal")}</span><span>${Core.vnd(o.subtotal)}</span></div>
          ${o.discount ? `<div class="sum-row discount"><span>${t("discount")}${o.promo ? " (" + esc(o.promo) + ")" : ""}</span><span>−${Core.vnd(o.discount)}</span></div>` : ""}
          ${o.mode === "delivery" ? `<div class="sum-row"><span>${t("delivery")}</span><span>${o.deliveryFee ? Core.vnd(o.deliveryFee) : t("free")}</span></div>` : ""}
          <div class="sum-row total"><span>${t("total")}</span><span>${Core.vnd(o.total)}</span></div>
        </div>
        <p style="margin:16px 0 0"><a class="btn ghost small" href="menu.html">${t("order_more")}</a></p>
      </article>`;
    $("#copy").onclick = async () => {
      try { await navigator.clipboard.writeText(o.code); $("#copy").textContent = t("copied"); } catch (e) { $("#copy").textContent = o.code; }
    };
  }

  UI.start(() => {
    document.getElementById("main").innerHTML = `
      <h1>${t("track_title")}</h1><p class="lead">${t("track_lead")}</p>
      <form class="track-form" id="tf" novalidate><label for="c" class="visually-hidden">${t("order_code")}</label>
        <input id="c" type="text" placeholder="PL1688" value="${esc(code)}" autocomplete="off" maxlength="10" aria-describedby="c-e">
        <button class="btn" type="submit">${t("find")}</button></form>
      <p class="error" id="c-e" role="alert"></p>
      <div id="result"></div>`;
    $("#tf").addEventListener("submit", e => {
      e.preventDefault();
      code = $("#c").value.trim().toUpperCase();
      $("#c-e").textContent = code ? "" : t("need_code");
      $("#c").setAttribute("aria-invalid", code ? "false" : "true");
      history.replaceState(null, "", location.pathname + (code ? "?code=" + encodeURIComponent(code) : ""));
      show();
    });
    show();
  });
  // Re-render only the result when orders change (keeps what the customer typed).
  Store.onChange(k => { if (k === "pearlie.orders.v1") show(); });
})();
