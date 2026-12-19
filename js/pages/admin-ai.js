/* Admin AI assistant: the "AI assistant" tab of the admin page. It answers questions about sales and orders, nothing else.
   The browser sends the question and this browser's orders without any personal details (Core.packOrders: no code, name,
   phone, address or note) to the shop's server (worker/, POST /admin). The server works out every figure with
   Core.salesReport, the same code as the dashboard, and the AI explains them. It cannot change orders, menu, prices or codes.
   Limits and the owner key: worker/wrangler.jsonc and docs/maintenance-v1.md. Only admin.html loads this file. */
(function () {
  "use strict";
  const { t } = I18N, { esc, $, $$ } = UI;
  const AI = Object.assign({ url: "https://pearlie-chat.pearlie-chat.workers.dev/admin", timeout: 60000 }, window.PEARLIE_ADMIN_AI); // PEARLIE_ADMIN_AI: only set by the tests
  const web = /^https?:$/.test(location.protocol); // a page opened by double-click may not call the server
  const REASONS = ["down", "off", "visitor_minute", "visitor_day", "budget", "refused", "too_long", "bad_request"];
  const talk = []; // [{ who: "you" | "ai", text }], kept while the page is open
  let busy = false, left = null, max = 25, owner = false, notice = "";

  /** One question to the server. Returns its answer, or { ok: false, reason }. */
  async function ask(question, history, withKey) {
    const orders = await Store.listOrders(), menu = Store.menuSync(true), base = Core.byId(window.PEARLIE_MENU);
    const body = { question, lang: I18N.lang, history: history.slice(-6).map(m => ({ who: m.who, text: String(m.text).slice(0, 600) })),
      orders: Core.packOrders(orders),
      items: menu.items.filter(i => !base[i.id]).slice(0, 50).map(i => ({ id: i.id, name: i.name, name_vi: i.name_vi || "", category: i.category })), // drinks added on this admin page
      promos: Store.promosSync().slice(0, 20).map(p => ({ code: p.code, kind: p.kind, value: p.value, min_subtotal: p.min_subtotal || 0, active: p.active !== false })) };
    const headers = { "Content-Type": "application/json" }, key = withKey ? Store.getOwnerKey() : "";
    if (key) headers["X-Owner-Key"] = key;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), AI.timeout);
    try {
      const r = await fetch(AI.url, { method: "POST", headers, body: JSON.stringify(body), signal: stop.signal });
      return await r.json();
    } catch (e) { return { ok: false, reason: "down" }; } finally { clearTimeout(timer); }
  }

  function status() {
    if (notice) return notice;
    if (owner) return t("ai_owner_on");
    return left == null ? "" : t("ai_left", { n: left, max });
  }
  function draw(panel) {
    const log = $("#ai-log", panel);
    log.innerHTML = [{ who: "ai", text: t("ai_hi") }].concat(talk).map(m => `<div class="msg ${m.who === "you" ? "you" : "bot"}"><span class="visually-hidden">${esc(m.who === "you" ? t("ai_input") : t("tab_ai"))}: </span>${esc(m.text).replace(/\n/g, "<br>")}</div>`).join("") +
      (busy ? `<div class="typing"><span class="visually-hidden">${esc(t("ai_wait"))}</span><i></i><i></i><i></i></div>` : "");
    log.scrollTop = log.scrollHeight;
    $("#ai-status", panel).textContent = status();
    $("#ai-form button", panel).disabled = busy;
    $("#ai-key-x", panel).hidden = !Store.getOwnerKey();
  }
  async function send(panel, text) {
    text = String(text || "").trim().slice(0, 300);
    if (!text || busy) return;
    const history = talk.slice();
    talk.push({ who: "you", text }); busy = true; notice = ""; draw(panel);
    let a = web ? await ask(text, history, true) : { ok: false, reason: "local" };
    if (a && a.reason === "bad_key") { Store.setOwnerKey(""); a = await ask(text, history, false); notice = t("ai_key_bad"); } // a wrong key: ask again with the normal limits
    busy = false;
    if (a && a.ok === true && typeof a.reply === "string") {
      talk.push({ who: "ai", text: a.reply.slice(0, 2000) });
      owner = a.owner === true; left = Number.isInteger(a.left) ? a.left : left; max = Number.isInteger(a.max) ? a.max : max;
    } else {
      const reason = a && (a.reason === "local" || REASONS.includes(a.reason)) ? a.reason : "down";
      if (a && Number.isInteger(a.max)) max = a.max;
      if (reason === "visitor_day") left = 0;
      talk.push({ who: "ai", text: t("ai_off_" + reason, { max }) });
    }
    if (document.body.contains(panel)) draw(panel);
  }

  /** Draws the tab into the admin page's panel. Called again after a language switch; the conversation stays. */
  function mount(panel) {
    panel.innerHTML = `
      <div class="panel ai-panel">
        <div class="ai-head"><h2>${t("ai_title")}</h2><button type="button" class="linkbtn small" id="ai-new">${t("ai_restart")}</button></div>
        <p class="small muted" id="ai-sub">${t("ai_sub")}</p>
        <div id="ai-log" class="ai-log" role="log" aria-live="polite" aria-label="${t("tab_ai")}" tabindex="0"></div>
        <div class="cchips">${["ai_ex1", "ai_ex2", "ai_ex3"].map(k => `<button type="button" class="cchip" data-ask="${esc(t(k))}">${esc(t(k))}</button>`).join("")}</div>
        <form id="ai-form" class="ai-form" novalidate><label for="ai-in" class="visually-hidden">${t("ai_input")}</label>
          <input id="ai-in" type="text" maxlength="300" autocomplete="off" placeholder="${t("ai_ph")}"><button class="btn small" type="submit">${t("ai_ask")}</button></form>
        <p class="small muted" id="ai-status" aria-live="polite"></p>
        <p class="small muted" id="ai-note">${t("ai_note")}</p>
        <details class="ai-key"><summary>${t("ai_key_t")}</summary><p class="small muted">${t("ai_key_note")}</p>
          <form id="ai-key-f" class="ai-form" novalidate><label for="ai-key" class="visually-hidden">${t("ai_key_t")}</label>
            <input id="ai-key" type="password" autocomplete="off" maxlength="200"><button class="btn ghost small" type="submit">${t("ai_key_use")}</button>
            <button type="button" class="btn ghost small" id="ai-key-x">${t("ai_key_remove")}</button></form></details>
      </div>`;
    $("#ai-form", panel).addEventListener("submit", e => { e.preventDefault(); if (busy) return; const v = $("#ai-in", panel).value; $("#ai-in", panel).value = ""; send(panel, v); });
    $$("[data-ask]", panel).forEach(b => b.onclick = () => send(panel, b.dataset.ask));
    $("#ai-new", panel).onclick = () => { talk.length = 0; notice = ""; draw(panel); $("#ai-in", panel).focus(); };
    $("#ai-key-f", panel).addEventListener("submit", e => {
      e.preventDefault();
      const k = $("#ai-key", panel).value.trim(); $("#ai-key", panel).value = "";
      if (!k) return;
      Store.setOwnerKey(k); notice = t("ai_key_saved"); draw(panel);
    });
    $("#ai-key-x", panel).onclick = () => { Store.setOwnerKey(""); owner = false; notice = t("ai_key_removed"); draw(panel); };
    draw(panel);
  }

  window.AdminAI = { mount };
})();
