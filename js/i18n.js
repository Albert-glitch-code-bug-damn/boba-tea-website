/* English / Vietnamese text. t(key, {vars}) returns the text in the current language.
   Every key must have both languages: tests/check.cjs fails the build if one is missing. */
(function () {
  const S = {
    // nav + footer
    nav_home: ["Home", "Trang chủ"], nav_menu: ["Menu", "Thực đơn"], nav_cart: ["Cart", "Giỏ hàng"],
    nav_track: ["Track order", "Tra đơn"], nav_admin: ["Admin", "Quản trị"], skip: ["Skip to content", "Bỏ qua đến nội dung"],
    lang_switch: ["Tiếng Việt", "English"], lang_label: ["Language", "Ngôn ngữ"],
    footer: ["Pearlie is a fictional shop made for a university project. Open daily 08:00–22:00.",
             "Pearlie là quán giả lập cho đồ án đại học. Mở cửa 08:00–22:00 hằng ngày."],
    credits: ["Photo credits", "Nguồn ảnh"],
    // home
    eyebrow: ["Fresh tea · real fruit · made to order", "Trà tươi · trái cây thật · pha theo yêu cầu"],
    hero_title: ["Hand-shaken boba, made your way.", "Trà sữa lắc tay, chuẩn vị của bạn."],
    hero_text: ["Pick your drink, set the sugar and ice just right, add your favourite toppings, and we will have it ready in minutes.",
                "Chọn món, chỉnh đường đá theo ý, thêm topping yêu thích, vài phút là có ngay."],
    order_now: ["Order now", "Đặt ngay"], track_my: ["Track my order", "Tra cứu đơn"],
    f1_t: ["Brewed every 2 hours", "Ủ trà mới mỗi 2 giờ"], f1: ["Tea leaves steeped in small batches, never powder.", "Trà lá ủ từng mẻ nhỏ, không dùng bột."],
    f2_t: ["Your sugar, your ice", "Đường đá tùy bạn"], f2: ["Five sugar levels, five ice levels, or hot.", "5 mức đường, 5 mức đá, hoặc uống nóng."],
    f3_t: ["Ready in about 10 minutes", "Xong trong khoảng 10 phút"], f3: ["Pick up in store or get it delivered.", "Nhận tại quán hoặc giao tận nơi."],
    favourites: ["Customer favourites", "Được yêu thích nhất"], see_menu: ["See the full menu", "Xem toàn bộ thực đơn"],
    promo_strip: ["New here? Use WELCOME20 for 20,000 ₫ off orders from 100,000 ₫.", "Lần đầu ghé? Nhập WELCOME20 để giảm 20,000 ₫ cho đơn từ 100,000 ₫."],
    // menu
    our_menu: ["Our menu", "Thực đơn"], menu_lead: ["Tap a drink to choose its size, sugar, ice and toppings.", "Chạm vào món để chọn cỡ, đường, đá và topping."],
    all: ["All", "Tất cả"], search: ["Search drinks", "Tìm món"], search_ph: ["e.g. mango", "vd: xoài"],
    customise: ["Customise", "Tùy chỉnh"], addon: ["Add-on", "Thêm vào món"],
    no_match_t: ["No drinks match your search", "Không tìm thấy món phù hợp"],
    no_match: ["Try another word, or pick “All”.", "Thử từ khóa khác hoặc chọn “Tất cả”."],
    results: ["{n} items", "{n} món"],
    filters: ["Filters", "Bộ lọc"], f_nocaf: ["Caffeine-free", "Không caffeine"], f_hot: ["Can be hot", "Uống nóng được"], f_nomilk: ["No milk", "Không sữa"], f_under50: ["Under 50,000 ₫", "Dưới 50,000 ₫"],
    sort: ["Sort", "Sắp xếp"], sort_menu: ["Menu order", "Theo thực đơn"], sort_low: ["Price: low to high", "Giá thấp đến cao"], sort_high: ["Price: high to low", "Giá cao đến thấp"],
    show_all: ["Clear search and filters", "Xóa tìm kiếm và bộ lọc"], quick_add: ["Add {name} to cart", "Thêm {name} vào giỏ"], by_cat: ["Browse by category", "Chọn theo nhóm"],
    photo_soon: ["Photo coming soon", "Sắp có ảnh"],
    // drink
    back_menu: ["Back to menu", "Về thực đơn"], size: ["Size", "Kích cỡ"], sugar: ["Sugar", "Đường"], ice: ["Ice", "Đá"],
    hot: ["Hot", "Nóng"], hot_no: ["This drink is only served cold.", "Món này chỉ phục vụ lạnh."],
    toppings: ["Toppings", "Topping"], toppings_hint: ["Pick any number.", "Chọn bao nhiêu tùy thích."],
    quantity: ["Quantity", "Số lượng"], less: ["Fewer", "Bớt"], more: ["More", "Thêm"],
    barista_note: ["Note for the barista (optional)", "Ghi chú cho quầy pha (không bắt buộc)"],
    barista_ph: ["e.g. less sweet pearls", "vd: trân châu ít ngọt"],
    add_to_cart: ["Add to cart · {amount}", "Thêm vào giỏ · {amount}"],
    added: ["Added {qty} × {name} to your cart.", "Đã thêm {qty} × {name} vào giỏ."], view_cart: ["View cart", "Xem giỏ"],
    caf0: ["No caffeine", "Không caffeine"], caf1: ["Low caffeine", "Ít caffeine"], caf2: ["Medium caffeine", "Caffeine vừa"], caf3: ["High caffeine", "Nhiều caffeine"],
    has_milk: ["Contains milk", "Có sữa"], cold_only: ["Cold only", "Chỉ uống lạnh"], also: ["You may also like", "Có thể bạn cũng thích"], photo_by: ["Photo", "Ảnh"],
    not_found_drink: ["This drink is not on the menu right now.", "Món này hiện không có trong thực đơn."],
    size_m: ["Medium", "Vừa"], size_l: ["Large", "Lớn"],
    // cart
    your_cart: ["Your cart", "Giỏ hàng của bạn"], empty_cart_t: ["Your cart is empty", "Giỏ hàng đang trống"],
    empty_cart: ["Pick a drink from the menu and make it the way you like.", "Chọn một món trong thực đơn và tùy chỉnh theo ý bạn."],
    gone: ["{names}: no longer available as ordered, so it was taken out of your cart.", "{names}: hiện không còn phục vụ như đã chọn nên đã được bỏ khỏi giỏ."],
    browse: ["Browse the menu", "Xem thực đơn"], remove: ["Remove", "Xóa"], clear_cart: ["Clear cart", "Xóa giỏ hàng"],
    clear_confirm: ["Tap again to clear", "Chạm lần nữa để xóa"],
    promo_code: ["Promo code", "Mã giảm giá"], promo_ph: ["Try BOBA10", "Thử BOBA10"], apply: ["Apply", "Áp dụng"], remove_promo: ["Remove code", "Bỏ mã"],
    promo_applied: ["{label} applied.", "Đã áp dụng: {label}."],
    promo_invalid: ["“{code}” is not a valid promo code.", "“{code}” không phải mã giảm giá hợp lệ."],
    promo_min: ["{code} needs a subtotal of at least {min}.", "Mã {code} cần đơn tối thiểu {min}."],
    fee_later: ["Delivery fee (if any) is added at checkout.", "Phí giao hàng (nếu có) được tính khi thanh toán."],
    to_checkout: ["Go to checkout", "Thanh toán"], add_more: ["Add more drinks", "Thêm món khác"],
    subtotal: ["Subtotal", "Tạm tính"], discount: ["Promo discount", "Giảm giá"], delivery: ["Delivery", "Phí giao hàng"],
    free: ["Free", "Miễn phí"], total: ["Total", "Tổng cộng"], note: ["Note", "Ghi chú"], each: ["{amount} each", "{amount} / ly"],
    no_toppings: ["no toppings", "không topping"], sugar_pct: ["{n}% sugar", "{n}% đường"], ice_pct: ["{n} ice", "{n} đá"],
    cart_count: ["{n} in cart", "{n} món trong giỏ"],
    pct_off: ["{n}% off your drinks", "Giảm {n}% tiền nước"], fixed_off: ["{amount} off", "Giảm {amount}"],
    min_order: ["orders from {amount}", "đơn từ {amount}"],
    // checkout
    checkout: ["Checkout", "Thanh toán"], nothing_t: ["Nothing to check out yet", "Chưa có gì để thanh toán"],
    nothing: ["Your cart is empty. Add a drink first.", "Giỏ hàng trống. Hãy thêm món trước nhé."],
    your_details: ["Your details", "Thông tin của bạn"],
    your_name: ["Your name", "Họ tên"], phone: ["Phone number", "Số điện thoại"], phone_hint: ["10-digit mobile, e.g. 0912 345 678", "Số di động 10 số, vd: 0912 345 678"],
    how: ["How do you want it?", "Bạn muốn nhận thế nào?"], pickup: ["Pick up in store", "Nhận tại quán"], deliver: ["Delivery", "Giao tận nơi"],
    closed: ["We are closed right now. Your order will be made when we open: earliest {when}.",
             "Quán đang đóng cửa. Đơn sẽ được pha khi quán mở: sớm nhất {when}."],
    pickup_time: ["Pickup time", "Giờ nhận"], tomorrow: ["tomorrow", "ngày mai"], choose: ["Choose a time", "Chọn giờ"],
    address: ["Delivery address", "Địa chỉ giao hàng"], address_ph: ["House number, street, ward, district", "Số nhà, đường, phường, quận"],
    fee_note: ["Delivery fee {fee}, free for orders from {free}.", "Phí giao {fee}, miễn phí cho đơn từ {free}."],
    payment: ["Payment", "Thanh toán"], cash: ["Cash", "Tiền mặt"], bank: ["Bank transfer", "Chuyển khoản"],
    cash_cap: ["Pay when you receive it", "Trả khi nhận hàng"], bank_cap: ["Scan the QR code to pay", "Quét mã QR để thanh toán"],
    order_note: ["Order note (optional)", "Ghi chú đơn hàng (không bắt buộc)"],
    summary: ["Order summary", "Tóm tắt đơn"], place: ["Place order · {amount}", "Đặt hàng · {amount}"],
    fix_fields: ["Please fix the highlighted fields.", "Vui lòng sửa các ô được đánh dấu."],
    qr_title: ["Scan to pay", "Quét mã để thanh toán"],
    qr_note: ["Demo placeholder, not a real bank account. Transfer message: your order code.",
              "Mã minh họa, không phải tài khoản thật. Nội dung chuyển khoản: mã đơn của bạn."],
    err_name: ["Please enter your name (at least 2 characters).", "Vui lòng nhập họ tên (ít nhất 2 ký tự)."],
    err_phone_empty: ["Please enter your phone number.", "Vui lòng nhập số điện thoại."],
    err_phone: ["Enter a 10-digit Vietnamese mobile number, e.g. 0912 345 678.", "Nhập số di động Việt Nam 10 số, vd: 0912 345 678."],
    err_address: ["Please enter a full delivery address (street, ward, district).", "Vui lòng nhập địa chỉ đầy đủ (đường, phường, quận)."],
    err_slot: ["Please choose a pickup time.", "Vui lòng chọn giờ nhận."],
    err_save: ["Your order could not be saved. Please try again.", "Không lưu được đơn. Vui lòng thử lại."],
    // track
    track_title: ["Track your order", "Tra cứu đơn hàng"], track_lead: ["Enter the order code from your confirmation, e.g. PL1688.", "Nhập mã đơn trong xác nhận, vd: PL1688."],
    thanks_t: ["Thank you! Your order is in.", "Cảm ơn bạn! Đơn đã được đặt."],
    thanks: ["Keep your order code to check its status. This page updates by itself.", "Hãy giữ mã đơn để tra cứu. Trang này tự cập nhật."],
    order_code: ["Order code", "Mã đơn"], find: ["Find order", "Tìm đơn"],
    need_code: ["Please enter your order code.", "Vui lòng nhập mã đơn."],
    not_found: ["We couldn't find order “{code}”. Check the code and try again.", "Không tìm thấy đơn “{code}”. Vui lòng kiểm tra lại mã."],
    order: ["Order", "Đơn"], placed: ["Placed", "Đặt lúc"], eta_pickup: ["Estimated ready", "Dự kiến xong"], eta_delivery: ["Estimated delivery", "Dự kiến giao"],
    shop_address: ["Pickup at Pearlie, 12 Ly Tu Trong, District 1", "Nhận tại Pearlie, 12 Lý Tự Trọng, Quận 1"],
    deliver_to: ["Deliver to {address}", "Giao đến {address}"], name: ["Name", "Tên"],
    cancelled_msg: ["This order was cancelled. Please contact the shop if this is a mistake.", "Đơn này đã bị hủy. Vui lòng liên hệ quán nếu có nhầm lẫn."],
    copy: ["Copy code", "Chép mã"], copied: ["Copied", "Đã chép"], order_more: ["Order something else", "Đặt thêm món"],
    // statuses
    st_new: ["Received", "Đã nhận"], st_preparing: ["Preparing", "Đang pha"], st_ready: ["Ready", "Sẵn sàng"],
    st_done: ["Completed", "Hoàn tất"], st_cancelled: ["Cancelled", "Đã hủy"],
    // admin
    admin_title: ["Pearlie admin", "Quản trị Pearlie"], login_t: ["Staff sign in", "Đăng nhập nhân viên"],
    username: ["Username", "Tên đăng nhập"], password: ["Password", "Mật khẩu"], sign_in: ["Sign in", "Đăng nhập"],
    sign_out: ["Sign out", "Đăng xuất"], login_bad: ["Wrong username or password.", "Sai tên đăng nhập hoặc mật khẩu."],
    honest: ["Demo login only. Everything runs in your browser, so this sign-in hides the page but is not real security. For a real shop, move orders and sign-in to a server such as Supabase.",
             "Đăng nhập chỉ để minh họa. Mọi thứ chạy trong trình duyệt nên đăng nhập này chỉ ẩn trang, không phải bảo mật thật. Với quán thật, hãy chuyển đơn hàng và đăng nhập lên máy chủ như Supabase."],
    tab_orders: ["Orders", "Đơn hàng"], tab_dash: ["Sales", "Doanh số"], tab_menu: ["Menu", "Thực đơn"],
    tab_promos: ["Promo codes", "Mã giảm giá"], tab_data: ["Data", "Dữ liệu"],
    search_orders: ["Search code, name or phone", "Tìm mã, tên hoặc SĐT"], status: ["Status", "Trạng thái"],
    next_step: ["Mark {status}", "Chuyển {status}"], change_status: ["Change status of {code}", "Đổi trạng thái {code}"],
    status_changed: ["{code} is now {status}.", "{code} chuyển sang {status}."],
    show_more: ["Show more", "Xem thêm"], showing: ["Showing {n} of {total}", "Đang hiện {n} / {total}"],
    no_orders: ["No orders match.", "Không có đơn phù hợp."], items: ["Items", "Món"], time: ["Time", "Giờ"],
    customer: ["Customer", "Khách"], demo_tag: ["demo", "mẫu"],
    range: ["Period", "Khoảng thời gian"], last_n: ["Last {n} days", "{n} ngày qua"],
    k_sales: ["Net sales", "Doanh thu thuần"], k_orders: ["Orders", "Số đơn"], k_aov: ["Average order value", "Giá trị đơn trung bình"],
    k_cups: ["Cups sold", "Số ly bán"],
    k_note: ["Net sales = drinks minus promo discounts; delivery fees and cancelled orders are left out.",
             "Doanh thu thuần = tiền nước trừ giảm giá; không tính phí giao và đơn đã hủy."],
    ch_day: ["Net sales per day", "Doanh thu thuần theo ngày"], ch_best: ["Best sellers (cups)", "Bán chạy nhất (ly)"],
    ch_cat: ["Cups by category", "Số ly theo nhóm"],
    ch_hour: ["Orders by hour (average per day)", "Số đơn theo giờ (trung bình mỗi ngày)"],
    as_table: ["Show as table", "Xem dạng bảng"], day: ["Day", "Ngày"], hour: ["Hour", "Giờ"], drink: ["Drink", "Món"],
    cups: ["Cups", "Ly"], avg_orders: ["Avg orders", "Đơn TB"],
    m_price: ["Price (₫)", "Giá (₫)"], m_visible: ["On menu", "Hiển thị"], m_save: ["Save", "Lưu"], m_saved: ["Saved.", "Đã lưu."],
    m_add_t: ["Add a drink", "Thêm món"], m_name_en: ["Name (English)", "Tên (tiếng Anh)"], m_name_vi: ["Name (Vietnamese)", "Tên (tiếng Việt)"],
    m_desc_en: ["Description (English)", "Mô tả (tiếng Anh)"], m_desc_vi: ["Description (Vietnamese)", "Mô tả (tiếng Việt)"],
    m_cat: ["Category", "Danh mục"], m_photo: ["Photo (optional)", "Ảnh (không bắt buộc)"], m_photo_note: ["Cropped to a square and kept in this browser only. For everyone to see it, put the file in assets/photos.", "Ảnh được cắt vuông và chỉ lưu trong trình duyệt này. Muốn mọi người cùng thấy, hãy đặt tệp vào assets/photos."],
    m_change_photo: ["Change photo", "Đổi ảnh"], m_photo_bad: ["This file could not be read as a picture.", "Không đọc được tệp ảnh này."], m_full: ["This browser's storage is full. Try a smaller photo or reset the demo data.", "Bộ nhớ trình duyệt đã đầy. Hãy thử ảnh nhỏ hơn hoặc đặt lại dữ liệu mẫu."], m_find: ["Find an item", "Tìm món"],
    m_add: ["Add drink", "Thêm món"],
    m_added: ["{name} added to the menu.", "Đã thêm {name} vào thực đơn."], m_bad: ["Enter a name and a price from 1,000 ₫.", "Nhập tên và giá từ 1,000 ₫."],
    m_caf0: ["Caffeine-free", "Không caffeine"], m_milk: ["Contains milk", "Có sữa"], m_cold: ["Cold only", "Chỉ uống lạnh"],
    m_hidden: ["hidden", "đang ẩn"], m_price_bad: ["Price must be a whole number from 1,000 ₫.", "Giá phải là số nguyên từ 1,000 ₫."],
    p_code: ["Code", "Mã"], p_kind: ["Type", "Loại"], p_percent: ["% off", "Giảm %"], p_fixed: ["₫ off", "Giảm ₫"],
    p_value: ["Value", "Giá trị"], p_min: ["Min. subtotal (₫)", "Đơn tối thiểu (₫)"], p_active: ["Active", "Đang bật"],
    p_add_t: ["Add a promo code", "Thêm mã giảm giá"], p_add: ["Add code", "Thêm mã"],
    p_bad: ["Use 3–15 letters or digits, a percent from 1 to 90, or an amount from 1,000 ₫.", "Mã 3–15 chữ hoặc số, phần trăm từ 1 đến 90, hoặc số tiền từ 1,000 ₫."],
    p_dup: ["That code already exists.", "Mã này đã tồn tại."],
    d_export_t: ["Export orders", "Xuất đơn hàng"], d_export: ["Download CSV", "Tải CSV"],
    d_export_note: ["One row per drink, opens in Excel or Google Sheets.", "Mỗi dòng một món, mở được bằng Excel hoặc Google Sheets."],
    d_reset_t: ["Reset demo data", "Đặt lại dữ liệu mẫu"],
    d_reset_note: ["Removes your own orders and menu and promo changes, and reloads the 687 demo orders.", "Xóa đơn của bạn và các thay đổi thực đơn, mã giảm giá, rồi nạp lại 687 đơn mẫu."],
    d_reset: ["Reset demo data", "Đặt lại dữ liệu mẫu"], d_reset_sure: ["Tap again to confirm", "Chạm lần nữa để xác nhận"],
    d_reset_done: ["Demo data restored.", "Đã khôi phục dữ liệu mẫu."], d_count: ["{n} orders stored ({real} placed on this device).", "Đang lưu {n} đơn ({real} đơn đặt trên máy này)."]
  };

  const KEY = "pearlie.lang";
  let lang = "en";
  try { lang = localStorage.getItem(KEY) === "vi" ? "vi" : "en"; } catch (e) { /* storage blocked: stay English */ }

  function t(key, vars) {
    const pair = S[key];
    if (!pair) { console.error("Missing text key: " + key); return key; }
    let s = pair[lang === "vi" ? 1 : 0];
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }
  /** Localised field of a menu item or category, falling back to English. */
  function field(obj, name) { return (lang === "vi" && obj[name + "_vi"]) || obj[name] || ""; }
  function setLang(l) { lang = l === "vi" ? "vi" : "en"; try { localStorage.setItem(KEY, lang); } catch (e) {} }

  window.I18N = { t, field, setLang, get lang() { return lang; }, STRINGS: S };
})();
