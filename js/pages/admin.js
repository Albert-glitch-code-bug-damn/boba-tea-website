/* Admin: sign-in, orders, sales dashboard, menu editor, promo codes, CSV export, AI assistant (js/pages/admin-ai.js).
   The shop's server checks the sign-in and every change (worker/src/auth.js, worker/src/shop.js). Two roles:
   admin   the full admin: changes orders, the menu and promo codes, and sees customers' details;
   viewer  the public read-only demo login: sees the same pages without customers' details, with every control switched off. */
(function () {
  const { t, field } = I18N, { esc, $, $$ } = UI;
  const TABS = ["orders", "dash", "menu", "promos", "data"].concat(window.AdminAI ? ["ai"] : []);
  const NEXT = { new: "preparing", preparing: "ready", ready: "done" };
  const PAGE = 30;
  const st = { tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "orders", filter: "all", q: "", shown: PAGE, days: 30, mq: "", loginError: "" };
  let charts = [];
  /** The text for a refusal of the server (reasons from worker/src/index.js and worker/src/shop.js). */
  const WHY = { read_only: "err_read_only", session: "session_over", db_limit: "err_db_limit", photo_big: "m_photo_big", photo_bad: "m_photo_bad", full_items: "m_full_items", full_promos: "p_full",
                visitor_minute: "err_rate", visitor_day: "err_rate_day", local: "err_local", bad_request: "m_bad" };
  const why = e => t(WHY[e && e.reason] || "err_down", { max: e && e.data && e.data.max });
  const off = () => Store.canEdit() ? "" : " disabled"; // the read-only login sees every control, switched off

  UI.start(render);
  Store.onChange(k => {
    if (k === "pearlie.session") { st.loginError = "session_over"; return render(); }
    if (Store.isSignedIn() && ["pearlie.orders.v1", "pearlie.menuEdits.v1", "pearlie.promos.v1"].includes(k)) renderTab();
  });

  function render() {
    const main = document.getElementById("main");
    if (!Store.isSignedIn()) return login(main);
    main.innerHTML = `
      <div class="admin-top"><h1 style="margin:0">${t("admin_title")} <span class="tag" id="role">${t(Store.canEdit() ? "role_admin" : "role_viewer")}</span></h1><button type="button" class="btn ghost small" id="out">${t("sign_out")}</button></div>
      <p class="alert info honest">${t("honest")}</p>
      ${Store.canEdit() ? "" : `<p class="alert info" id="read-only">${t("read_only")}</p>`}
      <div class="atabs" role="tablist">${TABS.map(k => `<button type="button" role="tab" id="tab-${k}" aria-controls="panel" aria-selected="${st.tab === k}" data-tab="${k}">${t({ orders: "tab_orders", dash: "tab_dash", menu: "tab_menu", promos: "tab_promos", data: "tab_data", ai: "tab_ai" }[k])}</button>`).join("")}</div>
      <section id="panel" role="tabpanel" aria-labelledby="tab-${st.tab}"></section>`;
    $("#out").onclick = () => { Store.signOut(); render(); };
    $$("[data-tab]").forEach(b => b.onclick = () => { st.tab = b.dataset.tab; history.replaceState(null, "", "#" + st.tab); render(); });
    renderTab();
  }

  /* ---------- sign-in ---------- */
  function login(main) {
    main.innerHTML = `<form class="panel login fade" id="lf" novalidate>
      <h1 style="font-size:1.6rem">${t("login_t")}</h1>
      <p class="alert err" id="le" role="alert">${st.loginError ? t(st.loginError) : ""}</p>
      <div class="field"><label for="u">${t("username")}</label><input id="u" type="text" autocomplete="username" autocapitalize="off" required></div>
      <div class="field"><label for="p">${t("password")}</label><input id="p" type="password" autocomplete="current-password" required></div>
      <button class="btn block" type="submit">${t("sign_in")}</button>
      <p class="alert info small" id="demo-login" style="margin:14px 0 0">${t("login_demo", { user: "<b>demo</b>", pass: "<b>Pearlie-Demo-2026</b>" })}</p>
      <p class="small muted" style="margin:14px 0 0">${t("honest")}</p></form>`;
    let busy = false;
    $("#lf").addEventListener("submit", async e => {
      e.preventDefault();
      if (busy) return;
      busy = true; $("#lf button").disabled = true;
      const r = await Store.signIn($("#u").value, $("#p").value);
      busy = false;
      st.loginError = r.ok ? "" : { bad_login: "login_bad", visitor_minute: "err_rate", visitor_day: "err_rate_day", local: "err_local", db_limit: "err_db_limit" }[r.reason] || "err_down";
      if (r.ok) render(); else { $("#lf button").disabled = false; $("#le").textContent = t(st.loginError); $("#p").value = ""; $("#p").focus(); }
    });
  }

  async function renderTab() {
    const panel = $("#panel");
    if (!panel) return;
    charts.forEach(c => c.destroy()); charts = [];
    if (st.tab === "ai") return AdminAI.mount(panel);
    // A save finishes while the admin may be typing in an "add" form: the tab is drawn again, so keep what was typed (and the chosen photo).
    const typed = $$("#addf input, #addf select, #pf input, #pf select", panel).map(e => [e.id, e.type === "checkbox" ? e.checked : e.type === "file" ? e : e.value]);
    try {
      if (st.tab === "orders") return ordersTab(panel, await Store.listOrders());
      if (st.tab === "dash") return dashTab(panel, await Store.listOrders());
      if (st.tab === "menu") menuTab(panel, await Store.getMenu(true));
      else if (st.tab === "promos") promosTab(panel, await Store.getPromos());
      else return dataTab(panel, await Store.listOrders());
      typed.forEach(([id, v]) => { const e = document.getElementById(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else if (e.type === "file") { if (v.files.length) e.replaceWith(v); } else e.value = v; });
    } catch (e) { // the server or the database cannot be used: say so where the tab would be
      if (e.reason === "session") return;
      panel.innerHTML = `<p class="alert err" role="alert" id="tab-err">${esc(why(e))}</p><p><button type="button" class="btn ghost small" id="again">${t("try_again")}</button></p>`;
      $("#again").onclick = () => renderTab();
    }
  }

  /* ---------- 1. orders ---------- */
  function ordersTab(panel, orders) {
    const menu = Store.menuSync(true), items = Core.byId(menu);
    const counts = Object.fromEntries(Store.STATUSES.map(s => [s, orders.filter(o => o.status === s).length]));
    const q = st.q.trim().toLowerCase();
    const list = orders.filter(o => (st.filter === "all" || o.status === st.filter) &&
      (!q || o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q) || o.phone.includes(q.replace(/\s/g, ""))));
    const chip = (v, label, n) => `<label class="chip"><input type="radio" name="sf" value="${v}"${st.filter === v ? " checked" : ""}><span>${label} <span class="n">${n}</span></span></label>`;
    const nm = l => items[l.id] ? field(items[l.id], "name") : l.id;
    panel.innerHTML = `
      <div class="filters">
        <fieldset class="chips" aria-label="${t("status")}">${chip("all", t("all"), orders.length)}${Store.STATUSES.map(s => chip(s, UI.statusLabel(s), counts[s])).join("")}</fieldset>
        <label for="oq" class="visually-hidden">${t("search_orders")}</label><input id="oq" type="search" placeholder="${t("search_orders")}" value="${esc(st.q)}">
      </div>
      <p class="small muted" aria-live="polite">${t("showing", { n: Math.min(st.shown, list.length), total: list.length })}</p>
      <div class="olist">${list.slice(0, st.shown).map(o => `
        <div class="orow" data-code="${esc(o.code)}">
          <div class="who"><b>${esc(o.code)}</b>${o.demo ? `<span class="tag">${t("demo_tag")}</span>` : ""}<br>
            <span class="small muted">${Core.dmy(Core.parseVN(o.createdAt))} ${Core.hhmm(Core.parseVN(o.createdAt))} · ${o.hidden ? `<i>${t("hidden_details")}</i>` : esc(o.name) + " · " + esc(o.phone)} · ${o.mode === "delivery" ? "🛵" : "🏪"}</span></div>
          <div class="items">${o.lines.map(l => `${esc(l.qty)}× ${esc(nm(l))} (${esc(l.size)})`).join(", ")}</div>
          <div class="amt">${Core.vnd(o.total)}</div>
          <div class="acts"><span class="st st-${esc(o.status)}">${UI.statusLabel(o.status)}</span>
            ${NEXT[o.status] ? `<button type="button" class="btn small" data-next="${esc(o.code)}"${off()}>${t("next_step", { status: UI.statusLabel(NEXT[o.status]) })}</button>` : ""}
            <label class="visually-hidden" for="s-${esc(o.code)}">${t("change_status", { code: esc(o.code) })}</label>
            <select id="s-${esc(o.code)}" data-set="${esc(o.code)}"${off()}>${Store.STATUSES.map(s => `<option value="${s}"${s === o.status ? " selected" : ""}>${UI.statusLabel(s)}</option>`).join("")}</select></div>
        </div>`).join("") || `<p class="empty">${t("no_orders")}</p>`}</div>
      ${list.length > st.shown ? `<p style="text-align:center;margin-top:14px"><button type="button" class="btn ghost" id="more">${t("show_more")}</button></p>` : ""}`;
    $$('input[name=sf]').forEach(r => r.onchange = () => { st.filter = r.value; st.shown = PAGE; ordersTab(panel, orders); });
    $("#oq").addEventListener("input", e => {
      st.q = e.target.value; st.shown = PAGE; ordersTab(panel, orders);
      const el = $("#oq"); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    });
    if ($("#more")) $("#more").onclick = () => { st.shown += PAGE; ordersTab(panel, orders); };
    const set = async (code, s) => {
      try { await Store.updateStatus(code, s); } catch (e) { UI.toast(why(e)); return renderTab(); }
      UI.toast(t("status_changed", { code, status: UI.statusLabel(s) }));
      const el = $$(".orow").find(r => r.dataset.code === code); if (el) el.querySelector("select").focus();
    };
    $$("[data-next]").forEach(b => b.onclick = () => { const o = orders.find(x => x.code === b.dataset.next); set(o.code, NEXT[o.status]); });
    $$("[data-set]").forEach(s => s.onchange = () => set(s.dataset.set, s.value));
  }

  /* ---------- 2. sales dashboard ---------- */
  // Net sales = subtotal - discount. Delivery fees and cancelled orders are excluded.
  function stats(orders, days) {
    // Core.salesReport is the one definition of these figures; the admin AI uses it too, so both always agree.
    const list = Core.lastDays(days), cat = Object.fromEntries(Store.menuSync(true).items.map(i => [i.id, i.category]));
    const report = by => Core.salesReport(orders, { from: list[0], to: list[list.length - 1], by }, cat);
    const all = report("total").total;
    return { orders: all.orders, net: all.net_sales, aov: all.orders ? Math.round(all.net_sales / all.orders) : 0, cups: all.cups, days,
             perDay: Object.fromEntries(report("day").rows.map(r => [r.key, r.net_sales])), hours: Object.fromEntries(report("hour").rows.map(r => [r.key, r.orders])),
             best: report("item").rows.slice(0, 10).map(r => [r.key, r.cups]), byCat: report("category").rows.map(r => [r.key, r.cups]) };
  }
  /** Chart.js is shipped with the site (js/vendor/) and loaded only here, so no page runs a script from another server. */
  function loadChart() {
    if (window.Chart) return Promise.resolve(true);
    return new Promise(resolve => {
      const s = document.createElement("script");
      s.src = "js/vendor/chart.umd.min.js"; s.onload = () => resolve(true); s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }
  async function dashTab(panel, orders) {
    const s = stats(orders, st.days);
    const menu = Store.menuSync(true), items = Core.byId(menu);
    const nm = id => items[id] ? field(items[id], "name") : id;
    const cn = id => field(menu.categories.find(c => c.id === id) || { name: id }, "name");
    const chip = n => `<label class="chip"><input type="radio" name="days" value="${n}"${st.days === n ? " checked" : ""}><span>${t("last_n", { n })}</span></label>`;
    const hourKeys = Object.keys(s.hours).map(Number).sort((a, b) => a - b);
    const avg = h => Math.round(s.hours[h] / s.days * 100) / 100;
    panel.innerHTML = `
      <div class="filters"><fieldset class="chips" aria-label="${t("range")}">${chip(7)}${chip(30)}</fieldset></div>
      <div class="kpis">
        <div class="kpi"><span>${t("k_sales")}</span><b id="k-sales">${Core.vnd(s.net)}</b></div>
        <div class="kpi"><span>${t("k_orders")}</span><b id="k-orders">${s.orders.toLocaleString("en-US")}</b></div>
        <div class="kpi"><span>${t("k_aov")}</span><b id="k-aov">${Core.vnd(s.aov)}</b></div>
        <div class="kpi"><span>${t("k_cups")}</span><b id="k-cups">${s.cups.toLocaleString("en-US")}</b></div>
      </div>
      <p class="small muted">${t("k_note")}</p>
      <div class="charts">
        <div class="panel wide"><h2 class="h3" style="font-size:1.05rem">${t("ch_day")}</h2><div class="chart-box"><canvas id="c-day" role="img" aria-label="${t("ch_day")}"></canvas></div>
          <details><summary>${t("as_table")}</summary><div class="tbl-scroll"><table><thead><tr><th>${t("day")}</th><th class="num">${t("k_sales")}</th></tr></thead><tbody>
          ${Object.entries(s.perDay).map(([d, v]) => `<tr><td>${d}</td><td class="num">${Core.vnd(v)}</td></tr>`).join("")}</tbody></table></div></details></div>
        <div class="panel"><h2 style="font-size:1.05rem">${t("ch_best")}</h2><div class="chart-box"><canvas id="c-best" role="img" aria-label="${t("ch_best")}"></canvas></div>
          <details><summary>${t("as_table")}</summary><table><thead><tr><th>${t("drink")}</th><th class="num">${t("cups")}</th></tr></thead><tbody>
          ${s.best.map(([id, n]) => `<tr><td>${esc(nm(id))}</td><td class="num">${n}</td></tr>`).join("")}</tbody></table></details></div>
        <div class="panel"><h2 style="font-size:1.05rem">${t("ch_cat")}</h2><div class="chart-box"><canvas id="c-cat" role="img" aria-label="${t("ch_cat")}"></canvas></div>
          <details><summary>${t("as_table")}</summary><table><thead><tr><th>${t("m_cat")}</th><th class="num">${t("cups")}</th></tr></thead><tbody>
          ${s.byCat.map(([id, n]) => `<tr><td>${esc(cn(id))}</td><td class="num">${n}</td></tr>`).join("")}</tbody></table></details></div>
        <div class="panel wide"><h2 style="font-size:1.05rem">${t("ch_hour")}</h2><div class="chart-box"><canvas id="c-hour" role="img" aria-label="${t("ch_hour")}"></canvas></div>
          <details><summary>${t("as_table")}</summary><table><thead><tr><th>${t("hour")}</th><th class="num">${t("avg_orders")}</th></tr></thead><tbody>
          ${hourKeys.map(h => `<tr><td>${String(h).padStart(2, "0")}:00</td><td class="num">${avg(h).toFixed(2)}</td></tr>`).join("")}</tbody></table></details></div>
      </div>`;
    $$('input[name=days]').forEach(r => r.onchange = () => { st.days = +r.value; renderTab(); });
    if (!(await loadChart()) || !$("#c-day")) return;
    const C = window.Chart, ink = "#6B5547", grid = "#EFE3D3", bar = "#A4552B";
    C.defaults.font.family = getComputedStyle(document.body).fontFamily;
    C.defaults.color = ink;
    const base = (money, horizontal) => ({
      responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, indexAxis: horizontal ? "y" : "x",
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => money ? Core.vnd(c.parsed[horizontal ? "x" : "y"]) : String(c.parsed[horizontal ? "x" : "y"]) } } },
      scales: {
        [horizontal ? "y" : "x"]: { grid: { display: false }, ticks: { autoSkip: !horizontal, maxRotation: 0 } },
        [horizontal ? "x" : "y"]: { beginAtZero: true, grid: { color: grid }, border: { display: false },
          ticks: { callback: v => money ? (v >= 1e6 ? (v / 1e6) + "M" : v >= 1e3 ? (v / 1e3) + "k" : v) : v } }
      }
    });
    const ds = data => ({ data, backgroundColor: bar, hoverBackgroundColor: "#7A3A1B", borderRadius: 4, borderSkipped: "start", maxBarThickness: 28 });
    charts.push(new C($("#c-day"), { type: "bar", data: { labels: Object.keys(s.perDay).map(d => d.slice(8) + "/" + d.slice(5, 7)), datasets: [ds(Object.values(s.perDay))] }, options: base(true) }));
    charts.push(new C($("#c-best"), { type: "bar", data: { labels: s.best.map(([id]) => nm(id)), datasets: [ds(s.best.map(b => b[1]))] }, options: base(false, true) }));
    charts.push(new C($("#c-cat"), { type: "bar", data: { labels: s.byCat.map(([id]) => cn(id)), datasets: [ds(s.byCat.map(b => b[1]))] }, options: base(false, true) }));
    charts.push(new C($("#c-hour"), { type: "bar", data: { labels: hourKeys.map(h => String(h).padStart(2, "0") + "h"), datasets: [ds(hourKeys.map(avg))] }, options: base(false) }));
  }

  /* ---------- 3. menu editor ---------- */
  /** Reads a picture file, crops it to a 400 x 400 square and returns it as a JPEG under 150 KB (the most the database takes). */
  function readPhoto(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const d = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas");
        c.width = c.height = 400;
        c.getContext("2d").drawImage(img, (img.naturalWidth - d) / 2, (img.naturalHeight - d) / 2, d, d, 0, 0, 400, 400);
        URL.revokeObjectURL(url);
        let q = .8, out = c.toDataURL("image/jpeg", q);
        while (out.length > 190000 && q > .3) out = c.toDataURL("image/jpeg", q -= .15);
        resolve(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad picture")); };
      img.src = url;
    });
  }
  function menuTab(panel, menu) {
    const cats = menu.categories;
    panel.innerHTML = `
      <div class="filters"><label for="mq" class="visually-hidden">${t("m_find")}</label><input id="mq" type="search" placeholder="${t("m_find")}" value="${esc(st.mq)}"></div>
      <div class="panel" style="padding:10px 14px"><div class="tbl-scroll" style="max-height:none"><table class="mtable">
        <thead><tr><th></th><th>${t("drink")}</th><th>${t("m_price")}</th><th>${t("m_visible")}</th><th></th></tr></thead><tbody>
        ${menu.items.map(i => `<tr class="${i.hidden ? "hidden-item" : ""}" data-id="${esc(i.id)}">
          <td><label class="mphoto" title="${t("m_change_photo")}">${UI.photo(i, 44)}<input type="file" accept="image/*" data-photo="${esc(i.id)}"${off()} aria-label="${t("m_change_photo")}: ${esc(i.name)}"></label></td>
          <td><b>${esc(field(i, "name"))}</b><br><span class="small muted">${esc(field(cats.find(c => c.id === i.category) || { name: i.category }, "name"))}${i.hidden ? " · " + t("m_hidden") : ""}</span></td>
          <td><label class="visually-hidden" for="p-${esc(i.id)}">${t("m_price")} ${esc(i.name)}</label><input id="p-${esc(i.id)}" type="number" min="1000" step="1000" value="${esc(i.price)}"${off()}></td>
          <td><label class="switch"><input type="checkbox" data-vis="${esc(i.id)}"${i.hidden ? "" : " checked"}${off()}><span class="visually-hidden">${t("m_visible")} ${esc(i.name)}</span></label></td>
          <td><button type="button" class="btn ghost small" data-save="${esc(i.id)}"${off()}>${t("m_save")}</button></td></tr>`).join("")}
        </tbody></table></div></div>
      ${Store.canEdit() ? "" : `<p class="alert info" style="margin-top:16px">${t("err_read_only")}</p>`}
      <form class="panel" id="addf" style="margin-top:16px" novalidate${Store.canEdit() ? "" : " hidden"}><h2>${t("m_add_t")}</h2>
        <p class="alert err" id="add-e" role="alert"></p>
        <div class="form-grid">
          <div class="field"><label for="a-name">${t("m_name_en")}</label><input id="a-name" type="text" maxlength="40"></div>
          <div class="field"><label for="a-name-vi">${t("m_name_vi")}</label><input id="a-name-vi" type="text" maxlength="40"></div>
          <div class="field"><label for="a-desc">${t("m_desc_en")}</label><input id="a-desc" type="text" maxlength="120"></div>
          <div class="field"><label for="a-desc-vi">${t("m_desc_vi")}</label><input id="a-desc-vi" type="text" maxlength="120"></div>
          <div class="field"><label for="a-cat">${t("m_cat")}</label><select id="a-cat">${cats.filter(c => c.id !== "topping").map(c => `<option value="${esc(c.id)}">${esc(field(c, "name"))}</option>`).join("")}</select></div>
          <div class="field"><label for="a-price">${t("m_price")}</label><input id="a-price" type="number" min="1000" step="1000" value="50000"></div>
          <div class="field"><label for="a-photo">${t("m_photo")}</label><input id="a-photo" type="file" accept="image/*" aria-describedby="a-photo-h"><p class="hint" id="a-photo-h">${t("m_photo_note")}</p></div>
          <div class="field checks"><label class="switch"><input type="checkbox" id="a-nocaf"> ${t("m_caf0")}</label><label class="switch"><input type="checkbox" id="a-milk" checked> ${t("m_milk")}</label><label class="switch"><input type="checkbox" id="a-cold"> ${t("m_cold")}</label></div>
        </div>
        <button class="btn" type="submit">${t("m_add")}</button></form>`;
    const find = () => $$(".mtable tbody tr").forEach(r => { r.hidden = !Core.matchesText(menu.items.find(i => i.id === r.dataset.id), st.mq); });
    $("#mq").addEventListener("input", e => { st.mq = e.target.value; find(); });
    find();
    $$("[data-photo]").forEach(f => f.onchange = async () => {
      let photo;
      try { photo = await readPhoto(f.files[0]); } catch (e) { UI.toast(t("m_photo_bad")); return; }
      try { await Store.updateItem(f.dataset.photo, { photo }); UI.toast(t("m_saved")); } catch (e) { UI.toast(why(e)); }
    });
    $$("[data-save]").forEach(b => b.onclick = async () => {
      const id = b.dataset.save, box = b.closest("tr").querySelector("input[type=number]"), v = Number(box.value);
      if (!Number.isInteger(v) || v < 1000) { UI.toast(t("m_price_bad")); box.focus(); return; }
      try { await Store.updateItem(id, { price: v }); UI.toast(t("m_saved")); } catch (e) { UI.toast(why(e)); }
    });
    $$("[data-vis]").forEach(c => c.onchange = async () => { try { await Store.updateItem(c.dataset.vis, { hidden: !c.checked }); UI.toast(t("m_saved")); } catch (e) { UI.toast(why(e)); renderTab(); } });
    $("#addf").addEventListener("submit", async e => {
      e.preventDefault();
      const name = $("#a-name").value.trim(), price = Number($("#a-price").value), cat = $("#a-cat").value;
      if (name.length < 2 || !Number.isInteger(price) || price < 1000) { $("#add-e").textContent = t("m_bad"); return; }
      const item = { category: cat, name, price, description: $("#a-desc").value.trim(), milk: $("#a-milk").checked }; // the server gives it its id
      if ($("#a-nocaf").checked) item.caffeine = 0;
      const file = $("#a-photo").files[0];
      if (file) try { item.photo = await readPhoto(file); } catch (err) { $("#add-e").textContent = t("m_photo_bad"); return; }
      if ($("#a-name-vi").value.trim()) item.name_vi = $("#a-name-vi").value.trim();
      if ($("#a-desc-vi").value.trim()) item.description_vi = $("#a-desc-vi").value.trim();
      if ($("#a-cold").checked || cat === "smoothie" || cat === "juice") item.hot_ok = false;
      try { await Store.addItem(item); UI.toast(t("m_added", { name })); } catch (err) { $("#add-e").textContent = why(err); }
    });
  }

  /* ---------- 4. promo codes ---------- */
  function promoOk(p) {
    return /^[A-Z0-9]{3,15}$/.test(p.code) && Number.isInteger(p.value) && Number.isInteger(p.min_subtotal) && p.min_subtotal >= 0 &&
      (p.kind === "percent" ? p.value >= 1 && p.value <= 90 : p.value >= 1000);
  }
  function promosTab(panel, promos) {
    const kindSel = (id, v) => `<select id="${id}"${off()}><option value="percent"${v === "percent" ? " selected" : ""}>${t("p_percent")}</option><option value="fixed"${v === "fixed" ? " selected" : ""}>${t("p_fixed")}</option></select>`;
    panel.innerHTML = `
      <div class="panel" style="padding:10px 14px"><div class="tbl-scroll" style="max-height:none"><table>
        <thead><tr><th>${t("p_code")}</th><th>${t("p_kind")}</th><th>${t("p_value")}</th><th>${t("p_min")}</th><th>${t("p_active")}</th><th></th></tr></thead><tbody>
        ${promos.map((p, i) => `<tr data-i="${i}"><td><b>${esc(p.code)}</b></td><td>${kindSel("k-" + i, p.kind)}</td>
          <td><input id="v-${i}" type="number" min="1" value="${esc(p.value)}" style="width:110px" aria-label="${t("p_value")} ${esc(p.code)}"${off()}></td>
          <td><input id="m-${i}" type="number" min="0" step="1000" value="${esc(p.min_subtotal || 0)}" style="width:120px" aria-label="${t("p_min")} ${esc(p.code)}"${off()}></td>
          <td><label class="switch"><input type="checkbox" id="a-${i}"${p.active !== false ? " checked" : ""}${off()}><span class="visually-hidden">${t("p_active")} ${esc(p.code)}</span></label></td>
          <td><button type="button" class="btn ghost small" data-psave="${i}"${off()}>${t("m_save")}</button></td></tr>`).join("")}
        </tbody></table></div></div>
      <form class="panel" id="pf" style="margin-top:16px" novalidate${Store.canEdit() ? "" : " hidden"}><h2>${t("p_add_t")}</h2><p class="alert err" id="pe" role="alert"></p>
        <div class="form-grid">
          <div class="field"><label for="n-code">${t("p_code")}</label><input id="n-code" type="text" maxlength="15" style="text-transform:uppercase"></div>
          <div class="field"><label for="n-kind">${t("p_kind")}</label>${kindSel("n-kind", "percent")}</div>
          <div class="field"><label for="n-val">${t("p_value")}</label><input id="n-val" type="number" min="1" value="15"></div>
          <div class="field"><label for="n-min">${t("p_min")}</label><input id="n-min" type="number" min="0" step="1000" value="0"></div>
        </div><button class="btn" type="submit">${t("p_add")}</button></form>`;
    const strip = p => { const { label, label_vi, ...rest } = p; return rest; }; // labels are written from kind + value, so old ones are dropped
    $$("[data-psave]").forEach(b => b.onclick = async () => {
      const i = +b.dataset.psave;
      const p = Object.assign(strip(promos[i]), { kind: $("#k-" + i).value, value: Number($("#v-" + i).value), min_subtotal: Number($("#m-" + i).value), active: $("#a-" + i).checked });
      if (!promoOk(p)) { UI.toast(t("p_bad")); return; }
      try { await Store.savePromo(p); UI.toast(t("m_saved")); } catch (e) { UI.toast(why(e)); }
    });
    $("#pf").addEventListener("submit", async e => {
      e.preventDefault();
      const p = { code: $("#n-code").value.trim().toUpperCase(), kind: $("#n-kind").value, value: Number($("#n-val").value), min_subtotal: Number($("#n-min").value), active: true };
      if (!promoOk(p)) { $("#pe").textContent = t("p_bad"); return; }
      if (promos.some(x => x.code === p.code)) { $("#pe").textContent = t("p_dup"); return; }
      try { await Store.savePromo(p); UI.toast(t("m_saved")); } catch (err) { $("#pe").textContent = why(err); }
    });
  }

  /* ---------- 5. export ---------- */
  function csv(orders) {
    const menu = Store.menuSync(true), items = Core.byId(menu);
    const head = ["order_code", "created_at", "status", "customer", "phone", "mode", "payment", "promo", "item", "size", "sugar_pct", "ice", "toppings",
      "qty", "unit_price", "line_total", "order_subtotal", "order_discount", "order_delivery_fee", "order_total", "demo"];
    const rows = [head];
    // Order amounts are written on each order's first row only, so summing a column gives the right total.
    orders.slice().reverse().forEach(o => o.lines.forEach((l, i) => rows.push([o.code, o.createdAt.replace("T", " "), o.status, o.name, o.phone, o.mode, o.payment, o.promo,
      items[l.id] ? items[l.id].name : l.id, l.size, l.sugar, l.ice, (l.toppings || []).map(x => items[x] ? items[x].name : x).join(" + "),
      l.qty, l.unit, l.unit * l.qty, i ? "" : o.subtotal, i ? "" : o.discount, i ? "" : o.deliveryFee, i ? "" : o.total, o.demo ? "yes" : "no"])));
    return "﻿" + rows.map(r => r.map(Core.csvCell).join(",")).join("\r\n") + "\r\n"; // BOM so Excel reads Vietnamese correctly
  }
  function dataTab(panel, orders) {
    panel.innerHTML = `
      <div class="charts">
        <div class="panel"><h2>${t("d_export_t")}</h2><p class="muted">${t("d_export_note")}</p><p>${t("d_count", { n: orders.length, real: orders.filter(o => !o.demo).length })}</p>
          <p class="small muted">${t("d_keep")}</p>${Store.canEdit() ? "" : `<p class="small muted" id="exp-viewer">${t("d_export_viewer")}</p>`}
          <button type="button" class="btn" id="exp">${t("d_export")}</button></div>
      </div>`;
    $("#exp").onclick = () => {
      const blob = new Blob([csv(orders)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `pearlie-orders-v1-${Core.dayKey(Core.nowVN())}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }
})();
