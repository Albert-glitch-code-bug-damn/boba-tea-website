/* Admin: sign-in, orders, sales dashboard, menu editor, promo codes, CSV export, demo reset.
   Sign-in only hides this page (see README): all data is in the browser. */
(function () {
  const { t, field } = I18N, { esc, $, $$ } = UI;
  const TABS = ["orders", "dash", "menu", "promos", "data"];
  const NEXT = { new: "preparing", preparing: "ready", ready: "done" };
  const PAGE = 30;
  const st = { tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "orders", filter: "all", q: "", shown: PAGE, days: 30, mq: "", loginError: false };
  let charts = [];

  UI.start(render);
  Store.onChange(k => { if (Store.isSignedIn() && ["pearlie.orders.v1", "pearlie.menuEdits.v1", "pearlie.promos.v1"].includes(k)) renderTab(); });

  function render() {
    const main = document.getElementById("main");
    if (!Store.isSignedIn()) return login(main);
    main.innerHTML = `
      <div class="admin-top"><h1 style="margin:0">${t("admin_title")}</h1><button type="button" class="btn ghost small" id="out">${t("sign_out")}</button></div>
      <p class="alert info honest">${t("honest")}</p>
      <div class="atabs" role="tablist">${TABS.map(k => `<button type="button" role="tab" id="tab-${k}" aria-controls="panel" aria-selected="${st.tab === k}" data-tab="${k}">${t({ orders: "tab_orders", dash: "tab_dash", menu: "tab_menu", promos: "tab_promos", data: "tab_data" }[k])}</button>`).join("")}</div>
      <section id="panel" role="tabpanel" aria-labelledby="tab-${st.tab}"></section>`;
    $("#out").onclick = () => { Store.signOut(); render(); };
    $$("[data-tab]").forEach(b => b.onclick = () => { st.tab = b.dataset.tab; history.replaceState(null, "", "#" + st.tab); render(); });
    renderTab();
  }

  /* ---------- sign-in ---------- */
  function login(main) {
    main.innerHTML = `<form class="panel login fade" id="lf" novalidate>
      <h1 style="font-size:1.6rem">${t("login_t")}</h1>
      <p class="alert err" id="le" role="alert">${st.loginError ? t("login_bad") : ""}</p>
      <div class="field"><label for="u">${t("username")}</label><input id="u" type="text" autocomplete="username" autocapitalize="off" required></div>
      <div class="field"><label for="p">${t("password")}</label><input id="p" type="password" autocomplete="current-password" required></div>
      <button class="btn block" type="submit">${t("sign_in")}</button>
      <p class="small muted" style="margin:14px 0 0">${t("honest")}</p></form>`;
    $("#lf").addEventListener("submit", async e => {
      e.preventDefault();
      const ok = await Store.signIn($("#u").value, $("#p").value);
      st.loginError = !ok;
      if (ok) render(); else { $("#le").textContent = t("login_bad"); $("#p").value = ""; $("#p").focus(); }
    });
  }

  async function renderTab() {
    const panel = $("#panel");
    if (!panel) return;
    charts.forEach(c => c.destroy()); charts = [];
    if (st.tab === "orders") return ordersTab(panel, await Store.listOrders());
    if (st.tab === "dash") return dashTab(panel, await Store.listOrders());
    if (st.tab === "menu") return menuTab(panel, await Store.getMenu(true));
    if (st.tab === "promos") return promosTab(panel, await Store.getPromos());
    return dataTab(panel, await Store.listOrders());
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
        <div class="orow" data-code="${o.code}">
          <div class="who"><b>${o.code}</b>${o.demo ? `<span class="tag">${t("demo_tag")}</span>` : ""}<br>
            <span class="small muted">${Core.dmy(Core.parseVN(o.createdAt))} ${Core.hhmm(Core.parseVN(o.createdAt))} · ${esc(o.name)} · ${esc(o.phone)} · ${o.mode === "delivery" ? "🛵" : "🏪"}</span></div>
          <div class="items">${o.lines.map(l => `${l.qty}× ${esc(nm(l))} (${l.size})`).join(", ")}</div>
          <div class="amt">${Core.vnd(o.total)}</div>
          <div class="acts"><span class="st st-${o.status}">${UI.statusLabel(o.status)}</span>
            ${NEXT[o.status] ? `<button type="button" class="btn small" data-next="${o.code}">${t("next_step", { status: UI.statusLabel(NEXT[o.status]) })}</button>` : ""}
            <label class="visually-hidden" for="s-${o.code}">${t("change_status", { code: o.code })}</label>
            <select id="s-${o.code}" data-set="${o.code}">${Store.STATUSES.map(s => `<option value="${s}"${s === o.status ? " selected" : ""}>${UI.statusLabel(s)}</option>`).join("")}</select></div>
        </div>`).join("") || `<p class="empty">${t("no_orders")}</p>`}</div>
      ${list.length > st.shown ? `<p style="text-align:center;margin-top:14px"><button type="button" class="btn ghost" id="more">${t("show_more")}</button></p>` : ""}`;
    $$('input[name=sf]').forEach(r => r.onchange = () => { st.filter = r.value; st.shown = PAGE; ordersTab(panel, orders); });
    $("#oq").addEventListener("input", e => {
      st.q = e.target.value; st.shown = PAGE; ordersTab(panel, orders);
      const el = $("#oq"); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    });
    if ($("#more")) $("#more").onclick = () => { st.shown += PAGE; ordersTab(panel, orders); };
    const set = async (code, s) => {
      await Store.updateStatus(code, s);
      UI.toast(t("status_changed", { code, status: UI.statusLabel(s) }));
      const el = $(`[data-code="${code}"] select`); if (el) el.focus();
    };
    $$("[data-next]").forEach(b => b.onclick = () => { const o = orders.find(x => x.code === b.dataset.next); set(o.code, NEXT[o.status]); });
    $$("[data-set]").forEach(s => s.onchange = () => set(s.dataset.set, s.value));
  }

  /* ---------- 2. sales dashboard ---------- */
  // Net sales = subtotal - discount. Delivery fees and cancelled orders are excluded.
  function stats(orders, days) {
    const DAY = 86400000, today = Core.dayKey(Core.nowVN());
    const dayList = [];
    for (let i = days - 1; i >= 0; i--) dayList.push(Core.dayKey(Core.parseVN(today + "T12:00:00") - i * DAY));
    const inRange = orders.filter(o => o.status !== "cancelled" && Core.dayKey(Core.parseVN(o.createdAt)) >= dayList[0]);
    const perDay = Object.fromEntries(dayList.map(d => [d, 0]));
    const hours = {}; for (let h = 8; h <= 21; h++) hours[h] = 0;
    const cups = {};
    let net = 0, nCups = 0;
    for (const o of inRange) {
      const v = o.subtotal - o.discount;
      net += v;
      perDay[Core.dayKey(Core.parseVN(o.createdAt))] += v;
      const h = new Date(Core.parseVN(o.createdAt)).getUTCHours();
      hours[h] = (hours[h] || 0) + 1;
      for (const l of o.lines) { cups[l.id] = (cups[l.id] || 0) + l.qty; nCups += l.qty; }
    }
    const best = Object.entries(cups).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10);
    const items = Core.byId(Store.menuSync(true)), byCat = {};
    for (const id in cups) { const c = items[id] ? items[id].category : "other"; byCat[c] = (byCat[c] || 0) + cups[id]; }
    return { byCat: Object.entries(byCat).sort((a, b) => b[1] - a[1]), orders: inRange.length, net, aov: inRange.length ? Math.round(net / inRange.length) : 0, cups: nCups, perDay, hours, best, days };
  }
  function loadChart() {
    if (window.Chart) return Promise.resolve(true);
    return new Promise(resolve => {
      const local = () => { // CDN blocked or offline: use the copy shipped with the site
        if (window.Chart) return resolve(true);
        const s = document.createElement("script");
        s.src = "js/vendor/chart.umd.min.js"; s.onload = () => resolve(true); s.onerror = () => resolve(false);
        document.head.appendChild(s);
      };
      if (document.readyState === "complete") local(); else window.addEventListener("load", local, { once: true });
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
  /** Reads a picture file, crops it to a 400 x 400 square and returns it as a small JPEG that fits in browser storage. */
  function readPhoto(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const d = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas");
        c.width = c.height = 400;
        c.getContext("2d").drawImage(img, (img.naturalWidth - d) / 2, (img.naturalHeight - d) / 2, d, d, 0, 0, 400, 400);
        URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", .8));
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
        ${menu.items.map(i => `<tr class="${i.hidden ? "hidden-item" : ""}" data-id="${i.id}">
          <td><label class="mphoto" title="${t("m_change_photo")}">${UI.photo(i, 44)}<input type="file" accept="image/*" data-photo="${i.id}" aria-label="${t("m_change_photo")}: ${esc(i.name)}"></label></td>
          <td><b>${esc(field(i, "name"))}</b><br><span class="small muted">${esc(field(cats.find(c => c.id === i.category) || { name: i.category }, "name"))}${i.hidden ? " · " + t("m_hidden") : ""}</span></td>
          <td><label class="visually-hidden" for="p-${i.id}">${t("m_price")} ${esc(i.name)}</label><input id="p-${i.id}" type="number" min="1000" step="1000" value="${i.price}"></td>
          <td><label class="switch"><input type="checkbox" data-vis="${i.id}"${i.hidden ? "" : " checked"}><span class="visually-hidden">${t("m_visible")} ${esc(i.name)}</span></label></td>
          <td><button type="button" class="btn ghost small" data-save="${i.id}">${t("m_save")}</button></td></tr>`).join("")}
        </tbody></table></div></div>
      <form class="panel" id="addf" style="margin-top:16px" novalidate><h2>${t("m_add_t")}</h2>
        <p class="alert err" id="add-e" role="alert"></p>
        <div class="form-grid">
          <div class="field"><label for="a-name">${t("m_name_en")}</label><input id="a-name" type="text" maxlength="40"></div>
          <div class="field"><label for="a-name-vi">${t("m_name_vi")}</label><input id="a-name-vi" type="text" maxlength="40"></div>
          <div class="field"><label for="a-desc">${t("m_desc_en")}</label><input id="a-desc" type="text" maxlength="120"></div>
          <div class="field"><label for="a-desc-vi">${t("m_desc_vi")}</label><input id="a-desc-vi" type="text" maxlength="120"></div>
          <div class="field"><label for="a-cat">${t("m_cat")}</label><select id="a-cat">${cats.filter(c => c.id !== "topping").map(c => `<option value="${c.id}">${esc(field(c, "name"))}</option>`).join("")}</select></div>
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
      try { await Store.updateItem(f.dataset.photo, { photo }); UI.toast(t("m_saved")); } catch (e) { UI.toast(t("m_full")); }
    });
    $$("[data-save]").forEach(b => b.onclick = async () => {
      const id = b.dataset.save, v = Number($("#p-" + id).value);
      if (!Number.isInteger(v) || v < 1000) { UI.toast(t("m_price_bad")); $("#p-" + id).focus(); return; }
      await Store.updateItem(id, { price: v });
      UI.toast(t("m_saved"));
    });
    $$("[data-vis]").forEach(c => c.onchange = async () => { await Store.updateItem(c.dataset.vis, { hidden: !c.checked }); UI.toast(t("m_saved")); });
    $("#addf").addEventListener("submit", async e => {
      e.preventDefault();
      const name = $("#a-name").value.trim(), price = Number($("#a-price").value), cat = $("#a-cat").value;
      if (name.length < 2 || !Number.isInteger(price) || price < 1000) { $("#add-e").textContent = t("m_bad"); return; }
      let id = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "drink";
      while (menu.items.some(i => i.id === id)) id += "-2";
      const item = { id, category: cat, name, price, description: $("#a-desc").value.trim(), milk: $("#a-milk").checked };
      if ($("#a-nocaf").checked) item.caffeine = 0;
      const file = $("#a-photo").files[0];
      if (file) try { item.photo = await readPhoto(file); } catch (err) { $("#add-e").textContent = t("m_photo_bad"); return; }
      if ($("#a-name-vi").value.trim()) item.name_vi = $("#a-name-vi").value.trim();
      if ($("#a-desc-vi").value.trim()) item.description_vi = $("#a-desc-vi").value.trim();
      if ($("#a-cold").checked || cat === "smoothie" || cat === "juice") item.hot_ok = false;
      try { await Store.addItem(item); UI.toast(t("m_added", { name })); } catch (err) { $("#add-e").textContent = t("m_full"); }
    });
  }

  /* ---------- 4. promo codes ---------- */
  function promoOk(p) {
    return /^[A-Z0-9]{3,15}$/.test(p.code) && Number.isInteger(p.value) && Number.isInteger(p.min_subtotal) && p.min_subtotal >= 0 &&
      (p.kind === "percent" ? p.value >= 1 && p.value <= 90 : p.value >= 1000);
  }
  function promosTab(panel, promos) {
    const kindSel = (id, v) => `<select id="${id}"><option value="percent"${v === "percent" ? " selected" : ""}>${t("p_percent")}</option><option value="fixed"${v === "fixed" ? " selected" : ""}>${t("p_fixed")}</option></select>`;
    panel.innerHTML = `
      <div class="panel" style="padding:10px 14px"><div class="tbl-scroll" style="max-height:none"><table>
        <thead><tr><th>${t("p_code")}</th><th>${t("p_kind")}</th><th>${t("p_value")}</th><th>${t("p_min")}</th><th>${t("p_active")}</th><th></th></tr></thead><tbody>
        ${promos.map((p, i) => `<tr data-i="${i}"><td><b>${esc(p.code)}</b></td><td>${kindSel("k-" + i, p.kind)}</td>
          <td><input id="v-${i}" type="number" min="1" value="${p.value}" style="width:110px" aria-label="${t("p_value")} ${esc(p.code)}"></td>
          <td><input id="m-${i}" type="number" min="0" step="1000" value="${p.min_subtotal || 0}" style="width:120px" aria-label="${t("p_min")} ${esc(p.code)}"></td>
          <td><label class="switch"><input type="checkbox" id="a-${i}"${p.active !== false ? " checked" : ""}><span class="visually-hidden">${t("p_active")} ${esc(p.code)}</span></label></td>
          <td><button type="button" class="btn ghost small" data-psave="${i}">${t("m_save")}</button></td></tr>`).join("")}
        </tbody></table></div></div>
      <form class="panel" id="pf" style="margin-top:16px" novalidate><h2>${t("p_add_t")}</h2><p class="alert err" id="pe" role="alert"></p>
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
      await Store.savePromo(p); UI.toast(t("m_saved"));
    });
    $("#pf").addEventListener("submit", async e => {
      e.preventDefault();
      const p = { code: $("#n-code").value.trim().toUpperCase(), kind: $("#n-kind").value, value: Number($("#n-val").value), min_subtotal: Number($("#n-min").value), active: true };
      if (!promoOk(p)) { $("#pe").textContent = t("p_bad"); return; }
      if (promos.some(x => x.code === p.code)) { $("#pe").textContent = t("p_dup"); return; }
      await Store.savePromo(p); UI.toast(t("m_saved"));
    });
  }

  /* ---------- 5. export + reset ---------- */
  function csv(orders) {
    const menu = Store.menuSync(true), items = Core.byId(menu);
    const q = v => { const s = String(v == null ? "" : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ["order_code", "created_at", "status", "customer", "phone", "mode", "payment", "promo", "item", "size", "sugar_pct", "ice", "toppings",
      "qty", "unit_price", "line_total", "order_subtotal", "order_discount", "order_delivery_fee", "order_total", "demo"];
    const rows = [head];
    // Order amounts are written on each order's first row only, so summing a column gives the right total.
    orders.slice().reverse().forEach(o => o.lines.forEach((l, i) => rows.push([o.code, o.createdAt.replace("T", " "), o.status, o.name, o.phone, o.mode, o.payment, o.promo,
      items[l.id] ? items[l.id].name : l.id, l.size, l.sugar, l.ice, (l.toppings || []).map(x => items[x] ? items[x].name : x).join(" + "),
      l.qty, l.unit, l.unit * l.qty, i ? "" : o.subtotal, i ? "" : o.discount, i ? "" : o.deliveryFee, i ? "" : o.total, o.demo ? "yes" : "no"])));
    return "﻿" + rows.map(r => r.map(q).join(",")).join("\r\n") + "\r\n"; // BOM so Excel reads Vietnamese correctly
  }
  function dataTab(panel, orders) {
    panel.innerHTML = `
      <div class="charts">
        <div class="panel"><h2>${t("d_export_t")}</h2><p class="muted">${t("d_export_note")}</p><p>${t("d_count", { n: orders.length, real: orders.filter(o => !o.demo).length })}</p>
          <button type="button" class="btn" id="exp">${t("d_export")}</button></div>
        <div class="panel"><h2>${t("d_reset_t")}</h2><p class="muted">${t("d_reset_note")}</p><button type="button" class="btn ghost" id="reset">${t("d_reset")}</button></div>
      </div>`;
    $("#exp").onclick = () => {
      const blob = new Blob([csv(orders)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `pearlie-orders-v1-${Core.dayKey(Core.nowVN())}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    UI.confirmButton($("#reset"), "d_reset_sure", async () => { await Store.resetDemo(); UI.toast(t("d_reset_done")); });
  }
})();
