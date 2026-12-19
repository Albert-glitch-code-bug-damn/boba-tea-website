/* Pearlie helper: the chat button on every page. English and Vietnamese.

   Two assistants share this window:
   - The AI: a real Claude model. The browser talks only to the shop's own small server (folder worker/), which
     holds the key and the limits. The AI can only SUGGEST things; box 1 lists every action the site will run, and each
     one is checked against the menu first.
   - The rules: look for known words and answer from data/menu.js, fully in the browser. They answer the fixed buttons, and
     everything when the AI is off, busy or over its daily budget, or when the site is opened by double-click.

   File map:  1 AI · 2 texts · 3 reading a message · 4 finding drinks · 5 answers · 6 chat window            */
(function () {
  "use strict";

  /* ======================================================================================================
     1. THE AI. To switch it off in the website: on: false. Limits and model: worker/wrangler.jsonc.
     Never write an API key in this file: everyone who opens the website could read and use it.
     ====================================================================================================== */
  const AI = Object.assign({ on: true, url: "https://pearlie-chat.pearlie-chat.workers.dev/chat", timeout: 20000 }, window.PEARLIE_AI); // PEARLIE_AI: only set by the tests
  const web = typeof location !== "undefined" && /^https?:$/.test(location.protocol); // a page opened by double-click may not call the server
  let off = null; // { until, reason } after a failed call: the rules answer until then
  const aiOn = () => !!(AI.on && AI.url && web && !(off && off.until > Date.now()));

  /** Phone, card and e-mail numbers are taken out before a message leaves the browser. */
  const mask = t => String(t).replace(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/g, "[removed]").replace(/\b\d{4}([ -]?)\d{4}\1\d{4}\1\d{1,7}\b/g, "[removed]").replace(/(?:\+?84|\b0)(?:[ .-]?\d){9}\b/g, "[removed]");

  /** Sends only what the AI needs: the message, the last few messages, the cart, active promo codes and admin changes to the menu. */
  async function askAI(text, history, L) {
    const menu = Store.menuSync(true), base = Core.byId(window.PEARLIE_MENU), prices = {}, hidden = [];
    menu.items.forEach(i => { if (base[i.id]) { if (i.hidden) hidden.push(i.id); if (i.price !== base[i.id].price) prices[i.id] = i.price; } });
    const body = { message: mask(text), lang: L, history: history.slice(-8).map(h => ({ who: h.who, text: mask(h.text).slice(0, 400) })), prices, hidden, promo: Store.getCartPromo(),
      cart: Store.getCart().slice(0, 20).map(({ id, size, sugar, ice, toppings, qty }) => ({ id, size, sugar, ice, toppings, qty })),
      promos: Store.promosSync().filter(p => p.active !== false).map(p => ({ code: p.code, kind: p.kind, value: p.value, min_subtotal: p.min_subtotal || 0 })) };
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), AI.timeout);
    let a;
    try {
      const r = await fetch(AI.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
      a = await r.json();
    } catch (e) { a = { reason: "down" }; } finally { clearTimeout(timer); }
    if (a && a.ok === true) { off = null; return a; }
    if (a && a.reason === "refused") return null; // the AI declined this one message: the rules answer it
    const reason = /^(visitor_minute|visitor_day|budget)$/.test(a && a.reason) ? a.reason : "down";
    off = { reason, until: Date.now() + Math.min(Math.max(+(a && a.retry) || 60, 5), 3600) * 1000 };
    return null;
  }

  /** The fixed list of things an AI answer can make the site do: show drinks, add checked drinks to the cart,
      look up an order code, apply an active promo code, show a link to one of four pages. Anything else is ignored. */
  const PAGES = { menu: ["l_menu", "menu.html"], cart: ["l_cart", "cart.html"], checkout: ["l_checkout", "checkout.html"], track: ["l_track", "track.html"] };
  async function runAI(a, text, ix, L, st) {
    let say1 = typeof a.reply === "string" ? a.reply.slice(0, 900).trim() : "";
    const parts = [], chips = [], list = x => Array.isArray(x) ? x : [];
    const codeIn = t => Core.orderCode(t);
    const code = codeIn(String(a.order || "")) || (codeIn(say1) && codeIn(text));
    if (code) { const o = await orderInfo(code, ix, L, st); say1 = ""; parts.push(o.text); chips.push(...o.chips); } // what the site found, never what the AI says about an order
    else if (codeIn(say1)) { say1 = say(L, "ask_code"); chips.push(link(L, "l_track", "track.html")); }
    const wanted = list(a.add).slice(0, 6), lines = wanted.map(l => Core.cleanLine(ix.menu, l)).filter(Boolean);
    if (lines.length) { const r = addLines({ lines, notes: [] }, ix, L, st); parts.push(r.text); chips.push(...r.chips); }
    if (lines.length < wanted.length) { if (!lines.length) say1 = ""; parts.push(say(L, "add_failed")); }
    const promo = Core.findPromo(Store.promosSync(), a.promo);
    if (promo) { const r = applyPromo(promo, ix, L); if (!lines.length) { say1 = ""; chips.push(...r.chips); } parts.push(r.text); } // the site says what the code does, not the AI
    else if (a.promo) { say1 = ""; parts.push(I18N.STRINGS.promo_invalid[L === "vi" ? 1 : 0].replace("{code}", String(a.promo).slice(0, 15))); chips.push(chip(L, "q_promo")); }
    if (Object.prototype.hasOwnProperty.call(PAGES, a.page)) chips.push(link(L, ...PAGES[a.page]));
    const cards = lines.length ? [] : [...new Set(list(a.drinks))].filter(id => ix.menu.items.some(i => i.id === id && i.category !== "topping")).slice(0, 3);
    if (!say1 && !parts.length && !cards.length) return null;
    const seen = new Set();
    return { ai: true, text: [say1 || (parts.length ? "" : say(L, "rec", { why: "" }))].concat(parts).filter(Boolean).join("\n"), cards,
             chips: chips.concat(chips.length > 2 ? [] : starters(L).slice(0, 4)).filter(c => !seen.has(c.t) && seen.add(c.t)) };
  }

  /* ---------- 2. texts: [English, Vietnamese] ---------- */
  const TX = {
    title: ["Pearlie helper", "Trợ lý Pearlie"],
    sub: ["Rule-based assistant, not an AI", "Trả lời theo quy tắc, không phải AI"],
    open: ["Open chat", "Mở trò chuyện"], close: ["Close chat", "Đóng trò chuyện"], fab: ["Ask us", "Hỏi quán"],
    restart: ["Start over", "Bắt đầu lại"], ph: ["Ask about drinks, prices, orders…", "Hỏi về món, giá, đơn hàng…"],
    send: ["Send", "Gửi"], input: ["Your message", "Tin nhắn của bạn"], you: ["You", "Bạn"],
    sub_ai: ["AI assistant. Answers can be wrong.", "Trợ lý AI. Câu trả lời có thể sai."],
    note: ["An AI service reads your messages. Please do not type personal or payment details.", "Dịch vụ AI sẽ đọc tin nhắn. Vui lòng không nhập thông tin cá nhân hay thanh toán."],
    note_rules: ["Please do not type personal or payment details.", "Vui lòng không nhập thông tin cá nhân hay thanh toán."],
    hi_ai: ["Hi! I am Pearlie's AI assistant. Tell me what you feel like and I can suggest a drink, add it to your cart, or check an order. I can make mistakes, so please check your cart before you pay.",
            "Chào bạn! Mình là trợ lý AI của Pearlie. Bạn thích uống gì cứ nói, mình gợi ý món, thêm vào giỏ hoặc tra đơn giúp. Mình có thể nhầm, nên bạn xem lại giỏ hàng trước khi thanh toán nhé."],
    typing: ["Writing an answer…", "Đang trả lời…"],
    off_down: ["The AI assistant cannot be reached right now, so the simple rule-based assistant is answering.", "Hiện không kết nối được trợ lý AI, nên trợ lý theo quy tắc đơn giản sẽ trả lời."],
    off_budget: ["The AI assistant has used up its budget for today, so the simple rule-based assistant is answering.", "Trợ lý AI đã dùng hết ngân sách hôm nay, nên trợ lý theo quy tắc đơn giản sẽ trả lời."],
    off_visitor_minute: ["That was a lot of messages in a short time. The AI assistant is back within a minute; until then the simple rule-based assistant is answering.", "Bạn nhắn hơi nhanh. Trợ lý AI sẽ quay lại trong vòng một phút; trong lúc chờ, trợ lý theo quy tắc đơn giản sẽ trả lời."],
    off_visitor_day: ["You have reached today's number of messages for the AI assistant, so the simple rule-based assistant is answering.", "Bạn đã dùng hết số tin nhắn với trợ lý AI hôm nay, nên trợ lý theo quy tắc đơn giản sẽ trả lời."],
    add_failed: ["I could not add everything: an item is not on the menu. Please pick it on the menu page.", "Mình không thêm được hết: có món không nằm trong thực đơn. Bạn chọn ở trang thực đơn giúp mình nhé."],
    hi: ["Hi! I can suggest a drink, add it to your cart, or check an order. I follow simple rules and I am not an AI, so short questions work best.",
         "Chào bạn! Mình có thể gợi ý món, thêm vào giỏ hoặc tra đơn. Mình trả lời theo quy tắc có sẵn, không phải AI, nên câu hỏi ngắn sẽ dễ hiểu nhất."],
    bot: ["I am a rule-based assistant, not a person and not an AI model. I match words in your message and answer from the shop's menu data.",
          "Mình là trợ lý theo quy tắc, không phải người và cũng không phải mô hình AI. Mình dò từ khóa trong tin nhắn rồi trả lời từ dữ liệu thực đơn của quán."],
    unknown: ["Sorry, I did not understand that. I only know about this shop. You can pick one of these:",
              "Xin lỗi, mình chưa hiểu câu này. Mình chỉ biết về quán thôi. Bạn chọn thử một mục nhé:"],
    thanks: ["You are welcome! Anything else?", "Không có gì! Bạn cần gì thêm không?"],
    bye: ["See you soon!", "Hẹn gặp lại bạn!"],
    // quick buttons: label + what it "says"
    q_rec: ["Recommend a drink", "Gợi ý món"], q_nocaf: ["Caffeine-free", "Không caffeine"], q_cheap: ["Under 45,000 ₫", "Dưới 45,000 ₫"],
    q_track: ["Track my order", "Tra đơn hàng"], q_promo: ["Promo codes", "Mã giảm giá"], q_how: ["How to order", "Cách đặt hàng"],
    q_deliv: ["Delivery", "Giao hàng"], q_hours: ["Opening hours", "Giờ mở cửa"], q_tops: ["Toppings", "Topping"], q_fruity: ["Something fruity", "Món vị trái cây"],
    q_creamy: ["Something creamy", "Món béo ngậy"], q_hot: ["Hot drinks", "Đồ uống nóng"], q_more: ["Show me others", "Gợi ý món khác"],
    q_cheaper: ["Something cheaper", "Món rẻ hơn"], q_undo: ["Undo", "Hoàn tác"], q_menu: ["Show the menu", "Xem thực đơn"], q_cart: ["My cart", "Giỏ của mình"],
    l_menu: ["Open the menu", "Mở thực đơn"], l_cart: ["View cart", "Xem giỏ"], l_checkout: ["Checkout", "Thanh toán"], l_track: ["Open order page", "Mở trang đơn"],
    c_add: ["Add", "Thêm"],
    // recommendations
    rec: ["Here is what I would pick{why}:", "Mình gợi ý{why}:"],
    rec_more: ["Here are some others{why}:", "Vài món khác{why}:"],
    rec_pop: ["These are customer favourites:", "Đây là những món được yêu thích:"],
    rec_none: ["Nothing on the menu matches all of that{why}. The closest I have:", "Không có món nào khớp hết yêu cầu{why}. Gần nhất là:"],
    rec_end: ["That is everything that matches{why}. Try changing one wish, for example the taste or the budget.", "Hết món phù hợp rồi{why}. Bạn thử đổi một yêu cầu, ví dụ vị hoặc giá nhé."],
    rec_less: ["You can also set the sugar to 0%, 30% or 50% on any drink.", "Món nào cũng chỉnh đường được: 0%, 30% hoặc 50%."],
    rec_ask: ["What are you in the mood for?", "Hôm nay bạn thích uống kiểu nào?"],
    why_budget: ["up to {n}", "tối đa {n}"], why_nocaf: ["caffeine-free", "không caffeine"], why_lowcaf: ["low in caffeine", "ít caffeine"], why_strong: ["strong in caffeine", "nhiều caffeine"],
    why_hot: ["served hot", "uống nóng"], why_cold: ["cold", "uống lạnh"], why_nomilk: ["without milk", "không sữa"], why_not: ["not {x}", "không {x}"], why_less: ["not too sweet", "ít ngọt"],
    t_fruity: ["fruity", "vị trái cây"], t_sour: ["tangy", "chua nhẹ"], t_creamy: ["creamy", "béo"], t_sweet: ["sweet", "ngọt"], t_fresh: ["refreshing", "thanh mát"],
    t_bitter: ["bold", "đậm"], t_choco: ["chocolatey", "vị sô cô la"], t_floral: ["floral", "thơm hoa"], t_nutty: ["nutty", "bùi"], t_coffee: ["coffee", "cà phê"],
    // one drink
    which: ["I found more than one. Which one do you mean?", "Có vài món giống vậy. Bạn muốn món nào?"],
    which_add: ["Which one shall I add?", "Bạn muốn thêm món nào?"],
    info: ["{name}: {desc}\nM {m}, L {l}. {caf} {milk} {hot}", "{name}: {desc}\nM {m}, L {l}. {caf} {milk} {hot}"],
    info_top: ["{name} is a topping: {desc}\n+{m} on any drink.", "{name} là topping: {desc}\n+{m} cho mỗi ly."],
    price: ["{name} is {m} for size M and {l} for size L. Toppings cost {t1} to {t2} each.", "{name} giá {m} cỡ M và {l} cỡ L. Topping từ {t1} đến {t2} mỗi loại."],
    caf0: ["No caffeine.", "Không caffeine."], caf1: ["Low caffeine.", "Ít caffeine."], caf2: ["Medium caffeine.", "Caffeine vừa."], caf3: ["High caffeine.", "Nhiều caffeine."],
    milk1: ["Contains milk.", "Có sữa."], milk0: ["No milk.", "Không sữa."],
    hot1: ["Can be served hot.", "Uống nóng được."], hot0: ["Cold only.", "Chỉ uống lạnh."],
    hot_yes: ["Yes, {name} can be served hot. Choose “Hot” under ice.", "Được, {name} uống nóng được. Bạn chọn “Nóng” ở mục đá nhé."],
    hot_no: ["No, {name} is cold only.", "Không, {name} chỉ uống lạnh."],
    // cart
    added: ["Added to your cart:\n{lines}", "Đã thêm vào giỏ:\n{lines}"],
    added_total: ["Cart total: {total}.", "Tổng giỏ hàng: {total}."],
    no_hot: ["{name} cannot be served hot, so I added it cold.", "{name} không uống nóng được nên mình thêm ly lạnh."],
    def_note: ["Anything you did not mention is the usual: size M, 100% sugar, full ice (cappuccino and egg coffee come hot).", "Phần bạn không nói thì theo mức thông thường: cỡ M, 100% đường, 100% đá (cappuccino và cà phê trứng dùng nóng)."],
    top_alone: ["Toppings go on a drink. Open a drink to add {name}, or write for example “add taro milk tea with {name}”.", "Topping đi kèm đồ uống. Bạn mở một món để thêm {name}, hoặc nhắn ví dụ “thêm trà sữa khoai môn kèm {name}”."],
    undone: ["Done, I removed it again.", "Xong, mình đã bỏ món vừa thêm."], no_undo: ["There is nothing to undo.", "Không có gì để hoàn tác."],
    cart_empty: ["Your cart is empty.", "Giỏ hàng đang trống."],
    cart: ["In your cart:\n{lines}\nTotal {total}{promo}, before any delivery fee.", "Trong giỏ có:\n{lines}\nTổng {total}{promo}, chưa tính phí giao."],
    cart_promo: [" with {code}", " đã áp dụng {code}"],
    cart_edit: ["You can change amounts or remove drinks on the cart page.", "Bạn đổi số lượng hoặc xóa món ở trang giỏ hàng nhé."],
    // orders
    ask_code: ["Please type your order code, for example PL7K3M9QX2. It is on your confirmation page.", "Bạn nhập mã đơn nhé, ví dụ PL7K3M9QX2. Mã nằm ở trang xác nhận."],
    order: ["Order {code}: {status}.\n{lines}\nTotal {total}, placed {placed}.{eta}", "Đơn {code}: {status}.\n{lines}\nTổng {total}, đặt lúc {placed}.{eta}"],
    eta_p: [" Estimated ready: {t}.", " Dự kiến xong: {t}."], eta_d: [" Estimated delivery: {t}.", " Dự kiến giao: {t}."],
    no_order: ["I cannot find order {code}. Check the code, or type another one.", "Không tìm thấy đơn {code}. Bạn kiểm tra lại mã hoặc nhập mã khác."],
    order_down: ["I cannot look up orders right now, because the shop's server cannot be reached. Please try again later.", "Hiện mình chưa tra được đơn vì không kết nối được máy chủ của quán. Bạn thử lại sau nhé."],
    // shop facts
    hours: ["We are open every day {open}–{close}; last order {last}. Right now we are {now}.", "Quán mở cửa hằng ngày {open}–{close}, nhận đơn cuối lúc {last}. Hiện tại quán {now}."],
    now_open: ["open", "đang mở"], now_closed: ["closed, but you can order for our next opening", "đang đóng cửa, nhưng bạn vẫn đặt trước được"],
    deliv: ["Delivery costs {fee} and is free for orders from {free} (after discounts). Allow about 20 minutes on the road after your drinks are made. Pickup is free.",
            "Phí giao {fee}, miễn phí cho đơn từ {free} (sau giảm giá). Giao mất khoảng 20 phút sau khi pha xong. Nhận tại quán thì miễn phí."],
    promos: ["Codes you can use now:\n{list}\nEnter one in the cart, one code per order.", "Mã đang dùng được:\n{list}\nNhập mã ở giỏ hàng, mỗi đơn một mã."],
    promo_none: ["There are no promo codes right now.", "Hiện chưa có mã giảm giá."],
    p_pct: ["{code}: {n}% off your drinks", "{code}: giảm {n}% tiền nước"], p_fix: ["{code}: {amount} off", "{code}: giảm {amount}"], p_min: [", orders from {amount}", ", đơn từ {amount}"],
    p_ok: ["{code} is set on your cart. You save {d}.", "Đã áp dụng {code} cho giỏ hàng. Bạn được giảm {d}."],
    p_wait: ["{code} is saved, but it needs a cart of at least {min}. It will apply by itself once you reach it.", "Đã lưu mã {code}, nhưng cần đơn tối thiểu {min}. Khi đủ, mã sẽ tự áp dụng."],
    place: ["Pick up at {addr}. This is a fictional shop for a university project, so please do not travel there.", "Nhận tại {addr}. Đây là quán giả lập cho đồ án đại học, bạn đừng đến thật nhé."],
    addr: ["Pearlie, 12 Ly Tu Trong, District 1", "Pearlie, 12 Lý Tự Trọng, Quận 1"],
    pay: ["You can pay cash when you receive your order, or by bank transfer with the QR code at checkout. The QR code is a demo placeholder, no real money moves.",
          "Bạn trả tiền mặt khi nhận hàng, hoặc chuyển khoản bằng mã QR lúc thanh toán. Mã QR chỉ để minh họa, không có giao dịch thật."],
    how: ["1. Pick a drink from the menu.\n2. Choose size, sugar, ice and toppings, then add it to the cart.\n3. Enter a promo code if you have one.\n4. At checkout choose pickup or delivery and how to pay.\n5. Keep the order code to track it.\nOr just tell me, for example “add 2 matcha latte, less sugar”.",
          "1. Chọn món trong thực đơn.\n2. Chọn cỡ, đường, đá, topping rồi thêm vào giỏ.\n3. Nhập mã giảm giá nếu có.\n4. Khi thanh toán, chọn nhận tại quán hoặc giao hàng và cách trả tiền.\n5. Giữ mã đơn để tra cứu.\nHoặc nhắn cho mình, ví dụ “thêm 2 matcha latte ít đường”."],
    levels: ["Sugar: 0, 30, 50, 70 or 100%. Ice: 0, 30, 50, 70 or 100%, or hot for most drinks. Changing them is free.", "Đường: 0, 30, 50, 70 hoặc 100%. Đá: 0, 30, 50, 70 hoặc 100%, hoặc uống nóng với phần lớn món. Đổi mức không tốn thêm tiền."],
    sizes: ["Two sizes: M, and L for {n} more.", "Có 2 cỡ: M, và L thêm {n}."],
    tops: ["Toppings, added to any drink:\n{list}", "Topping, thêm vào món nào cũng được:\n{list}"],
    caf: ["{n} drinks have no caffeine. Coffee and matcha have the most, then black tea and oolong. Smoothies, juices and fresh-milk drinks are mostly caffeine-free. Some without caffeine:",
          "Có {n} món không caffeine. Cà phê và matcha nhiều nhất, rồi đến hồng trà và ô long. Sinh tố, nước ép và sữa tươi phần lớn không có caffeine. Vài món không caffeine:"],
    milk: ["{n} drinks are made without milk. Each drink page says if it contains milk. This is demo information: with a real allergy, always ask the staff. Some without milk:",
           "Có {n} món không dùng sữa. Trang từng món có ghi có sữa hay không. Đây là thông tin minh họa: nếu bị dị ứng thật, hãy hỏi nhân viên. Vài món không sữa:"],
    menu: ["We have {n} drinks and {m} toppings, from {lo} to {hi}. Pick a group:", "Quán có {n} món nước và {m} topping, giá từ {lo} đến {hi}. Chọn một nhóm:"],
    cat: ["{name}: {blurb}", "{name}: {blurb}"],
    cheap: ["Our lowest prices:", "Những món giá thấp nhất:"], dear: ["Our highest-priced drinks:", "Những món giá cao nhất:"],
    human: ["There is no phone line: this is a demo shop. I can answer questions about the menu, prices, delivery and your order.", "Quán không có số điện thoại vì đây là quán minh họa. Mình trả lời được về thực đơn, giá, giao hàng và đơn của bạn."],
    time: ["Most orders are ready in about 10 minutes, a little longer for many cups. Delivery adds about 20 minutes.", "Phần lớn đơn xong trong khoảng 10 phút, nhiều ly thì lâu hơn một chút. Giao hàng thêm khoảng 20 phút."],
    cancel: ["I cannot cancel an order. Staff change the status on the admin page.", "Mình không hủy đơn được. Nhân viên đổi trạng thái ở trang quản trị."]
  };
  const say = (L, key, v) => {
    let s = TX[key][L === "vi" ? 1 : 0];
    for (const k in v || {}) s = s.split("{" + k + "}").join(v[k]);
    return s.replace(/ +/g, " ");
  };

  /* ---------- 3. reading a message ---------- */
  // Vietnamese can be typed with or without accents. A word with accents must match exactly ("đào" is not "dao");
  // a word without accents matches any accented version ("dao" matches "đào").
  const plain = Core.plain;
  const isPlain = w => /^[\x00-\x7f]*$/.test(w);
  const words = s => String(s || "").toLowerCase().normalize("NFC").replace(/['’`]/g, "").replace(/(\d)\s*%/g, "$1%").replace(/[^\p{L}\p{N}%]+/gu, " ").trim().split(" ").filter(Boolean);
  const EN_SHORT = new Set("the can do to so me my an a no be on in or at it by we us long hot cold".split(" ")); // "the" is never read as "thẻ"
  const same = (typed, known) => typed === known || (isPlain(typed) && typed === plain(known) && (isPlain(known) || !EN_SHORT.has(typed))) || (isPlain(known) && known.length > 2 && (typed === known + "s" || typed === known + "es"));
  const cache = {};
  const phrases = list => cache[list] || (cache[list] = list.split("|").map(words));
  /** Position of the first listed phrase in the message, or -1. Lists look like "opening hours|mở cửa". */
  function find(toks, list) {
    for (const p of phrases(list)) for (let i = 0; i + p.length <= toks.length; i++) if (p.every((w, j) => same(toks[i + j], w))) return i;
    return -1;
  }
  const has = (toks, list) => find(toks, list) >= 0;
  /** The message without the listed phrases. */
  function cut(toks, list) {
    let out = toks.slice();
    for (const p of phrases(list).slice().sort((a, b) => b.length - a.length)) for (let i = 0; i + p.length <= out.length; i++) if (p.every((w, j) => same(out[i + j], w))) { out.splice(i, p.length); i--; }
    return out;
  }

  const W = {
    greet: "hi|hello|hey|good morning|good afternoon|good evening|xin chào|chào|alo", thanks: "thanks|thank you|thx|cảm ơn|cám ơn|tks", bye: "bye|goodbye|see you|tạm biệt",
    bot: "are you ai|are you an ai|are you a bot|are you a robot|are you human|are you real|are you a person|who are you|chatgpt|real person|bạn là ai|bạn là gì|là robot|là người thật|phải ai không|phải người không|có phải ai|có phải robot|có phải người",
    human: "call|hotline|phone number|talk to staff|talk to someone|contact|human|liên hệ|gọi điện|số điện thoại|gặp nhân viên|nhân viên",
    add: "add|order|buy|get me|give me|i want|i would like|id like|i like to have|ill have|ill take|ill get|can i have|can i get|may i have|thêm|đặt|mua|lấy|gọi|cho mình|cho em|cho tôi|cho anh|cho chị|cho tớ|cho xin|mình muốn|tôi muốn|em muốn|muốn uống",
    rec: "recommend|recommendation|suggest|suggestion|something|anything|what should i|what is good|whats good|which drink|which drinks|what drinks|surprise me|help me choose|pick for me|gợi ý|tư vấn|đề xuất|món gì|món nào|uống gì|gì ngon|nên uống|nên chọn|gì đó|chọn giúp|đồ uống nào",
    how: "how to order|how do i order|how can i order|how to buy|how does it work|how do i buy|cách đặt|đặt hàng thế nào|đặt như thế nào|đặt món thế nào|đặt sao|đặt hàng sao|hướng dẫn đặt|làm sao để đặt|mua như thế nào",
    cart: "my cart|the cart|in cart|view cart|show cart|basket|giỏ|giỏ hàng", checkout: "checkout|check out|pay now|thanh toán ngay", clear: "clear|empty my|remove|delete|xóa|xoá|bỏ món|bớt",
    track: "track|tracking|where is my order|wheres my order|my order|order status|check order|check my order|look up|order code|tra đơn|tra cứu|đơn của|đơn hàng của|kiểm tra đơn|xem đơn|đơn hàng đâu|đơn tới đâu|đơn đến đâu|mã đơn|trạng thái đơn|tình trạng đơn",
    cancel: "cancel|hủy đơn|huỷ đơn|hủy",
    promo: "promo|promotion|promotions|discount|voucher|coupon|deal|deals|sale|code|codes|mã giảm giá|mã giảm|khuyến mãi|khuyến mại|giảm giá|ưu đãi|mã khuyến mãi", use: "use|apply|dùng|áp dụng|nhập|add|thêm",
    deliv: "deliver|delivery|delivered|ship|shipping|shipping fee|giao hàng|giao tận nơi|giao tới|giao đến|giao không|phí giao|phí ship|có giao|ship không|giao",
    hours: "opening hours|open|opening|close|closing|closed|hours|what time|mở cửa|đóng cửa|giờ mở|mấy giờ|giờ làm việc",
    place: "where are you|address|location|located|where is the shop|where is your|where can i pick|pick up|pickup|địa chỉ|ở đâu|chỗ nào|nhận tại quán|đến lấy",
    pay: "pay|payment|cash|bank transfer|credit card|card|momo|qr|thanh toán|trả tiền|tiền mặt|chuyển khoản|thẻ",
    time: "how long|waiting time|wait time|bao lâu|mất bao lâu|chờ lâu|đợi lâu",
    price: "how much|price|prices|cost|costs|giá|bao nhiêu|nhiêu tiền|mấy tiền", tops: "topping|toppings|add on|add ons|đồ thêm",
    sugar: "sugar|sweetness|sweetness level|đường|độ ngọt|mức đường", ice: "ice|ice level|đá|mức đá", size: "size|sizes|kích cỡ|cỡ|kích thước",
    caf: "caffeine|caffein|cafein|cà phê in|mất ngủ", milk: "milk|dairy|lactose|vegan|allergy|allergies|allergic|allergen|allergens|có sữa|dị ứng|thuần chay|lactose",
    best: "best seller|best sellers|bestseller|bestsellers|popular|favourite|favorite|favourites|favorites|most ordered|signature|bán chạy|nổi tiếng|được yêu thích|yêu thích|đặc trưng|ngon nhất|hot nhất",
    cheap: "cheapest|lowest price|rẻ nhất|giá thấp nhất", dear: "most expensive|highest price|đắt nhất|mắc nhất", cheaper: "cheaper|less expensive|rẻ hơn|rẻ", more: "more|other|others|another|different|something else|next|món khác|khác|nữa",
    menu: "menu|what do you have|what do you sell|what do you serve|list|categories|thực đơn|có những món|có món|bán gì|có gì|danh mục", undo: "undo|hoàn tác|bỏ món vừa thêm|xóa món vừa thêm",
    nocaf: "caffeine free|no caffeine|without caffeine|zero caffeine|decaf|non caffeine|no caffein|free of caffeine|not contain caffeine|không caffeine|không có caffeine|ko caffeine|k caffeine|không cafein|không có cafein|không caffein|không có caffein|không mất ngủ|dễ ngủ|before bed|for kids|for children|my child|cho bé|cho trẻ em|bà bầu|pregnant",
    lowcaf: "low caffeine|less caffeine|little caffeine|ít caffeine|ít cafein|ít caffein", strong: "wake me up|wake up|stay awake|energy|lots of caffeine|high caffeine|strong caffeine|more caffeine|tired|sleepy|tỉnh táo|tỉnh ngủ|buồn ngủ|nhiều caffeine",
    weatherHot: "hot day|hot weather|hot outside|so hot|too hot|its hot|very hot|trời nóng|nóng quá|nắng nóng|nóng nực|nắng", weatherCold: "cold day|cold weather|cold outside|so cold|its cold|rainy|trời lạnh|lạnh quá|trời mưa|mưa",
    hot: "hot|warm|nóng|ấm", cold: "cold|iced|chilled|lạnh",
    nomilk: "no milk|without milk|milk free|dairy free|no dairy|non dairy|lactose free|lactose intolerant|vegan|không sữa|không có sữa|ko sữa|không dùng sữa|thuần chay",
    less: "not sweet|not too sweet|less sweet|not so sweet|less sugar|low sugar|ít ngọt|không ngọt|không quá ngọt|bớt ngọt|đỡ ngọt|ít đường"
  };
  const TASTE = {
    fruity: "fruity|fruit|fruits|trái cây|hoa quả", sour: "sour|tart|tangy|citrus|citrusy|chua|chua ngọt|chua chua", creamy: "creamy|milky|rich|thick|béo|béo ngậy|ngậy|béo béo",
    sweet: "sweet|dessert|ngọt|ngọt ngào", fresh: "fresh|refreshing|refresh|light|cooling|thirsty|thanh mát|thanh|mát|mát lạnh|giải khát|giải nhiệt|khát|nhẹ|nhẹ nhàng",
    bitter: "bitter|bold|strong|intense|đắng|đậm|đậm đà|đậm vị", choco: "chocolate|chocolatey|cocoa|socola|sô cô la|ca cao|cacao", floral: "floral|flowery|flower|hương hoa|thơm hoa", nutty: "nutty|roasted|roasty|bùi|rang"
  };
  const CATS = {
    "milk-tea": "milk tea|milk teas|bubble tea|boba tea|trà sữa", "fruit-tea": "fruit tea|fruit teas|trà trái cây|trà hoa quả|trà hoa trái", "fresh-milk": "latte|lattes|fresh milk|cocoa drinks|sữa tươi",
    "cheese-foam": "cheese foam|cheese tea|milk foam|cream cheese drinks|kem phô mai|kem cheese|phô mai|kem mặn", coffee: "coffee|coffees|espresso|cà phê|cafe|cafê|coffe",
    smoothie: "smoothie|smoothies|shake|blended|slush|sinh tố|đá xay", juice: "juice|juices|soda|sodas|sparkling|nước ép|nước trái cây"
  };
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, "một": 1, "hai": 2, "ba": 3, "bốn": 4, "năm": 5, "sáu": 6, "bảy": 7, "tám": 8, "chín": 9 };
  const VI_PLAIN = new Set("toi minh em cho khong ko gi bao nhieu mon tra sua duong nong gia giao hang don gio uong voi ly coc co duoi re them nao bao lau dat mua lay cua quan o dau may ca phe da it nhieu ngot chao xin goi y ban la".split(" "));
  const EN_PLAIN = new Set("i the a an do does you your have has is are what how want would like add my with under please can any me order track drink drinks tea hot cold for of and to something which where when much without less more no free fruity sweet milk hi hello thanks".split(" "));
  /** "vi" or "en": answer in the language of the message; unclear messages use the page language. */
  function langOf(text, toks) {
    if (/[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i.test(text.normalize("NFC"))) return "vi";
    const v = toks.filter(w => VI_PLAIN.has(w)).length, e = toks.filter(w => EN_PLAIN.has(w)).length;
    return v > e ? "vi" : e > v ? "en" : I18N.lang;
  }
  /** Price limit in dong: "under 50k", "dưới 50.000", "budget 60". null = none given. */
  function budgetOf(text) {
    const s = plain(text).replace(/(\d)[.,](\d{3})\b/g, "$1$2");
    const lim = /(?:under|below|less than|max(?:imum)?|up to|at most|within|budget(?: is| of)?|only have|have|around|about|duoi|khong qua|toi da|tam|khoang|co)\s*(?:of\s*)?(\d{2,6})(?!\s*%|\d)\s*(k\b|nghin|ngan|000|vnd|dong|d\b|₫)?/.exec(s);
    const bare = /\b(\d{2,3})\s*(?:k|nghin|ngan)\b|\b(\d{5,6})\s*(?:vnd|dong|d|₫)?/.exec(s);
    const n = lim ? +lim[1] : bare ? +(bare[1] || bare[2]) : 0;
    if (!n) return null;
    const v = n < 1000 ? n * 1000 : n;
    return v >= 10000 && v <= 500000 ? v : null;
  }
  /** Damerau-Levenshtein distance of at most 1: one wrong, missing, extra or swapped letter. */
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    const ra = a.slice(i), rb = b.slice(i);
    return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1) || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
  }

  /* ---------- 4. finding drinks ---------- */
  const OFTEN = new Set("there their these those where water money other right would could should about after again please thanks today later small drink drinks order orders price prices never every which while anything something nothing really makes house night lunch score capital weather football".split(" "));
  let idx = null, idxFor = "";
  function index() {
    const menu = Store.menuSync(), key = menu.items.map(i => i.id + i.name).join();
    if (idx && idxFor === key) return Object.assign(idx, { menu, byId: Core.byId(menu) });
    const docs = menu.items.map(i => ({ id: i.id, topping: i.category === "topping", names: [i.name, i.name_vi || ""].concat(i.aka || []).map(words).filter(n => n.length) }));
    const df = {};
    docs.forEach(d => new Set(d.names.slice(0, 2).flat().map(plain)).forEach(w => { df[w] = (df[w] || 0) + 1; }));
    const weight = w => Math.max(0.05, Math.log((docs.length + 1) / ((df[plain(w)] || 1) + 0.5)));
    const vocab = new Set(docs.flatMap(d => d.names.flat().map(plain)).filter(w => w.length >= 5));
    const known = new Set([...Object.values(W), ...Object.values(TASTE), ...Object.values(CATS)].join(" ").split(/[| ]+/).map(plain));
    idxFor = key;
    return (idx = { docs, weight, vocab: [...vocab], known, menu, byId: Core.byId(menu) });
  }
  /** Fix one-letter typos in drink words: "mathca" -> "matcha". Everyday words are left alone. */
  function fixTypos(toks, ix) {
    return toks.map(w => {
      if (w.length < 5 || !isPlain(w) || /\d/.test(w) || OFTEN.has(w) || ix.known.has(w) || ix.vocab.includes(w) || ix.vocab.includes(w.replace(/e?s$/, ""))) return w;
      const c = ix.vocab.filter(v => near(w, v));
      return c.length === 1 ? c[0] : w;
    });
  }
  const GENERIC = new Set("tea milk iced hot fresh cream drink tra sua tuoi nuoc da sweet white black green brown sugar kem xay ngot latte smoothie juice coffee ca phe sinh to ep soda trang den xanh duong foam cheese pho mai trai cay hong classic creamy truyen thong mon ly the of with va boba pearl pearls tran chau jelly thach".split(" "));
  /** Drinks (or toppings) named in the message, best first: [{id, score, used, full}]. */
  function matches(toks, ix, topping) {
    const out = [];
    for (const d of ix.docs) {
      if (d.topping !== !!topping) continue;
      let best = null;
      for (const n of d.names) {
        const run = (() => { for (let i = 0; i + n.length <= toks.length; i++) if (n.every((w, j) => same(toks[i + j], w))) return i; return -1; })();
        const used = run >= 0 ? n.map((_, j) => run + j) : n.map(w => toks.findIndex(t => same(t, w))).filter(i => i >= 0);
        const uniq = [...new Set(used)];
        const special = uniq.some(i => !GENERIC.has(plain(toks[i])));
        if (run < 0 && !special) continue;             // only everyday words such as "milk tea" matched
        const score = uniq.reduce((s, i) => s + ix.weight(toks[i]), 0) * (run >= 0 ? 1.6 : 1) + (run >= 0 ? 0.4 * n.length : 0);
        if (!best || score > best.score) best = { id: d.id, score, used: uniq, full: run >= 0 };
      }
      if (best) out.push(best);
    }
    return out.sort((a, b) => b.score - a.score);
  }
  /** {one} a clear match, {many} several equally good ones, or {} for none. */
  function pickDrink(toks, ix, topping) {
    const m = matches(toks, ix, topping);
    if (!m.length) return {};
    const tied = m.filter(x => x.score >= m[0].score * 0.8);
    return tied.length === 1 ? { one: m[0] } : { many: tied };
  }

  /* ---------- 5. answers ---------- */
  // reply() returns { text, cards: [drink ids], chips: [{t: label, say | href}] }. It may change the cart.
  const newState = () => ({ wish: null, shown: [], wait: null, undo: null });
  const chip = (L, key, v) => ({ t: say(L, key, v), say: say(L, key, v) });
  const link = (L, key, href) => ({ t: say(L, key), href });
  const nameOf = (i, L) => (L === "vi" && i.name_vi) || i.name;
  const descOf = (i, L) => (L === "vi" && i.description_vi) || i.description || "";
  const drinksOf = ix => ix.menu.items.filter(i => i.category !== "topping");
  const starters = L => [chip(L, "q_rec"), chip(L, "q_menu"), chip(L, "q_track"), chip(L, "q_promo"), chip(L, "q_deliv"), chip(L, "q_how")];

  function optionsOf(toks, text, item) {
    const s = text.toLowerCase(), o = {};
    if (has(toks, "l|large|size l|cỡ l|lớn|ly lớn|big")) o.size = "L"; else if (has(toks, "m|medium|size m|cỡ m|cỡ vừa")) o.size = "M";
    const snap = n => Core.SUGAR.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
    const su = /(\d{1,3})\s*%\s*(?:sugar|sweet|đường|duong|ngọt|ngot)|(?:sugar|sweetness|đường|duong|ngọt|ngot)\s*(\d{1,3})\s*%/.exec(s);
    const ic = /(\d{1,3})\s*%\s*(?:ice|đá|da\b)|(?:ice|đá|da)\s*(\d{1,3})\s*%/.exec(s);
    if (su) o.sugar = snap(+(su[1] || su[2])); else if (has(toks, "no sugar|without sugar|sugar free|unsweetened|zero sugar|không đường|ko đường|k đường")) o.sugar = 0;
    else if (has(toks, W.less + "|half sugar|half sweet|nửa đường|giảm đường")) o.sugar = 50;
    if (ic) o.ice = snap(+(ic[1] || ic[2])) + "%"; else if (has(toks, "no ice|without ice|không đá|ko đá|k đá")) o.ice = "0%"; else if (has(toks, "less ice|little ice|light ice|half ice|ít đá|nửa đá")) o.ice = "50%";
    else if (item && has(toks, W.hot)) o.ice = "Hot";
    const q = toks.findIndex((w, i) => /^\d{1,2}$/.test(w) && +w >= 1 && +w <= 20 && !/^(k|nghìn|ngàn|percent)$/.test(toks[i + 1] || ""));
    if (q >= 0) o.qty = +toks[q]; else { const w = toks.find((x, i) => x in NUM && i < toks.length - 1); if (w) o.qty = NUM[w]; }
    return o;
  }
  /** Reads "2 large matcha latte less sugar with pearls and a mango smoothie" into cart lines. */
  function readOrder(text, ix) {
    const parts = text.split(/[,;+&\n]|\s(?:and|và|va|plus)\s/i).filter(p => p.trim());
    const lines = [], notes = [];
    let early = {}, ask = null, toppingOnly = null;
    for (const part of parts) {
      const toks = fixTypos(words(part), ix), d = pickDrink(toks, ix, false);
      const item = d.one && ix.byId[d.one.id];
      const rest = item ? toks.map((w, i) => d.one.used.includes(i) ? "·" : w) : toks;
      // Toppings: full names only, longest first, so "white pearls" is not also read as "pearls".
      const tops = [];
      let left = rest.slice();
      for (const t of ix.docs.filter(x => x.topping).flatMap(x => x.names.map(n => ({ id: x.id, n }))).sort((a, b) => b.n.length - a.n.length)) {
        for (let i = 0; i + t.n.length <= left.length; i++) if (t.n.every((w, j) => same(left[i + j], w))) { tops.push(t.id); left = left.map((w, j) => j >= i && j < i + t.n.length ? "·" : w); break; }
      }
      const o = optionsOf(rest, part, item || lines.length);
      if (!item && d.many && !tops.length) { if (!ask) ask = { ids: d.many.slice(0, 4).map(x => x.id), opts: o }; continue; }
      const uniqTops = [...new Set(tops)];
      if (item) {
        const l = Object.assign({ id: item.id, size: "M", sugar: 100, ice: Core.defaultIce(item), toppings: uniqTops, qty: 1, note: "" }, early, o);
        early = {};
        if (l.ice === "Hot" && item.hot_ok === false) { l.ice = "100%"; notes.push(["no_hot", item]); }
        lines.push(l);
      } else if (lines.length) {
        const l = lines[lines.length - 1], { qty, ...rest2 } = o;
        Object.assign(l, rest2); l.toppings = [...new Set(l.toppings.concat(uniqTops))];
        if (l.ice === "Hot" && ix.byId[l.id].hot_ok === false) { l.ice = "100%"; notes.push(["no_hot", ix.byId[l.id]]); }
      } else { early = Object.assign(early, o); if (uniqTops.length) toppingOnly = uniqTops[0]; }
    }
    return { lines, notes, ask, toppingOnly };
  }
  function lineText(l, ix, L) {
    const i = ix.byId[l.id], vi = L === "vi";
    const ice = l.ice === "Hot" ? (vi ? "nóng" : "hot") : l.ice + (vi ? " đá" : " ice");
    const tops = l.toppings.map(t => nameOf(ix.byId[t], L)).join(", ");
    return `${l.qty} × ${nameOf(i, L)} (${l.size}, ${l.sugar}% ${vi ? "đường" : "sugar"}, ${ice}${tops ? ", " + tops : ""}): ${Core.vnd(Core.unitPrice(ix.menu, l) * l.qty)}`;
  }
  function addLines(r, ix, L, st) {
    let cart = Store.getCart();
    r.lines.forEach(l => { cart = Core.addLine(cart, Object.assign({}, l)); });
    Store.setCart(cart);
    st.undo = r.lines; st.wait = null;
    const tot = Core.totals(ix.menu, Store.promosSync(), cart, Store.getCartPromo(), false);
    const plainLine = r.lines.some(l => l.size === "M" && l.sugar === 100 && l.ice === Core.defaultIce(ix.byId[l.id]) && !l.toppings.length);
    return { text: [say(L, "added", { lines: r.lines.map(l => "• " + lineText(l, ix, L)).join("\n") })].concat(r.notes.map(([k, i]) => say(L, k, { name: nameOf(i, L) })), plainLine ? say(L, "def_note") : [], say(L, "added_total", { total: Core.vnd(tot.total) })).join("\n"),
             chips: [link(L, "l_cart", "cart.html"), link(L, "l_checkout", "checkout.html"), chip(L, "q_undo"), chip(L, "q_rec")] };
  }
  function undo(L, st) {
    if (!st.undo) return { text: say(L, "no_undo"), chips: starters(L) };
    const cart = Store.getCart();
    st.undo.forEach(l => { const c = cart.find(x => Core.lineKey(x) === Core.lineKey(l)); if (c) c.qty -= l.qty; });
    Store.setCart(cart.filter(l => l.qty > 0));
    st.undo = null;
    return { text: say(L, "undone"), chips: [chip(L, "q_cart"), chip(L, "q_rec")] };
  }

  /** What the customer wishes for, read from the message. */
  function wishOf(text, toks, ix) {
    const w = { taste: [], not: [], cat: null, notCat: null, budget: budgetOf(text), caf: null, temp: null, nomilk: false, less: false, ids: null };
    let t = toks;
    if (has(t, W.weatherHot)) { w.temp = "cold"; w.taste.push("fresh"); t = cut(t, W.weatherHot); }
    if (has(t, W.weatherCold)) { w.temp = "hot"; t = cut(t, W.weatherCold); }
    if (has(t, W.nocaf)) { w.caf = "no"; t = cut(t, W.nocaf); } else if (has(t, W.lowcaf)) { w.caf = "low"; t = cut(t, W.lowcaf); } else if (has(t, W.strong)) { w.caf = "strong"; t = cut(t, W.strong); }
    if (has(t, W.nomilk)) { w.nomilk = true; t = cut(t, W.nomilk); }
    if (has(t, W.less)) { w.less = true; t = cut(t, W.less); }
    for (const c in CATS) {
      const no = CATS[c].split("|").map(x => `no ${x}|not ${x}|without ${x}|không ${x}|không phải ${x}`).join("|");
      if (has(t, no)) { w.notCat = c; t = cut(t, no); } else if (!w.cat && has(t, CATS[c])) { w.cat = c; t = cut(t, CATS[c]); }
    }
    for (const k in TASTE) {
      const no = TASTE[k].split("|").map(x => `not ${x}|not too ${x}|no ${x}|không ${x}|không quá ${x}|đừng ${x}`).join("|");
      if (has(t, no)) { w.not.push(k); t = cut(t, no); } else if (has(t, TASTE[k])) { if (!w.taste.includes(k)) w.taste.push(k); t = cut(t, TASTE[k]); }
    }
    if (!w.temp) { if (has(t, W.hot)) w.temp = "hot"; else if (has(t, W.cold)) w.temp = "cold"; }
    const m = matches(t, ix, false).filter(x => x.used.some(i => !GENERIC.has(plain(t[i]))));
    if (m.length) w.ids = m.filter(x => x.score >= m[0].score * 0.8).map(x => x.id);
    w.any = !!(w.taste.length || w.not.length || w.cat || w.notCat || w.budget || w.caf || w.temp || w.nomilk || w.less || w.ids);
    return w;
  }
  function why(w, L, skipBudget) {
    const p = w.taste.map(k => say(L, "t_" + k)).concat(w.not.map(k => say(L, "why_not", { x: say(L, "t_" + k) })));
    if (w.less) p.push(say(L, "why_less"));
    if (w.caf) p.push(say(L, { no: "why_nocaf", low: "why_lowcaf", strong: "why_strong" }[w.caf]));
    if (w.nomilk) p.push(say(L, "why_nomilk"));
    if (w.temp) p.push(say(L, "why_" + w.temp));
    if (w.budget && !skipBudget) p.push(say(L, "why_budget", { n: Core.vnd(w.budget) }));
    return p.length ? ` (${p.join(", ")})` : "";
  }
  function fits(i, w) {
    const ts = i.taste || [];
    return (!w.cat || i.category === w.cat || (w.cat === "coffee" && ts.includes("coffee"))) && (!w.notCat || (i.category !== w.notCat && !(w.notCat === "coffee" && ts.includes("coffee")))) &&
      (!w.budget || i.price <= w.budget) && (w.caf !== "no" || i.caffeine === 0) && (w.caf !== "low" || (i.caffeine != null && i.caffeine <= 1)) && (w.caf !== "strong" || i.caffeine >= 3) &&
      (w.temp !== "hot" || i.hot_ok !== false) && (!w.nomilk || i.milk === false) && !w.not.some(k => ts.includes(k)) && (!w.ids || w.ids.includes(i.id)) &&
      (!w.taste.length || w.taste.some(k => ts.includes(k)));
  }
  function recommend(w, ix, L, st, more) {
    const score = i => (i.taste || []).filter(k => w.taste.includes(k)).length * 3 + (i.badge ? 1 : 0) - (w.less && (i.taste || []).includes("sweet") ? 2 : 0) + (w.temp === "cold" && i.hot_ok === false ? 0.5 : 0);
    const rank = list => list.map((i, n) => ({ i, s: score(i) - n / 1000 })).sort((a, b) => b.s - a.s).map(x => x.i);
    if (!more) st.shown = [];
    st.wish = w;
    let list = rank(drinksOf(ix).filter(i => fits(i, w))), key = more ? "rec_more" : "rec", extra = [];
    if (!list.length) { // nothing fits everything: drop the softest wishes first, and say so
      key = "rec_none";
      for (const drop of [{ taste: [], not: [] }, { taste: [], not: [], ids: null }, { taste: [], not: [], ids: null, cat: null }, { taste: [], not: [], ids: null, cat: null, budget: null }]) {
        list = rank(drinksOf(ix).filter(i => fits(i, Object.assign({}, w, drop))));
        if (w.budget && "budget" in drop) list = list.sort((a, b) => a.price - b.price);
        if (list.length) break;
      }
    }
    const fresh = list.filter(i => !st.shown.includes(i.id)).slice(0, 3);
    if (!fresh.length) { st.shown = []; return { text: say(L, "rec_end", { why: why(w, L) }), chips: [chip(L, "q_fruity"), chip(L, "q_creamy"), chip(L, "q_nocaf"), chip(L, "q_menu")] }; }
    st.shown = st.shown.concat(fresh.map(i => i.id));
    if (w.less) extra.push(say(L, "rec_less"));
    return { text: [say(L, w.any ? key : more ? "rec_more" : "rec_pop", { why: why(w, L) })].concat(extra).join(" "), cards: fresh.map(i => i.id),
             chips: [chip(L, "q_more"), chip(L, "q_cheaper"), w.caf === "no" ? chip(L, "q_fruity") : chip(L, "q_nocaf"), link(L, "l_menu", "menu.html")] };
  }

  async function orderInfo(code, ix, L, st) {
    let o;
    try { o = await Store.getOrder(code); } catch (e) { return { text: say(L, "order_down"), chips: [link(L, "l_track", "track.html?code=" + encodeURIComponent(code)), chip(L, "q_menu")] }; }
    if (!o) { st.wait = { kind: "code" }; return { text: say(L, "no_order", { code }), chips: [link(L, "l_track", "track.html"), chip(L, "q_menu")] }; }
    st.wait = null;
    const all = Core.byId(Store.menuSync(true)), at = Core.parseVN(o.createdAt);
    const eta = o.readyAt && (o.status === "new" || o.status === "preparing") ? say(L, o.mode === "delivery" ? "eta_d" : "eta_p", { t: Core.hhmm(Core.parseVN(o.readyAt)) }) : "";
    return { text: say(L, "order", { code: o.code, status: I18N.STRINGS["st_" + o.status][L === "vi" ? 1 : 0], total: Core.vnd(o.total), placed: Core.dmy(at) + " " + Core.hhmm(at), eta,
               lines: o.lines.map(l => `• ${l.qty} × ${all[l.id] ? nameOf(all[l.id], L) : l.id} (${l.size})`).join("\n") }),
             chips: [link(L, "l_track", "track.html?code=" + encodeURIComponent(o.code)), chip(L, "q_rec")] };
  }
  function drinkInfo(i, ix, L) {
    const p = Core.vnd(i.price);
    if (i.category === "topping") return { text: say(L, "info_top", { name: nameOf(i, L), desc: descOf(i, L), m: p }), chips: [chip(L, "q_tops"), link(L, "l_menu", "menu.html")] };
    return { text: say(L, "info", { name: nameOf(i, L), desc: descOf(i, L), m: p, l: Core.vnd(i.price + ix.menu.size_l_extra), caf: i.caffeine == null ? "" : say(L, "caf" + i.caffeine),
               milk: i.milk == null ? "" : say(L, i.milk ? "milk1" : "milk0"), hot: say(L, i.hot_ok === false ? "hot0" : "hot1") }).trim(), cards: [i.id], chips: [chip(L, "q_rec"), chip(L, "q_tops")] };
  }
  const promoLine = (p, L) => say(L, p.kind === "percent" ? "p_pct" : "p_fix", { code: p.code, n: p.value, amount: Core.vnd(p.value) }) + (p.min_subtotal ? say(L, "p_min", { amount: Core.vnd(p.min_subtotal) }) : "");

  const AI_CHIPS = ["q_rec", "q_nocaf", "q_cheap", "q_fruity", "q_creamy", "q_hot", "q_more", "q_cheaper"]; // these buttons ask for ideas, so the AI answers them
  /** Messages with one exact meaning stay with the rules: instant, free and never misread. */
  function forRules(text, st, button) {
    if (button && !AI_CHIPS.some(k => TX[k].includes(text))) return true;
    if (st.wait && (st.wait.kind === "code" ? /^\D*\d{4,6}\D*$/.test(text) || !!Core.orderCode(text, true) : /^\s*[1-4]\s*$/.test(text))) return true;
    return /^\s*pl/i.test(text) && !!Core.orderCode(text, true) || (!!st.undo && words(text).length <= 4 && has(words(text), W.undo));
  }
  /** One answer. history: earlier messages [{ who: "you" | "bot", text }]. button: the text came from a button. */
  async function reply(text, st, history, button) {
    const L = langOf(text, words(text));
    if (aiOn() && words(text).length && !forRules(text, st, button)) {
      const a = await askAI(text, history || [], L);
      const r = a && await runAI(a, text, index(), L, st);
      if (r) return r;
    }
    const told = off && st.told === off.until, r = await rulesReply(text, st);
    if (AI.on && web && off && off.until > Date.now() && !told) { st.told = off.until; r.text = say(L, "off_" + off.reason) + "\n\n" + r.text; }
    return r;
  }
  function applyPromo(p, ix, L) {
    const tot = Core.totals(ix.menu, Store.promosSync().filter(x => x.active !== false), Store.getCart(), p.code, false);
    Store.setCartPromo(p.code);
    return { text: tot.discount ? say(L, "p_ok", { code: p.code, d: Core.vnd(tot.discount) }) : say(L, "p_wait", { code: p.code, min: Core.vnd(Math.max(p.min_subtotal || 0, 1000)) }), chips: [link(L, "l_cart", "cart.html"), chip(L, "q_rec")] };
  }
  async function rulesReply(text, st) {
    text = text.replace(/\bcookies?\s*(?:and|&|n|'n')\s*cream\b/gi, "cookies cream"); // the only drink name people write with "and"
    const ix = index(), raw = words(text), toks = fixTypos(raw, ix), L = langOf(text, raw);
    const H = list => has(toks, list), wait = st.wait;
    st.wait = null;
    if (!toks.length) return { text: say(L, "unknown"), chips: starters(L) };

    // --- order codes ---
    const code = Core.orderCode(text) || (wait && wait.kind === "code" && (Core.orderCode(text, true) || Core.orderCode("PL" + ((/^\D*(\d{4,6})\D*$/.exec(text) || [])[1] || ""), true)));
    if (code) return H(W.cancel) ? { text: say(L, "cancel"), chips: [link(L, "l_track", "track.html?code=" + code)] } : orderInfo(code, ix, L, st);
    // --- answer to "which one?" ---
    if (wait && wait.kind === "which") {
      const n = /^\s*(?:number|no|số|so)?\s*([1-4])\s*$/i.exec(text), d = pickDrink(toks, ix, false);
      const id = n ? wait.ids[n[1] - 1] : d.one && wait.ids.includes(d.one.id) ? d.one.id : null;
      if (id) return wait.add ? addLines({ lines: [Object.assign({ id, size: "M", sugar: 100, ice: Core.defaultIce(ix.byId[id]), toppings: [], qty: 1, note: "" }, wait.opts, optionsOf(n ? [] : toks, n ? "" : text, true), wait.opts.qty ? { qty: wait.opts.qty } : {})].map(l => (l.ice === "Hot" && ix.byId[id].hot_ok === false ? Object.assign(l, { ice: "100%" }) : l)), notes: [] }, ix, L, st) : drinkInfo(ix.byId[id], ix, L);
    }
    if (H(W.undo)) return undo(L, st);
    // --- small talk ---
    if (H(W.bot)) return { text: say(L, "bot"), chips: starters(L) };
    if (toks.length <= 5 && H(W.thanks)) return { text: say(L, "thanks"), chips: starters(L) };
    if (toks.length <= 4 && H(W.bye)) return { text: say(L, "bye") };
    if (toks.length <= 4 && H(W.greet) && !H(W.add)) return { text: say(L, "hi"), chips: starters(L) };

    // --- promo codes ---
    const promos = Store.promosSync().filter(p => p.active !== false), named = promos.find(p => toks.includes(p.code.toLowerCase()));
    if (named && H(W.use)) return applyPromo(named, ix, L);
    if (H(W.how)) return { text: say(L, "how"), chips: [chip(L, "q_rec"), link(L, "l_menu", "menu.html")] };
    if (H(W.cancel)) return { text: say(L, "cancel"), chips: [chip(L, "q_track"), link(L, "l_cart", "cart.html")] };
    if (named || H(W.promo)) {
      if (!promos.length) return { text: say(L, "promo_none"), chips: starters(L) };
      return { text: say(L, "promos", { list: promos.map(p => "• " + promoLine(p, L)).join("\n") }), chips: promos.slice(0, 3).map(p => ({ t: (L === "vi" ? "Dùng " : "Use ") + p.code, say: (L === "vi" ? "Dùng " : "Use ") + p.code })).concat(link(L, "l_cart", "cart.html")) };
    }
    // --- cart and orders ---
    const d = pickDrink(cut(toks, "cảm ơn|cám ơn|ở đâu|lần đầu|bắt đầu"), ix, false);
    if (H(W.cart) && !(d.one && H(W.add))) {
      const cart = Store.getCart(), tot = Core.totals(ix.menu, promos, cart, Store.getCartPromo(), false);
      if (!tot.lines.length) return { text: say(L, "cart_empty"), chips: [chip(L, "q_rec"), link(L, "l_menu", "menu.html")] };
      return { text: say(L, "cart", { lines: tot.lines.map(l => "• " + lineText(l, ix, L)).join("\n"), total: Core.vnd(tot.total), promo: tot.discount ? say(L, "cart_promo", { code: tot.promo.code }) : "" }) + (H(W.clear) ? "\n" + say(L, "cart_edit") : ""),
               chips: [link(L, "l_cart", "cart.html"), link(L, "l_checkout", "checkout.html")] };
    }
    if (H(W.track) && !d.one) { st.wait = { kind: "code" }; return { text: say(L, "ask_code"), chips: [link(L, "l_track", "track.html")] }; }
    if (H(W.clear) && !H(W.add)) return { text: say(L, "cart_edit"), chips: [link(L, "l_cart", "cart.html")] };

    // --- shop facts ---
    const m = ix.menu;
    if (!d.one) {
      if (H(W.deliv)) return { text: say(L, "deliv", { fee: Core.vnd(m.delivery.fee), free: Core.vnd(m.delivery.free_over) }), chips: [chip(L, "q_promo"), chip(L, "q_hours"), chip(L, "q_rec")] };
      if (H(W.time)) return { text: say(L, "time"), chips: [chip(L, "q_deliv"), chip(L, "q_track")] };
      if (H(W.hours)) {
        const now = Core.hhmm(Core.nowVN());
        return { text: say(L, "hours", { open: m.hours.open, close: m.hours.close, last: m.hours.last_order, now: say(L, now >= m.hours.open && now < m.hours.last_order ? "now_open" : "now_closed") }), chips: [chip(L, "q_deliv"), chip(L, "q_rec")] };
      }
      if (H(W.place)) return { text: say(L, "place", { addr: say(L, "addr") }), chips: [chip(L, "q_hours"), chip(L, "q_deliv")] };
      if (H(W.human)) return { text: say(L, "human"), chips: starters(L) };
      if (H(W.checkout) || H(W.pay)) return { text: say(L, "pay"), chips: [link(L, "l_checkout", "checkout.html"), chip(L, "q_promo")] };
    }

    // --- one drink: price, hot, caffeine, milk, add, or general information ---
    const asksRec = H(W.rec), w = wishOf(text, toks, ix);
    const asksWhich = list => ({ many: list.map(x => x.id).slice(0, 4) });
    if (!asksRec && (d.one || d.many)) {
      const many = d.many && asksWhich(d.many).many, i = d.one && ix.byId[d.one.id];
      const isQuestion = H("is|does|can it|can you|do you have|có") && !H("i want|can i have|can i get|cho mình|cho em|cho tôi|thêm|add|order|đặt|mua");
      if (i && H(W.price)) {
        const tp = m.items.filter(x => x.category === "topping").map(x => x.price);
        return { text: say(L, "price", { name: nameOf(i, L), m: Core.vnd(i.price), l: Core.vnd(i.price + m.size_l_extra), t1: Core.vnd(Math.min(...tp)), t2: Core.vnd(Math.max(...tp)) }), cards: [i.id], chips: [chip(L, "q_tops"), chip(L, "q_promo")] };
      }
      if (H(W.add) && !isQuestion) {
        const r = readOrder(text, ix);
        if (r.ask) { st.wait = { kind: "which", add: true, ids: r.ask.ids, opts: r.ask.opts }; const base = r.lines.length ? addLines(r, ix, L, st).text + "\n" : ""; st.wait = { kind: "which", add: true, ids: r.ask.ids, opts: r.ask.opts }; return { text: base + say(L, "which_add"), cards: r.ask.ids, chips: [link(L, "l_menu", "menu.html")] }; }
        if (r.lines.length) return addLines(r, ix, L, st);
      }
      if (i && has(toks, W.hot) && isQuestion) return { text: say(L, i.hot_ok === false ? "hot_no" : "hot_yes", { name: nameOf(i, L) }), cards: [i.id], chips: [chip(L, "q_hot"), chip(L, "q_rec")] };
      if (i && !w.budget) return drinkInfo(i, ix, L);
      if (many) {
        const fit = d.many.map(x => ix.byId[x.id]).filter(x => fits(x, Object.assign({}, w, { ids: null, taste: [] })));
        if (w.budget || w.caf || w.nomilk || w.temp || w.less) return recommend(w, ix, L, st);
        st.wait = { kind: "which", add: false, ids: (fit.length ? fit.map(x => x.id) : many).slice(0, 4) };
        return { text: say(L, "which"), cards: st.wait.ids, chips: [link(L, "l_menu", "menu.html")] };
      }
    }
    // --- toppings ---
    const top = pickDrink(toks, ix, true);
    const topId = top.one ? top.one.id : top.many && top.many[0].full ? top.many[0].id : null;
    if (topId && !asksRec && !H(CATS["milk-tea"])) return H(W.add) ? { text: say(L, "top_alone", { name: nameOf(ix.byId[topId], L) }), chips: [chip(L, "q_rec"), link(L, "l_menu", "menu.html")] } : drinkInfo(ix.byId[topId], ix, L);
    if (H(W.tops)) return { text: say(L, "tops", { list: m.items.filter(i => i.category === "topping").map(i => `• ${nameOf(i, L)} +${Core.vnd(i.price)}`).join("\n") }), chips: [chip(L, "q_rec"), { t: say(L, "l_menu"), href: "menu.html?cat=topping" }] };

    // --- follow-ups to the last recommendation ---
    if (st.wish && H(W.cheaper) && !w.budget && !w.cat && !w.taste.length) {
      const last = st.shown.map(id => ix.byId[id]).filter(Boolean).map(i => i.price);
      return recommend(Object.assign({}, st.wish, { budget: Math.max(0, Math.min(...(last.length ? last : [60000])) - 1000), any: true }), ix, L, st);
    }
    if (st.wish && H(W.more) && !w.any) return recommend(st.wish, ix, L, st, true);
    // --- lists and general questions ---
    const byPrice = drinksOf(ix).slice().sort((a, b) => a.price - b.price);
    if (H(W.cheap)) return { text: say(L, "cheap"), cards: byPrice.slice(0, 3).map(i => i.id), chips: [chip(L, "q_promo"), chip(L, "q_rec")] };
    if (H(W.dear)) return { text: say(L, "dear"), cards: byPrice.slice(-3).reverse().map(i => i.id), chips: [chip(L, "q_cheap"), chip(L, "q_rec")] };
    if (H(W.cheaper) && !w.any) return recommend(Object.assign(w, { budget: 45000, any: true }), ix, L, st);
    if (H(W.caf) && !w.caf && !w.taste.length && !w.cat) { const l = drinksOf(ix).filter(i => i.caffeine === 0); return { text: say(L, "caf", { n: l.length }), cards: l.filter(i => i.badge).concat(l).slice(0, 3).map(i => i.id).filter((x, n, a) => a.indexOf(x) === n), chips: [chip(L, "q_nocaf"), chip(L, "q_hot")] }; }
    if (H(W.milk) && !w.cat && !w.taste.length && !w.budget) { const l = drinksOf(ix).filter(i => i.milk === false); return { text: say(L, "milk", { n: l.length }), cards: l.slice(0, 3).map(i => i.id), chips: [{ t: say(L, "l_menu"), href: "menu.html?f=nomilk" }, chip(L, "q_fruity")] }; }
    if ((H(W.sugar) || H(W.ice)) && !asksRec && !w.taste.length && !w.cat && !w.budget && !w.caf) return { text: say(L, "levels"), chips: [chip(L, "q_rec"), chip(L, "q_tops")] };
    if (H(W.size)) return { text: say(L, "sizes", { n: Core.vnd(m.size_l_extra) }), chips: [chip(L, "q_tops"), chip(L, "q_rec")] };
    if (H(W.best)) return recommend(Object.assign(w, { any: w.any }), ix, L, st);
    if (w.any) return recommend(w, ix, L, st);
    if (asksRec || H(W.add)) { const r = recommend(w, ix, L, st); r.text = say(L, "rec_ask") + " " + r.text; r.chips = [chip(L, "q_fruity"), chip(L, "q_creamy"), chip(L, "q_nocaf"), chip(L, "q_hot"), chip(L, "q_cheap")]; return r; }
    if (H(W.menu) || H(W.price)) return { text: say(L, "menu", { n: byPrice.length, m: m.items.length - byPrice.length, lo: Core.vnd(byPrice[0].price), hi: Core.vnd(byPrice[byPrice.length - 1].price) }),
      chips: m.categories.map(c => ({ t: nameOf(c, L), say: nameOf(c, L) })).concat(link(L, "l_menu", "menu.html")) };
    if (H(W.more)) return recommend(w, ix, L, st, true);

    // --- not understood: say so, offer choices, never guess ---
    return { text: say(L, "unknown"), chips: starters(L), unknown: true };
  }
  window.Chatbot = { reply, newState, aiOn, mask, TEXTS: TX };
  if (typeof document === "undefined") return; // tests/check.cjs runs the part above without a page

  /* ---------- 6. chat window ---------- */
  const { esc } = UI, lang = () => I18N.lang;
  let chat = Store.getChat() || { open: false, msgs: [], st: newState() }, busy = false;
  const root = document.createElement("div");
  root.id = "chat";
  root.innerHTML = `
    <button type="button" id="chat-fab" aria-haspopup="dialog" aria-expanded="false" aria-controls="chat-panel">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span></span></button>
    <section id="chat-panel" role="dialog" aria-labelledby="chat-title" hidden>
      <header><div><b id="chat-title"></b><small id="chat-sub"></small></div>
        <button type="button" id="chat-new" class="linkbtn"></button><button type="button" id="chat-x">×</button></header>
      <div id="chat-log" role="log" aria-live="polite" tabindex="0"></div>
      <form id="chat-form"><label for="chat-in" class="visually-hidden"></label><input id="chat-in" type="text" maxlength="200" autocomplete="off" enterkeyhint="send"><button class="btn small" type="submit"></button></form>
      <p id="chat-note"></p>
    </section>`;
  document.body.appendChild(root);
  const q = s => root.querySelector(s), fab = q("#chat-fab"), panel = q("#chat-panel"), log = q("#chat-log"), input = q("#chat-in");

  function labels() {
    const L = lang();
    fab.querySelector("span").textContent = say(L, "fab"); fab.setAttribute("aria-label", say(L, "open"));
    q("#chat-title").textContent = say(L, "title"); q("#chat-sub").textContent = say(L, aiOn() ? "sub_ai" : "sub"); q("#chat-note").textContent = say(L, aiOn() ? "note" : "note_rules"); q("#chat-new").textContent = say(L, "restart");
    q("#chat-x").setAttribute("aria-label", say(L, "close")); q("#chat-form label").textContent = say(L, "input"); input.placeholder = say(L, "ph"); q("#chat-form button").textContent = say(L, "send");
    log.setAttribute("aria-label", say(L, "title"));
  }
  function bubble(m, last) {
    if (m.who === "you") return `<div class="msg you"><span class="visually-hidden">${esc(say(lang(), "you"))}: </span>${esc(m.text)}</div>`;
    const items = Core.byId(Store.menuSync()), L = m.L || lang();
    const cards = (m.cards || []).map(id => items[id]).filter(Boolean).map(i => `<div class="chat-card">${UI.photo(i, 56)}<div><a href="drink.html?id=${encodeURIComponent(i.id)}">${esc(nameOf(i, L))}</a><span>${Core.vnd(i.price)}</span></div>
      <button type="button" class="btn small" data-say="${esc((L === "vi" ? "Thêm " : "Add ") + nameOf(i, L))}" aria-label="${esc((L === "vi" ? "Thêm " : "Add ") + nameOf(i, L))}">${esc(say(L, "c_add"))}</button></div>`).join("");
    const chips = last ? (m.chips || []).map(c => c.href ? `<a class="cchip" href="${esc(c.href)}">${esc(c.t)} →</a>` : `<button type="button" class="cchip" data-say="${esc(c.say)}">${esc(c.t)}</button>`).join("") : "";
    return `<div class="msg bot" lang="${L}"><div>${esc(m.text).replace(/\n/g, "<br>")}</div>${cards}</div>${chips ? `<div class="cchips">${chips}</div>` : ""}`;
  }
  function draw() {
    log.innerHTML = chat.msgs.map((m, i) => bubble(m, i === chat.msgs.length - 1)).join("");
    const all = log.querySelectorAll(".msg"), lastYou = [...log.querySelectorAll(".msg.you")].pop();
    if (all.length) log.scrollTop = lastYou ? lastYou.offsetTop - 8 : log.scrollHeight; // show the newest answer from its start
  }
  const keep = () => { chat.msgs = chat.msgs.slice(-30); Store.setChat(chat); };
  function hello() { const L = lang(); chat = { open: true, msgs: [{ who: "bot", L, text: say(L, aiOn() ? "hi_ai" : "hi"), chips: starters(L) }], st: newState() }; }
  function open(on, focus) {
    if (on && !chat.msgs.length) hello();
    chat.open = on; panel.hidden = !on; fab.setAttribute("aria-expanded", String(on)); root.classList.toggle("open", on);
    if (on) draw();
    keep();
    if (focus) (on ? input : fab).focus();
  }
  async function send(text, button) {
    text = text.trim();
    if (!text || busy) return;
    busy = true;
    const mine = chat, history = chat.msgs.map(m => ({ who: m.who, text: m.text }));
    chat.msgs.push({ who: "you", text });
    draw();
    log.insertAdjacentHTML("beforeend", `<div class="typing"><span class="visually-hidden">${esc(say(lang(), "typing"))}</span><i></i><i></i><i></i></div>`);
    let r;
    try { r = await reply(text, chat.st, history, button); } catch (e) { console.error(e); r = { text: say(lang(), "unknown"), chips: starters(lang()) }; }
    busy = false;
    if (mine !== chat) return; // "Start over" was pressed while the answer was on its way
    chat.msgs.push({ who: "bot", L: langOf(text, words(text)), text: r.text, cards: r.cards, chips: r.chips });
    labels(); draw(); keep();
  }
  fab.onclick = () => open(true, true);
  q("#chat-x").onclick = () => open(false, true);
  q("#chat-new").onclick = () => { hello(); draw(); keep(); input.focus(); };
  q("#chat-form").addEventListener("submit", e => { e.preventDefault(); if (busy) return; const v = input.value; input.value = ""; send(v); }); // while an answer is on its way, typed text stays in the box
  log.addEventListener("click", e => {
    const b = e.target.closest("[data-say]");
    if (b) { send(b.dataset.say, true).then(() => { if (!window.matchMedia("(pointer: coarse)").matches) input.focus(); }); return; }
    if (e.target.closest("a") && window.innerWidth < 700) { chat.open = false; keep(); } // on a phone the chat would cover the page it leads to
  });
  panel.addEventListener("keydown", e => { if (e.key === "Escape") open(false, true); });
  UI.onRender(() => { labels(); if (chat.msgs.length === 1) { const was = chat.open; hello(); chat.open = was; } if (!panel.hidden) draw(); });
  labels();
  if (chat.open && window.innerWidth >= 700) open(true, false);
})();
