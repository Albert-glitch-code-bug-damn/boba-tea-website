"""Landing page."""
import streamlit as st

from core.art import image_src
from core.i18n import field, lang, t
from core.menu import drinks, vnd
from core.ui import esc

L = lang()
cups = "".join(f'<img src="{image_src(i)}" alt="">' for i in
               ["mango-sunrise-smoothie", "thai-milk-tea", "uji-matcha-latte"])
st.markdown(f"""
<div class="hero"><div>
  <div class="eyebrow">{t("eyebrow")}</div>
  <h1>{t("hero_title")}</h1>
  <p>{t("hero_text")}</p>
</div><div class="cups">{cups}</div></div>""", unsafe_allow_html=True)

st.write("")
c1, c2, _ = st.columns([1, 1, 2])
if c1.button(t("order_now"), type="primary", width="stretch"):
    st.switch_page("pages/menu.py")
if c2.button(t("track_my"), width="stretch"):
    st.switch_page("pages/track.py")

st.write("")
for col, (icon, k) in zip(st.columns(3), [("🍃", "f1"), ("🎚️", "f2"), ("⏱️", "f3")]):
    col.markdown(f'<div class="panel feature"><div style="font-size:1.8rem">{icon}</div><b>{t(k + "_t")}</b>'
                 f'<span class="muted">{t(k)}</span></div>', unsafe_allow_html=True)

st.write("")
st.markdown(f"## {t('favourites')}")
fav = [d for d in drinks() if d.get("badge") == "Best seller"]
for col, d in zip(st.columns(len(fav)), fav):
    with col.container(key=f"card-fav-{d['id']}"):
        st.markdown(f'<img class="card-img" src="{image_src(d["id"])}" alt="{esc(field(d, "name", L))}">'
                    f'<div class="card-title">{esc(field(d, "name", L))}</div><div class="price">{vnd(d["price"])}</div>',
                    unsafe_allow_html=True)
