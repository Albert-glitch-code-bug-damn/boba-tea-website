"""Pearlie boba tea shop: entry point and router (run with `streamlit run app.py`)."""
import streamlit as st

from core.db import ensure_seeded, get_repo
from core.i18n import t
from core.ui import header, init_session

st.set_page_config(page_title="Pearlie · Boba Tea", page_icon="🧋", layout="wide", initial_sidebar_state="collapsed")


@st.cache_resource
def _seed_once() -> bool:
    ensure_seeded(get_repo())
    return True


_seed_once()
init_session()
nav = st.navigation([
    st.Page("pages/home.py", title="Home", default=True),
    st.Page("pages/menu.py", title="Menu"),
    st.Page("pages/cart.py", title="Cart"),
    st.Page("pages/checkout.py", title="Checkout"),
    st.Page("pages/track.py", title="Track order"),
    st.Page("pages/staff.py", title="Staff"),
], position="hidden")
header()
nav.run()
st.markdown(f'<p class="muted" style="text-align:center;margin-top:3rem;font-size:.85rem">{t("footer")}</p>',
            unsafe_allow_html=True)
