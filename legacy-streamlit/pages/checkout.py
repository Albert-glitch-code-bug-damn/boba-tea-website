"""Checkout: contact details, pickup or delivery, payment (with QR), validation, place order."""
from datetime import timedelta

import streamlit as st

from core.cart import totals
from core.db import estimate_ready, get_repo, now_vn, pickup_slots
from core.i18n import lang, t
from core.menu import load_menu, vnd
from core.ui import cart, empty_state, esc, money_rows, qr_panel
from core.validation import normalize_phone, validate_checkout

L = lang()
st.markdown(f"# {t('checkout')}")
lines = cart()
if not lines:
    empty_state("🛒", t("nothing_t"), t("nothing"))
    if st.button(t("browse"), type="primary"):
        st.switch_page("pages/menu.py")
    st.stop()

left, right = st.columns([1.5, 1], gap="large")
errors: dict = st.session_state.get("checkout_errors", {})
with left:
    name = st.text_input(t("your_name"), max_chars=50)
    if "name" in errors: st.error(errors["name"])
    phone = st.text_input(t("phone"), max_chars=16, placeholder="0912 345 678")
    if "phone" in errors: st.error(errors["phone"])
    mode = st.segmented_control(t("how"), ["pickup", "delivery"], default="pickup",
                                format_func=lambda m: t("pickup") if m == "pickup" else t("deliver")) or "pickup"
    slots = pickup_slots()
    today = now_vn().date()
    slot, address = None, ""
    if slots and slots[0].date() != today:
        st.info(t("closed", when=f"{slots[0]:%d/%m %H:%M}"))
    if mode == "pickup":
        slot = st.selectbox(t("pickup_time"), slots, format_func=lambda s: s.strftime("%H:%M") +
                            ("" if s.date() == today else f" ({t('tomorrow')})"))
        if "slot" in errors: st.error(errors["slot"])
    else:
        address = st.text_area(t("address"), placeholder=t("address_ph"), max_chars=200)
        if "address" in errors: st.error(errors["address"])
        d = load_menu()["delivery"]
        st.caption(t("fee_note", fee=vnd(d["fee"]), free=vnd(d["free_over"])))
    payment = st.radio(t("payment"), ["Cash", "Bank transfer"], horizontal=True,
                       format_func=lambda p: t("cash") if p == "Cash" else t("bank"), captions=[t("cash_cap"), t("bank_cap")])
    note = st.text_input(t("order_note"), max_chars=120)

with right:
    tot = totals(lines, st.session_state["promo"], delivery=mode == "delivery", lang=L)
    items = "".join(f'<div class="row"><span>{l.qty} × {esc(l.display_name(L))} ({l.size})</span><span>{vnd(l.total)}</span></div>'
                    for l in lines)
    promo = f'<p class="muted">{t("promo_code")}: {st.session_state["promo"]}</p>' if tot["discount"] else ""
    st.markdown(f'<div class="panel"><h3 style="margin-top:0">{t("summary")}</h3>{items}<hr style="margin:.5rem 0">'
                f'{money_rows(tot, delivery=mode == "delivery")}{promo}</div>', unsafe_allow_html=True)
    st.write("")
    if payment == "Bank transfer":
        st.markdown(qr_panel(tot["total"], t("qr_msg", no=t("order_no"))), unsafe_allow_html=True)
        st.write("")
    if st.button(t("place", amount=vnd(tot["total"])), type="primary", width="stretch"):
        errs = validate_checkout(name, phone, mode, address, slot, L)
        st.session_state["checkout_errors"] = errs
        if errs:
            st.rerun()
        repo = get_repo()
        active = sum(1 for o in repo.list_orders() if o["status"] in ("Received", "Making"))
        start = max(now_vn(), slots[0] - timedelta(minutes=15)) if slots else now_vn()
        ready = estimate_ready(sum(l.qty for l in lines), active, slot, start)
        order_no = repo.create_order({
            "created_at": now_vn().isoformat(sep=" "), "ready_at": ready.isoformat(sep=" "), "name": name.strip(),
            "phone": normalize_phone(phone), "mode": mode, "slot": slot.isoformat(sep=" ") if slot else "",
            "address": address.strip(), "payment": payment, "note": note.strip(), "subtotal": tot["subtotal"],
            "discount": tot["discount"], "delivery_fee": tot["delivery_fee"], "total": tot["total"],
            "promo": st.session_state["promo"] if tot["discount"] else "", "status": "Received"},
            [l.to_dict() | {"name": l.name, "unit_price": l.unit_price, "total": l.total} for l in lines])
        lines.clear()
        st.session_state.update(promo="", checkout_errors={}, lookup_q=(order_no, normalize_phone(phone)), just_placed=True,
                                lk_no=order_no, lk_ph=normalize_phone(phone))
        st.switch_page("pages/track.py")
    if errors:
        st.warning(t("fix_fields"))
