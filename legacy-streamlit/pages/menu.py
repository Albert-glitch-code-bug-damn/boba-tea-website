"""Menu with category filter, search and a customise dialog."""
import streamlit as st

from core.art import image_src
from core.cart import CartLine, add_line
from core.i18n import field, lang, t
from core.menu import ICE_LEVELS, SUGAR_LEVELS, drinks, items_by_id, load_menu, toppings, unit_price, vnd
from core.ui import cart, empty_state, esc

L = lang()


@st.dialog(t("customise_title"), width="large")
def customise(item: dict) -> None:
    left, right = st.columns([1, 1.5])
    left.markdown(f'<img class="card-img" src="{image_src(item["id"])}" alt="">', unsafe_allow_html=True)
    names = items_by_id()
    with right:
        st.markdown(f'### {esc(field(item, "name", L))}\n<span class="muted">{esc(field(item, "description", L))}</span>',
                    unsafe_allow_html=True)
        extra = load_menu()["size_l_extra"]
        size = st.segmented_control(t("size"), ["M", "L"], default="M", key="c_size",
                                    format_func=lambda s: "M" if s == "M" else f"L (+{extra:,} ₫)") or "M"
        sugar = st.segmented_control(t("sugar"), SUGAR_LEVELS, default=100, key="c_sugar", format_func=lambda s: f"{s}%")
        ice_opts = ICE_LEVELS if item.get("hot_ok", True) else ICE_LEVELS[:-1]
        ice = st.segmented_control(t("ice"), ice_opts, default="100%", key="c_ice",
                                   format_func=lambda i: t("hot") if i == "Hot" else i)
        tops = st.pills(t("toppings"), [x["id"] for x in toppings()], selection_mode="multi", key="c_tops",
                        format_func=lambda x: f'{field(names[x], "name", L)} +{names[x]["price"] // 1000}k')
        qty = st.number_input(t("quantity"), 1, 20, 1, key="c_qty")
        note = st.text_input(t("barista_note"), max_chars=80, placeholder=t("barista_ph"), key="c_note")
        sugar = 100 if sugar is None else sugar
        ice = ice or "100%"
        total = unit_price(item["id"], size, tops) * qty
        if st.button(t("add_to_cart", amount=vnd(total)), type="primary", width="stretch"):
            add_line(cart(), CartLine(item["id"], size, sugar, ice, list(tops), int(qty), note.strip()))
            for k in ["c_size", "c_sugar", "c_ice", "c_tops", "c_qty", "c_note"]:
                st.session_state.pop(k, None)
            st.session_state["toast"] = t("added", qty=qty, name=field(item, "name", L))
            st.rerun()


if msg := st.session_state.pop("toast", None):
    st.toast(msg, icon="🧋")

st.markdown(f"# {t('our_menu')}")
cats = load_menu()["categories"]
top = st.columns([2, 1])
with top[0]:
    cat = st.pills("Category", ["all"] + [c["id"] for c in cats], default="all", label_visibility="collapsed",
                   format_func=lambda c: t("all") if c == "all" else field(next(x for x in cats if x["id"] == c), "name", L))
query = top[1].text_input("Search", placeholder=t("search"), label_visibility="collapsed")

shown_any = False
for c in cats:
    if cat not in (None, "all") and c["id"] != cat:
        continue
    items = drinks(c["id"], query)
    if not items:
        continue
    shown_any = True
    st.markdown(f'## {field(c, "name", L)}\n<p class="muted">{field(c, "blurb", L)}</p>', unsafe_allow_html=True)
    cols = st.columns(4 if c["id"] == "topping" else 3)
    for i, item in enumerate(items):
        with cols[i % len(cols)].container(key=f"card-{item['id']}"):
            badge = f'<span class="badge">{field(item, "badge", L)}</span>' if item.get("badge") else ""
            prefix = "+" if c["id"] == "topping" else ""
            st.markdown(f'<img class="card-img" src="{image_src(item["id"])}" alt="{esc(field(item, "name", L))}" loading="lazy">'
                        f'<div class="card-title">{esc(field(item, "name", L))}{badge}</div>'
                        f'<div class="card-desc">{esc(field(item, "description", L))}</div>'
                        f'<div class="price">{prefix}{vnd(item["price"])}</div>', unsafe_allow_html=True)
            if c["id"] != "topping":
                if st.button(t("customise_add"), key=f"add-{item['id']}", width="stretch"):
                    customise(item)

if not shown_any:
    empty_state("🔍", t("no_match_t"), t("no_match"))
