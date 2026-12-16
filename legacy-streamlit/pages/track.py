"""Order confirmation and order lookup (order number + phone)."""
from datetime import datetime, timedelta

import streamlit as st

from core.cart import options_text
from core.db import get_repo
from core.i18n import field, lang, t
from core.menu import items_by_id, vnd
from core.ui import esc, money_rows, qr_panel, tracker
from core.validation import normalize_phone

L = lang()


def show_order(o: dict) -> None:
    ready = datetime.fromisoformat(o["ready_at"])
    pickup = o["mode"] == "pickup"
    eta = ready if pickup else ready + timedelta(minutes=20)
    where = t("shop_address") if pickup else esc(o["address"])
    st.markdown(f'<div class="panel"><div class="eyebrow">{t("order")} <span id="order-no">{esc(o["order_no"])}</span></div>'
                f'<h2 style="margin:.2rem 0">{t(o["status"])}</h2>'
                f'<span class="muted">{t("eta_pickup") if pickup else t("eta_delivery")}: <b>{eta:%H:%M, %d/%m}</b> · {where}</span>'
                f'{tracker(o["status"])}</div>', unsafe_allow_html=True)
    st.write("")
    left, right = st.columns([1.4, 1], gap="large")
    names = items_by_id()
    rows = ""
    for l in o["lines"]:
        title = field(names[l["item_id"]], "name", L) if l["item_id"] in names else l["name"]
        rows += (f'<div class="row"><span><b>{l["qty"]} × {esc(title)}</b><br><span class="muted" style="font-size:.85rem">'
                 f'{esc(options_text(l["size"], l["sugar"], l["ice"], l["toppings"], L))}</span></span>'
                 f'<span>{vnd(l["total"])}</span></div>')
    pay = t("cash") if o["payment"] == "Cash" else t("bank")
    left.markdown(f'<div class="panel"><h3 style="margin-top:0">{t("summary")}</h3>{rows}<hr style="margin:.5rem 0">'
                  f'{money_rows(o, delivery=not pickup)}<p class="muted">{t("payment")}: {pay} · '
                  f'{t("name")}: {esc(o["name"])}</p></div>', unsafe_allow_html=True)
    if o["payment"] == "Bank transfer" and o["status"] != "Completed":
        right.markdown(qr_panel(o["total"], t("qr_msg", no=o["order_no"])), unsafe_allow_html=True)
        right.write("")
    if right.button(t("refresh"), width="stretch"):
        st.rerun()


st.markdown(f"# {t('track_title')}")
if st.session_state.pop("just_placed", False):
    st.balloons()
    st.success(t("thanks"))

with st.form("lookup"):
    c1, c2, c3 = st.columns([1, 1, 0.6], vertical_alignment="bottom")
    no = c1.text_input(t("order_no"), key="lk_no", placeholder="PL1234")
    ph = c2.text_input(t("phone"), key="lk_ph", placeholder="0912 345 678")
    if c3.form_submit_button(t("find"), type="primary", width="stretch"):
        st.session_state["lookup_q"] = (no.strip().upper(), normalize_phone(ph))

if st.session_state.get("lookup_q"):
    no, ph = st.session_state["lookup_q"]
    order = get_repo().find_order(no, ph) if no and ph else None
    if order:
        show_order(order)
    elif not no or not ph:
        st.warning(t("need_both"))
    else:
        st.error(t("not_found"))
