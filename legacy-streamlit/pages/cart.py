"""Cart: edit quantities, remove lines, promo code, live totals."""
import streamlit as st

from core.art import image_src
from core.cart import find_promo, totals
from core.i18n import field, lang, t
from core.menu import vnd
from core.ui import cart, empty_state, esc, money_rows

L = lang()
st.markdown(f"# {t('your_cart')}")
lines = cart()
if not lines:
    empty_state("🧋", t("empty_cart_t"), t("empty_cart"))
    if st.button(t("browse"), type="primary"):
        st.switch_page("pages/menu.py")
    st.stop()

left, right = st.columns([1.7, 1], gap="large")
with left:
    for i, line in enumerate(list(lines)):
        with st.container(key=f"card-line-{i}"):
            img, info, ctrl = st.columns([0.7, 2.2, 1.2], vertical_alignment="center")
            img.markdown(f'<img class="card-img" src="{image_src(line.item_id)}" alt="">', unsafe_allow_html=True)
            note = f'<br><span class="muted">{t("note")}: {esc(line.note)}</span>' if line.note else ""
            info.markdown(f'<div class="card-title">{esc(line.display_name(L))}</div><span class="muted">{esc(line.options_text(L))}</span>'
                          f'{note}<div class="price">{vnd(line.unit_price)} × {line.qty} = {vnd(line.total)}</div>',
                          unsafe_allow_html=True)
            qty = ctrl.number_input(t("quantity"), 1, 50, line.qty, key=f"qty-{i}-{line.qty}", label_visibility="collapsed")
            if qty != line.qty:
                line.qty = int(qty)
                st.rerun()
            if ctrl.button(t("remove"), key=f"rm-{i}", width="stretch"):
                lines.pop(i)
                st.rerun()
    if st.button(t("clear_cart")):
        lines.clear()
        st.session_state["promo"] = ""
        st.rerun()

with right:
    code = st.text_input(t("promo_code"), value=st.session_state["promo"], placeholder=t("promo_ph"))
    st.session_state["promo"] = code.strip().upper()
    tot = totals(lines, st.session_state["promo"], lang=L)
    if tot["promo_error"]:
        st.error(tot["promo_error"])
    elif tot["discount"]:
        st.success(t("promo_applied", label=field(find_promo(code), "label", L)))
    st.markdown(f'<div class="panel">{money_rows(tot)}<p class="muted" style="margin:.5rem 0 0;font-size:.85rem">'
                f'{t("fee_later")}</p></div>', unsafe_allow_html=True)
    st.write("")
    if st.button(t("to_checkout"), type="primary", width="stretch"):
        st.switch_page("pages/checkout.py")
    if st.button(t("add_more"), width="stretch"):
        st.switch_page("pages/menu.py")
