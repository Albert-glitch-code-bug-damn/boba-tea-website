/* Photo credits, built from the `credit` field of each menu item (CC BY / BY-SA licences require it). */
(function () {
  const { field } = I18N, { esc } = UI;
  /** "CC BY-SA 4.0" -> the licence text on creativecommons.org */
  function licenceUrl(l) {
    if (/^CC0/.test(l)) return "https://creativecommons.org/publicdomain/zero/1.0/";
    const m = /^CC (BY(?:-SA)?) (\d\.\d)/.exec(l);
    return m ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` : "";
  }
  UI.start(() => {
    const items = window.PEARLIE_MENU.items, vi = I18N.lang === "vi";
    document.getElementById("main").innerHTML = `
      <h1>${vi ? "Nguồn ảnh" : "Photo credits"}</h1>
      <p class="lead">${vi ? "Ảnh thật từ Wikimedia Commons và Flickr theo giấy phép mở, đã cắt vuông (ảnh kem phô mai được làm sáng thêm). Hai món topping, Trân châu trắng và Nha đam, là ảnh do AI (ChatGPT) tạo. Thương hiệu trên ly thuộc về chủ sở hữu và không liên quan đến Pearlie."
        : "Real photos from Wikimedia Commons and Flickr under open licences, cropped to a square (the cheese foam photo was also brightened). Two toppings, White Crystal Pearls and Aloe Vera, are pictures made with AI (ChatGPT). Brands on some cups belong to their owners and have no link to Pearlie."}</p>
      <div class="panel"><div class="tbl-scroll" style="max-height:none"><table class="ctable">
        <thead><tr><th></th><th>${vi ? "Món" : "Item"}</th><th>${vi ? "Ảnh gốc" : "Original photo"}</th><th>${vi ? "Tác giả" : "Author"}</th><th>${vi ? "Giấy phép" : "Licence"}</th></tr></thead><tbody>
        ${items.map(i => { const c = i.credit, u = c && licenceUrl(c.license || ""); return `<tr><td>${UI.photo(i, 44)}</td>
          <td>${esc(field(i, "name"))}</td>
          <td>${c ? (c.source ? `<a href="${esc(c.source)}" rel="noopener">${esc(c.title || c.site)}</a> <small class="muted">${esc(c.site || "")}</small>` : esc(c.title || "")) : (vi ? "Ảnh do quán tự cung cấp" : "Supplied by the shop")}</td>
          <td>${c ? esc(c.author) : "—"}</td><td>${c ? (u ? `<a href="${u}" rel="noopener">${esc(c.license)}</a>` : esc(c.license || "—")) : "—"}</td></tr>`; }).join("")}
        </tbody></table></div></div>`;
  });
})();
