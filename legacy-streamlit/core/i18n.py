"""English / Vietnamese text. `tr(key, lang, **fmt)` is pure; `t(key)` reads the language chosen in the header."""
from __future__ import annotations

LANGS = {"en": "EN", "vi": "VI"}

S: dict[str, tuple[str, str]] = {
    # nav + footer
    "nav_menu": ("Menu", "Thực đơn"), "nav_cart": ("Cart", "Giỏ hàng"), "nav_track": ("Track order", "Tra đơn"),
    "nav_staff": ("Staff", "Nhân viên"),
    "footer": ("Pearlie is a fictional shop made for a university project · Open daily 08:00–22:00",
               "Pearlie là quán giả lập cho đồ án đại học · Mở cửa 08:00–22:00 hằng ngày"),
    # home
    "eyebrow": ("Fresh tea · real fruit · made to order", "Trà tươi · trái cây thật · pha theo yêu cầu"),
    "hero_title": ("Hand-shaken boba,<br>made your way.", "Trà sữa lắc tay,<br>chuẩn vị của bạn."),
    "hero_text": ("Pick your drink, set the sugar and ice just right, add your favourite toppings, and we will have it ready in minutes.",
                  "Chọn món, chỉnh đường đá theo ý, thêm topping yêu thích, vài phút là có ngay."),
    "order_now": ("Order now →", "Đặt ngay →"), "track_my": ("Track my order", "Tra cứu đơn"),
    "f1_t": ("Brewed every 2 hours", "Ủ trà mới mỗi 2 giờ"), "f1": ("Tea leaves steeped in small batches, never powder.", "Trà lá ủ từng mẻ nhỏ, không dùng bột."),
    "f2_t": ("Your sugar, your ice", "Đường đá tùy bạn"), "f2": ("Five sugar levels, five ice levels, or hot.", "5 mức đường, 5 mức đá, hoặc uống nóng."),
    "f3_t": ("Ready in ~10 minutes", "Xong trong ~10 phút"), "f3": ("Pick up in store or get it delivered.", "Nhận tại quán hoặc giao tận nơi."),
    "favourites": ("Customer favourites", "Được yêu thích nhất"),
    # menu
    "our_menu": ("Our menu", "Thực đơn"), "all": ("All", "Tất cả"), "search": ("Search drinks, e.g. mango", "Tìm món, vd: xoài"),
    "customise_add": ("Customise & add", "Chọn & thêm"), "customise_title": ("Customise your drink", "Tùy chỉnh đồ uống"),
    "size": ("Size", "Kích cỡ"), "sugar": ("Sugar", "Đường"), "ice": ("Ice", "Đá"), "hot": ("Hot", "Nóng"),
    "toppings": ("Toppings", "Topping"), "quantity": ("Quantity", "Số lượng"),
    "barista_note": ("Note for the barista (optional)", "Ghi chú cho quầy pha (không bắt buộc)"),
    "barista_ph": ("e.g. less sweet pearls", "vd: trân châu ít ngọt"),
    "add_to_cart": ("Add to cart · {amount}", "Thêm vào giỏ · {amount}"),
    "added": ("Added {qty} × {name} to your cart", "Đã thêm {qty} × {name} vào giỏ"),
    "no_match_t": ("No drinks match your search", "Không tìm thấy món phù hợp"),
    "no_match": ("Try another word, or pick “All” categories.", "Thử từ khóa khác hoặc chọn “Tất cả”."),
    # cart
    "your_cart": ("Your cart", "Giỏ hàng của bạn"), "empty_cart_t": ("Your cart is empty", "Giỏ hàng đang trống"),
    "empty_cart": ("Pick a drink from the menu and customise it the way you like.", "Chọn một món trong thực đơn và tùy chỉnh theo ý bạn."),
    "browse": ("Browse the menu", "Xem thực đơn"), "remove": ("Remove", "Xóa"), "clear_cart": ("Clear cart", "Xóa giỏ hàng"),
    "promo_code": ("Promo code", "Mã giảm giá"), "promo_ph": ("Try BOBA10", "Thử BOBA10"),
    "promo_applied": ("{label} applied.", "Đã áp dụng: {label}."),
    "promo_invalid": ("“{code}” is not a valid promo code.", "“{code}” không phải mã giảm giá hợp lệ."),
    "promo_min": ("{code} needs a subtotal of at least {min} ₫.", "Mã {code} cần đơn tối thiểu {min} ₫."),
    "fee_later": ("Delivery fee (if any) is added at checkout.", "Phí giao hàng (nếu có) được tính khi thanh toán."),
    "to_checkout": ("Go to checkout →", "Thanh toán →"), "add_more": ("Add more drinks", "Thêm món khác"),
    "subtotal": ("Subtotal", "Tạm tính"), "discount": ("Promo discount", "Giảm giá"), "delivery": ("Delivery", "Phí giao hàng"),
    "free": ("Free", "Miễn phí"), "total": ("Total", "Tổng cộng"), "note": ("Note", "Ghi chú"),
    "no_toppings": ("no toppings", "không topping"), "sugar_pct": ("{n}% sugar", "{n}% đường"), "ice_pct": ("{n} ice", "{n} đá"),
    # checkout
    "checkout": ("Checkout", "Thanh toán"), "nothing_t": ("Nothing to check out yet", "Chưa có gì để thanh toán"),
    "nothing": ("Your cart is empty. Add a drink first.", "Giỏ hàng trống. Hãy thêm món trước nhé."),
    "your_name": ("Your name", "Họ tên"), "phone": ("Phone number", "Số điện thoại"),
    "how": ("How do you want it?", "Bạn muốn nhận thế nào?"), "pickup": ("🏪 Pick up in store", "🏪 Nhận tại quán"),
    "deliver": ("🛵 Delivery", "🛵 Giao tận nơi"),
    "closed": ("We are closed right now. Your order will be made when we open: earliest {when}.",
               "Quán đang đóng cửa. Đơn sẽ được pha khi quán mở: sớm nhất {when}."),
    "pickup_time": ("Pickup time", "Giờ nhận"), "tomorrow": ("tomorrow", "ngày mai"),
    "address": ("Delivery address", "Địa chỉ giao hàng"), "address_ph": ("House number, street, ward, district", "Số nhà, đường, phường, quận"),
    "fee_note": ("Delivery fee {fee}, free for orders from {free}. Delivered as soon as it is ready.",
                 "Phí giao {fee}, miễn phí cho đơn từ {free}. Giao ngay khi pha xong."),
    "payment": ("Payment", "Thanh toán"), "cash": ("Cash", "Tiền mặt"), "bank": ("Bank transfer", "Chuyển khoản"),
    "cash_cap": ("Pay when you receive it", "Trả khi nhận hàng"), "bank_cap": ("Scan the QR code to pay", "Quét mã QR để thanh toán"),
    "order_note": ("Order note (optional)", "Ghi chú đơn hàng (không bắt buộc)"),
    "summary": ("Order summary", "Tóm tắt đơn"), "place": ("Place order · {amount}", "Đặt hàng · {amount}"),
    "fix_fields": ("Please fix the highlighted fields.", "Vui lòng sửa các ô được đánh dấu."),
    "qr_title": ("Scan to pay", "Quét mã để thanh toán"),
    "qr_note": ("Demo placeholder, not a real bank account. Transfer message: your order number.",
                "Mã minh họa, không phải tài khoản thật. Nội dung chuyển khoản: mã đơn của bạn."),
    "qr_msg": ("Transfer message: {no}", "Nội dung chuyển khoản: {no}"),
    "err_name": ("Please enter your name (at least 2 characters).", "Vui lòng nhập họ tên (ít nhất 2 ký tự)."),
    "err_phone_empty": ("Please enter your phone number.", "Vui lòng nhập số điện thoại."),
    "err_phone": ("Enter a 10-digit Vietnamese mobile number, e.g. 0912 345 678.", "Nhập số di động Việt Nam 10 số, vd: 0912 345 678."),
    "err_address": ("Please enter a full delivery address (street, ward, district).", "Vui lòng nhập địa chỉ đầy đủ (đường, phường, quận)."),
    "err_slot": ("Please choose a pickup time.", "Vui lòng chọn giờ nhận."),
    # track
    "track_title": ("Track your order", "Tra cứu đơn hàng"),
    "thanks": ("Thank you! Your order has been placed. Keep your order number to check its status.",
               "Cảm ơn bạn! Đơn đã được đặt. Hãy giữ mã đơn để tra cứu trạng thái."),
    "order_no": ("Order number", "Mã đơn"), "find": ("Find order", "Tìm đơn"),
    "need_both": ("Please enter both your order number and phone number.", "Vui lòng nhập cả mã đơn và số điện thoại."),
    "not_found": ("We couldn't find an order with that number and phone. Check both and try again.",
                  "Không tìm thấy đơn với mã và số điện thoại này. Vui lòng kiểm tra lại."),
    "order": ("Order", "Đơn"), "eta_pickup": ("Estimated ready", "Dự kiến xong"), "eta_delivery": ("Estimated delivery", "Dự kiến giao"),
    "shop_address": ("Pickup at Pearlie, 12 Ly Tu Trong, District 1", "Nhận tại Pearlie, 12 Lý Tự Trọng, Quận 1"),
    "refresh": ("↻ Refresh status", "↻ Cập nhật trạng thái"), "name": ("Name", "Tên"),
    "Received": ("Received", "Đã nhận"), "Making": ("Making", "Đang pha"), "Ready": ("Ready", "Sẵn sàng"), "Completed": ("Completed", "Hoàn tất"),
}


def tr(key: str, lang: str = "en", **fmt) -> str:
    """Translate `key` into `lang` ('en' or 'vi') and fill {placeholders}."""
    en, vi = S[key]
    text = vi if lang == "vi" else en
    return text.format(**fmt) if fmt else text


def field(obj: dict, name: str, lang: str = "en") -> str:
    """Localised field of a menu item/category, e.g. name_vi, falling back to English."""
    return obj.get(f"{name}_vi", obj[name]) if lang == "vi" else obj[name]


def lang() -> str:
    import streamlit as st
    return st.session_state.get("lang") or "en"


def t(key: str, **fmt) -> str:
    return tr(key, lang(), **fmt)
