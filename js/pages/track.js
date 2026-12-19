/* Track an order by its code, on any device: the order comes from the shop's database, without the customer's name, phone,
   address or notes. Also the confirmation page after checkout (?new=1). Looks again every 30 seconds while the page is in view,
   so a status change made by staff shows up by itself. */
(function () {
  const { t, field } = I18N, { esc, $ } = UI;
  let code = Core.orderCode(UI.param("code"), true) || (UI.param("code") || "").trim().toUpperCase().slice(0, 20);
  const newCode = UI.param("new") === "1" ? code : null; // show "thank you" only for the order just placed
  const STEPS = ["new", "preparing", "ready", "done"];

  let shown = "";
  /** quiet = a look in the background: an error then leaves the last result on the page. */
  async function show(quiet) {
    const box = $("#result");
    if (!code) { box.innerHTML = ""; return; }
    let o;
    try { o = await Store.getOrder(code); } catch (e) {
      const why = { visitor_minute: "err_rate", visitor_day: "err_rate_day", db_limit: "err_db_limit", local: "err_local" }[e.reason] || "err_down";
      if (!quiet) box.innerHTML = `<p class="alert err" role="alert">${t(why)}</p>`;
      return;
    }
    if (!o) { box.innerHTML = `<p class="alert err" role="alert">${t("not_found", { code: esc(code) })}</p>`; return; }
    if (quiet && JSON.stringify(o) === shown) return; // nothing changed: keep the page as it is
    shown = JSON.stringify(o);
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
          <dt>${t("how")}</dt><dd>${o.mode === "delivery" ? t("deliver_to") : t("shop_address")}</dd>
          <dt>${t("payment")}</dt><dd>${t(o.payment === "bank" ? "bank" : "cash")}</dd>
        </dl>
        ${o.lines.map(l => `<div class="mini-line"><span>${esc(l.qty)} × ${esc(name(l))}<br><span class="small muted">${esc(UI.optionsText(l, menu))}</span></span><span>${Core.vnd(l.unit * l.qty)}</span></div>`).join("")}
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
        <input id="c" type="text" placeholder="PL7K3M9QX2" value="${esc(code)}" autocomplete="off" autocapitalize="characters" maxlength="20" aria-describedby="c-e">
        <button class="btn" type="submit">${t("find")}</button></form>
      <p class="error" id="c-e" role="alert"></p>
      <div id="result"></div>`;
    $("#tf").addEventListener("submit", e => {
      e.preventDefault();
      code = Core.orderCode($("#c").value, true) || $("#c").value.trim().toUpperCase();
      $("#c-e").textContent = code ? "" : t("need_code");
      $("#c").setAttribute("aria-invalid", code ? "false" : "true");
      history.replaceState(null, "", location.pathname + (code ? "?code=" + encodeURIComponent(code) : ""));
      shown = ""; show();
    });
    show();
  });
  // Look again every 30 seconds while the page is in view (keeps what the customer typed).
  setInterval(() => { if (code && document.visibilityState === "visible") show(true); }, 30000);
})();
