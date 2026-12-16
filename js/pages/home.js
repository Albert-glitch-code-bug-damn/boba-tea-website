/* Home: hero, three promises, categories, customer favourites. */
(function () {
  const { t, field } = I18N, { esc } = UI;
  UI.watch = ["pearlie.menuEdits.v1"];
  const icon = d => `<div class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></div>`;
  const LEAF = "M5 19c0-9 5-14 15-14 0 10-5 15-13 14M5 21c1-5 4-8 8-10", SLIDERS = "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4", CLOCK = "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18";

  UI.start(() => {
    const menu = Store.menuSync();
    const drinks = menu.items.filter(i => i.category !== "topping");
    const heroIds = ["taro-cloud-milk-tea", "classic-pearl-milk-tea", "peach-orange-lemongrass-tea"];
    const hero = heroIds.map(id => drinks.find(d => d.id === id)).filter(Boolean);
    const favs = drinks.filter(i => i.badge).slice(0, 8);
    const cats = menu.categories.map(c => ({ c, items: menu.items.filter(i => i.category === c.id) })).filter(x => x.items.length);
    const welcome = Store.promosSync().find(p => p.code === "WELCOME20" && p.active !== false);
    document.getElementById("main").innerHTML = `
      <section class="hero">
        <div>
          <div class="eyebrow">${t("eyebrow")}</div>
          <h1>${t("hero_title")}</h1>
          <p>${t("hero_text")}</p>
          <div class="actions"><a class="btn" href="menu.html">${t("order_now")} →</a><a class="btn ghost" href="track.html">${t("track_my")}</a></div>
        </div>
        <div class="cups" aria-hidden="true">${hero.map(i => UI.photo(i, 170, "", true)).join("")}</div>
      </section>
      <section class="features" aria-label="Pearlie">
        <div class="feature fade">${icon(LEAF)}<div><b>${t("f1_t")}</b><span>${t("f1")}</span></div></div>
        <div class="feature fade">${icon(SLIDERS)}<div><b>${t("f2_t")}</b><span>${t("f2")}</span></div></div>
        <div class="feature fade">${icon(CLOCK)}<div><b>${t("f3_t")}</b><span>${t("f3")}</span></div></div>
      </section>
      <section aria-labelledby="cat-h">
        <div class="section-head"><h2 id="cat-h">${t("by_cat")}</h2></div>
        <div class="cats">${cats.map(({ c, items }) => `<a href="menu.html?cat=${c.id}">${UI.photo(items.find(i => i.credit || i.photo) || items[0], 96)}<b>${esc(field(c, "name"))}</b><small>${t("results", { n: items.length })}</small></a>`).join("")}</div>
      </section>
      <section aria-labelledby="fav-h">
        <div class="section-head"><h2 id="fav-h">${t("favourites")}</h2><a href="menu.html">${t("see_menu")} →</a></div>
        <div class="grid">${favs.map(i => UI.card(i)).join("")}</div>
      </section>
      ${welcome ? `<p class="strip">${esc(t("promo_strip")).replace("WELCOME20", "<b>WELCOME20</b>")}</p>` : ""}`;
  });
})();
