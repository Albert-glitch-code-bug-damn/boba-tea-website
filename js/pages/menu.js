/* Menu: categories, search, filters, sorting. All of them live in the URL (?cat=&q=&f=&sort=) so they survive a reload. */
(function () {
  const { t, field } = I18N, { esc, $, $$ } = UI;
  UI.watch = ["pearlie.menuEdits.v1"];
  const params = new URLSearchParams(location.search), FILTERS = Object.keys(Core.FILTERS);
  let cat = params.get("cat") || "all", query = params.get("q") || "", sort = params.get("sort") in Core.SORTS ? params.get("sort") : "menu";
  let on = (params.get("f") || "").split(",").filter(f => FILTERS.includes(f));

  function results(menu) {
    let html = "", n = 0;
    for (const c of menu.categories.filter(c => cat === "all" || c.id === cat)) {
      const items = menu.items.filter(i => i.category === c.id && Core.matchesText(i, query) && Core.passes(i, on));
      if (!items.length) continue;
      if (Core.SORTS[sort]) items.sort(Core.SORTS[sort]);
      html += `<section class="cat-head" aria-labelledby="h-${c.id}"><h2 id="h-${c.id}">${esc(field(c, "name"))}</h2><p>${esc(field(c, "blurb"))}</p></section>
               <div class="grid">${items.map((i, k) => UI.card(i, n + k < 4)).join("")}</div>`;
      n += items.length;
    }
    $("#count").textContent = t("results", { n });
    $("#results").innerHTML = n ? html : `<div class="empty"><svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="#C9A98C" stroke-width="2"/><path d="m20 20-4-4" stroke="#C9A98C" stroke-width="2" stroke-linecap="round"/></svg>
      <h2>${t("no_match_t")}</h2><p>${t("no_match")}</p><button type="button" class="btn" id="show-all">${t("show_all")}</button></div>`;
    if ($("#show-all")) $("#show-all").onclick = () => { cat = "all"; query = ""; on = []; syncUrl(); UI.rerender(); };
  }
  function syncUrl() {
    const p = new URLSearchParams();
    if (cat !== "all") p.set("cat", cat);
    if (query.trim()) p.set("q", query.trim());
    if (on.length) p.set("f", on.join(","));
    if (sort !== "menu") p.set("sort", sort);
    history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
  }

  UI.start(() => {
    const menu = Store.menuSync();
    if (cat !== "all" && !menu.categories.some(c => c.id === cat)) cat = "all";
    const chip = (id, label, n) => `<label class="chip"><input type="radio" name="cat" value="${id}"${cat === id ? " checked" : ""}><span>${esc(label)} <span class="n">${n}</span></span></label>`;
    document.getElementById("main").innerHTML = `
      <h1>${t("our_menu")}</h1><p class="lead">${t("menu_lead")}</p>
      <div class="toolbar">
        <div class="tabs-scroll"><fieldset class="chips" aria-label="${t("by_cat")}">${chip("all", t("all"), menu.items.length)}${menu.categories.map(c => chip(c.id, field(c, "name"), menu.items.filter(i => i.category === c.id).length)).join("")}</fieldset></div>
        <div class="search"><label for="q" class="visually-hidden">${t("search")}</label>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          <input id="q" type="search" placeholder="${t("search")}: ${t("search_ph")}" value="${esc(query)}" autocomplete="off"></div>
      </div>
      <div class="refine">
        <fieldset class="chips small-chips" aria-label="${t("filters")}">${FILTERS.map(f => `<label class="chip"><input type="checkbox" name="f" value="${f}"${on.includes(f) ? " checked" : ""}><span>${t("f_" + f)}</span></label>`).join("")}</fieldset>
        <div class="sort"><span class="muted small" id="count" aria-live="polite"></span><label for="sort" class="visually-hidden">${t("sort")}</label>
          <select id="sort">${Object.keys(Core.SORTS).map(s => `<option value="${s}"${s === sort ? " selected" : ""}>${t("sort_" + s)}</option>`).join("")}</select></div>
      </div>
      <div id="results"></div>`;
    const go = () => { syncUrl(); results(menu); };
    $$('input[name="cat"]').forEach(r => r.addEventListener("change", () => { cat = r.value; go(); }));
    $$('input[name="f"]').forEach(c => c.addEventListener("change", () => { on = $$('input[name="f"]:checked').map(x => x.value); go(); }));
    $("#sort").addEventListener("change", e => { sort = e.target.value; go(); });
    $("#q").addEventListener("input", e => { query = e.target.value; go(); });
    const tab = $('input[name="cat"]:checked'); // a category opened by link may sit outside the scrolling row on a phone
    if (tab && cat !== "all") tab.closest(".tabs-scroll").scrollLeft = tab.parentElement.offsetLeft - 40;
    results(menu);
  });
})();
