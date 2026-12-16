"""Staff area: password, order board with status buttons, sales dashboard."""
import hmac
import os
from datetime import timedelta

import altair as alt
import streamlit as st

from core import analytics as an
from core.db import STATUSES, get_repo, now_vn, seed_sample_data
from core.menu import vnd
from core.ui import empty_state, esc

DEMO_PASSWORD = "pearlie-staff"


def staff_password() -> str:
    """st.secrets > STAFF_PASSWORD env var > documented demo password."""
    try:
        if "STAFF_PASSWORD" in st.secrets:
            return str(st.secrets["STAFF_PASSWORD"])
    except Exception:  # no secrets.toml at all
        pass
    return os.environ.get("STAFF_PASSWORD", DEMO_PASSWORD)


st.markdown("# Staff area")
if not st.session_state.get("staff_ok"):
    with st.form("login"):
        pw = st.text_input("Staff password", type="password")
        if st.form_submit_button("Sign in", type="primary"):
            if hmac.compare_digest(pw, staff_password()):
                st.session_state["staff_ok"] = True
                st.rerun()
            st.error("Wrong password.")
    st.caption("Demo password (see README): pearlie-staff")
    st.stop()

repo = get_repo()
CHART = {"color": "#C0703A"}
board, dash = st.tabs(["📋 Orders", "📊 Dashboard"])

with board:
    f1, f2, f3 = st.columns([1.4, 1, 1])
    status_f = f1.multiselect("Status", STATUSES, default=["Received", "Making", "Ready"])
    period = f2.selectbox("Placed", ["Today", "Last 7 days", "All time"])
    search = f3.text_input("Search", placeholder="Order no., name or phone")
    today = now_vn().date()
    since = {"Today": today, "Last 7 days": today - timedelta(days=6), "All time": None}[period]
    orders = [o for o in repo.list_orders()
              if (not status_f or o["status"] in status_f)
              and (since is None or o["created_at"][:10] >= since.isoformat())
              and (not search or search.lower() in f'{o["order_no"]} {o["name"]} {o["phone"]}'.lower())]
    st.caption(f"{len(orders)} order(s) · showing the newest 40")
    if not orders:
        empty_state("✨", "No orders here", "Nothing matches these filters right now.")
    for o in orders[:40]:
        with st.container(key=f"card-order-{o['order_no']}"):
            info, btns = st.columns([1.3, 1.7], vertical_alignment="center")
            where = "🛵 Delivery" if o["mode"] == "delivery" else "🏪 Pickup"
            info.markdown(f'<b>{o["order_no"]}</b> · {esc(o["name"])} · {o["phone"]}<br>'
                          f'<span class="muted">{o["created_at"][5:16]} · {where} · {o["payment"]} · '
                          f'<b>{vnd(o["total"])}</b></span>', unsafe_allow_html=True)
            cols = btns.columns(4)
            for col, s in zip(cols, STATUSES):
                if col.button(s, key=f'{o["order_no"]}-{s}', type="primary" if s == o["status"] else "secondary",
                              disabled=s == o["status"], width="stretch"):
                    repo.update_status(o["order_no"], s)
                    st.rerun()
            with st.expander("Items"):
                full = repo.get_order(o["order_no"])
                for l in full["lines"]:
                    st.write(f'{l["qty"]} × {l["name"]} ({l["size"]}, {l["sugar"]}% sugar, {l["ice"]} ice'
                             f'{", +" + ", ".join(l["toppings"]) if l["toppings"] else ""})')
                if o["note"]:
                    st.write(f"Note: {o['note']}")

with dash:
    d1, d2, d3 = st.columns([1, 1, 1], vertical_alignment="bottom")
    days = d1.selectbox("Period", [7, 14, 30], index=2, format_func=lambda d: f"Last {d} days")
    if d2.button("Load sample data", width="stretch", help="Replaces sample orders with 30 fresh days of demo data"):
        with st.spinner("Generating sample orders…"):
            n = seed_sample_data(repo)
        st.toast(f"Loaded {n} sample orders", icon="✅")
    if d3.button("Remove sample data", width="stretch"):
        repo.clear(sample_only=True)
        st.rerun()
    end = now_vn().date()
    start = end - timedelta(days=days - 1)
    df = an.orders_frame(repo.list_orders(), start, end)
    if df.empty:
        empty_state("📊", "No sales in this period", "Load sample data or place a few orders to fill the dashboard.")
        st.stop()
    k = an.kpis(df)
    m = st.columns(4)
    m[0].metric("Net sales", vnd(k["net_sales"]))
    m[1].metric("Orders", f"{k['orders']:,}")
    m[2].metric("Average order value", vnd(k["aov"]))
    m[3].metric("Orders per day (avg)", f"{k['orders'] / days:.1f}")
    st.caption("Net sales = drink subtotal − promo discounts (delivery fees excluded). "
               "Average order value = net sales ÷ orders. Days with no orders count as zero. Today is still in progress, so its bar is partial.")

    daily = an.per_day(df, start, end)
    c1, c2 = st.columns(2)
    c1.markdown("#### Net sales per day")
    c1.altair_chart(alt.Chart(daily).mark_area(line={"color": "#A4552B"}, color="#F2D3BA").encode(
        x=alt.X("day:T", title=None, axis=alt.Axis(format="%d %b")),
        y=alt.Y("net_sales:Q", title="VND", axis=alt.Axis(format=",.0f")),
        tooltip=[alt.Tooltip("day:T", format="%a %d %b"), alt.Tooltip("net_sales:Q", format=",.0f", title="Net sales (₫)")]),
        width="stretch")
    c2.markdown("#### Orders per day")
    c2.altair_chart(alt.Chart(daily).mark_bar(cornerRadiusTopLeft=4, cornerRadiusTopRight=4, **CHART).encode(
        x=alt.X("day:T", title=None, axis=alt.Axis(format="%d %b")), y=alt.Y("orders:Q", title="Orders"),
        tooltip=[alt.Tooltip("day:T", format="%a %d %b"), "orders:Q"]), width="stretch")

    c3, c4 = st.columns(2)
    best = an.best_sellers(repo.all_lines(), start, end)
    c3.markdown("#### Best-selling drinks (cups)")
    c3.altair_chart(alt.Chart(best).mark_bar(cornerRadiusEnd=4, color="#5E7D3E").encode(
        x=alt.X("cups:Q", title="Cups sold"), y=alt.Y("name:N", sort="-x", title=None),
        tooltip=["name", "cups", alt.Tooltip("revenue:Q", format=",.0f", title="Revenue before discounts (₫)")]),
        width="stretch")
    peaks = an.peak_hours(df, days)
    c4.markdown("#### Peak hours (avg orders per day)")
    c4.altair_chart(alt.Chart(peaks).mark_bar(cornerRadiusTopLeft=4, cornerRadiusTopRight=4, **CHART).encode(
        x=alt.X("hour:N", title="Hour started", sort=None), y=alt.Y("avg_orders:Q", title="Avg orders"),
        tooltip=["hour", alt.Tooltip("avg_orders:Q", format=".2f")]), width="stretch")
