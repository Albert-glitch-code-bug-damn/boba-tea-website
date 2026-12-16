"""Shared look and feel: CSS, header navigation, cart session helpers, small HTML pieces."""
from __future__ import annotations

import base64
import hashlib
import html

import streamlit as st

from core.cart import CartLine
from core.i18n import LANGS, t
from core.menu import vnd

CSS = """
<style>
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=DM+Sans:wght@400;500;700&display=swap');
:root { --cream:#FBF5EC; --ink:#2E1F17; --muted:#6F5A4C; --caramel:#A4552B; --caramel2:#C0703A;
        --matcha:#5E7D3E; --card:#FFFFFF; --line:#EFE3D3; --shadow:0 8px 24px rgba(74,42,23,.08); }
html, body, [class*="css"], .stMarkdown, p, label, input, textarea, button { font-family:'DM Sans',sans-serif !important; }
h1, h2, h3, h4, .serif { font-family:'Fraunces',serif !important; color:var(--ink); letter-spacing:-.01em; }
#MainMenu, footer, [data-testid="stToolbar"], [data-testid="stDecoration"] { display:none !important; }
[data-testid="stHeader"] { background:transparent; height:0; }
.block-container { padding-top:1.2rem !important; max-width:1120px; }
@keyframes fadeUp { from { opacity:0; transform:translateY(10px);} to { opacity:1; transform:none;} }
@media (prefers-reduced-motion: reduce) { * { animation:none !important; transition:none !important; } }

/* header */
.st-key-navbar { background:rgba(255,255,255,.85); border:1px solid var(--line); border-radius:999px;
  padding:.35rem .6rem .35rem 1.1rem; box-shadow:var(--shadow); margin-bottom:1.2rem; }
.st-key-navbar [data-testid="stPageLink"] a { border-radius:999px; padding:.25rem .75rem; }
.st-key-navbar [data-testid="stPageLink"] a:hover { background:#F6EADB; }
.st-key-navbar [data-testid="stMarkdownContainer"] { margin:0 !important; } .st-key-navbar .stMarkdown p { margin:0; }
.brand { margin:0; line-height:1.2; font-family:'Fraunces',serif; font-weight:700; font-size:1.45rem; color:var(--ink); white-space:nowrap; }
.brand span { color:var(--caramel2); }

/* buttons */
.stButton button, .stFormSubmitButton button, [data-testid="stBaseButton-secondary"] { border-radius:999px !important;
  transition:transform .15s ease, box-shadow .15s ease; font-weight:600; }
.stButton button:hover { transform:translateY(-1px); box-shadow:0 6px 16px rgba(164,85,43,.18); }
.stButton button:active { transform:scale(.97); }

/* cards */
[class*="st-key-card-"] { background:var(--card); border:1px solid var(--line); border-radius:22px; padding:14px 14px 16px;
  box-shadow:var(--shadow); animation:fadeUp .45s ease both; transition:transform .2s ease, box-shadow .2s ease; height:100%; }
[class*="st-key-card-"]:hover { transform:translateY(-3px); box-shadow:0 14px 30px rgba(74,42,23,.13); }
.card-img { width:100%; aspect-ratio:1; border-radius:16px; display:block; object-fit:cover; background:#F6EADB; }
img.card-img[src^="data:"] { object-fit:contain; background:none; }
.card-title { font-family:'Fraunces',serif; font-weight:700; font-size:1.08rem; color:var(--ink); margin:.55rem 0 .15rem; line-height:1.25; }
.card-desc { color:var(--muted); font-size:.9rem; line-height:1.4; min-height:2.6em; }
.price { font-weight:700; color:var(--caramel); font-size:1.05rem; }
.badge { display:inline-block; background:#FCE7D6; color:#8A3F18; font-size:.72rem; font-weight:700; padding:.15rem .55rem;
  border-radius:999px; margin-left:.35rem; vertical-align:middle; }
.panel { background:var(--card); border:1px solid var(--line); border-radius:22px; padding:1.1rem 1.3rem; box-shadow:var(--shadow);
  animation:fadeUp .4s ease both; }
.row { display:flex; justify-content:space-between; gap:1rem; padding:.2rem 0; color:var(--ink); }
.row.total { border-top:1px dashed #E2D2BE; margin-top:.4rem; padding-top:.6rem; font-weight:700; font-size:1.15rem; }
.muted { color:var(--muted); }

/* hero */
.hero { display:grid; grid-template-columns:1.15fr .85fr; gap:1.5rem; align-items:center; background:linear-gradient(135deg,#FFF1E2,#F7E1CC);
  border-radius:32px; padding:2.4rem 2.6rem; border:1px solid var(--line); animation:fadeUp .5s ease both; }
.hero h1 { font-size:clamp(2.1rem,5vw,3.4rem); line-height:1.05; margin:0 0 .6rem; padding:0; }
.hero p { color:var(--muted); font-size:1.1rem; max-width:34rem; }
.hero .cups { display:flex; justify-content:center; }
.hero .cups img { width:33%; max-width:160px; aspect-ratio:1; object-fit:cover; border-radius:50%; border:5px solid #fff;
  margin:0 -14px; box-shadow:0 12px 24px rgba(74,42,23,.18); }
.hero .cups img:nth-child(2) { transform:translateY(-16px) scale(1.12); z-index:1; }
.eyebrow { text-transform:uppercase; letter-spacing:.14em; font-size:.78rem; font-weight:700; color:var(--matcha); }
.feature { text-align:center; padding:1rem; }
.feature b { display:block; font-family:'Fraunces',serif; font-size:1.05rem; margin:.3rem 0; }

/* tracker */
.tracker { display:flex; align-items:flex-start; margin:1rem 0 .4rem; }
.step { flex:1; text-align:center; position:relative; color:var(--muted); font-size:.9rem; font-weight:600; }
.step .dot { width:34px; height:34px; border-radius:50%; margin:0 auto .35rem; background:#EFE3D3; display:flex;
  align-items:center; justify-content:center; color:#fff; font-weight:700; position:relative; z-index:1; }
.step:not(:first-child)::before { content:""; position:absolute; top:16px; right:50%; width:100%; height:4px; background:#EFE3D3; }
.step.done { color:var(--ink); } .step.done .dot, .step.done::before { background:var(--matcha) !important; }
.step.now .dot { background:var(--caramel2); box-shadow:0 0 0 6px rgba(192,112,58,.18); }
.empty { text-align:center; padding:2.5rem 1rem; color:var(--muted); }
.empty .big { font-size:2.6rem; }
.qr { width:150px; height:150px; border-radius:12px; border:6px solid #fff; box-shadow:var(--shadow); }

@media (max-width: 640px) {
  .hero { grid-template-columns:1fr; padding:1.6rem 1.3rem; border-radius:24px; }
  .hero .cups { order:-1; } .hero .cups img { max-width:112px; }
  .card-img { aspect-ratio:4/3; }
  .st-key-navbar { border-radius:22px; padding:.5rem .7rem; }
  .block-container { padding-left:.9rem !important; padding-right:.9rem !important; }
}
</style>
"""


def init_session() -> None:
    st.session_state.setdefault("cart", [])
    if not st.session_state.get("lang"):  # segmented control can be deselected; keep a language
        st.session_state["lang"] = "en"
    st.session_state.setdefault("promo", "")


def cart() -> list[CartLine]:
    return st.session_state["cart"]


def cart_count() -> int:
    return sum(l.qty for l in cart())


def header() -> None:
    """Brand + navigation (st.page_link keeps the session, unlike plain <a> links)."""
    st.markdown(CSS, unsafe_allow_html=True)
    with st.container(key="navbar", horizontal=True, vertical_alignment="center", gap="small"):
        st.markdown('<div class="brand">🧋 Pearl<span>ie</span></div>', unsafe_allow_html=True)
        st.space("stretch")
        st.page_link("pages/menu.py", label=t("nav_menu"))
        n = cart_count()
        st.page_link("pages/cart.py", label=f'{t("nav_cart")} ({n})' if n else t("nav_cart"))
        st.page_link("pages/track.py", label=t("nav_track"))
        st.page_link("pages/staff.py", label=t("nav_staff"))
        st.segmented_control("Language", list(LANGS), key="lang", format_func=LANGS.get, label_visibility="collapsed")


def esc(text: str) -> str:
    return html.escape(str(text))


def money_rows(m: dict, delivery: bool | None = None) -> str:
    """HTML rows for subtotal / discount / delivery / total (works for cart totals and stored orders)."""
    rows = f'<div class="row"><span>{t("subtotal")}</span><span>{vnd(m["subtotal"])}</span></div>'
    if m["discount"]:
        rows += f'<div class="row" style="color:#5E7D3E"><span>{t("discount")}</span><span>−{vnd(m["discount"])}</span></div>'
    if delivery:
        fee = t("free") if m["delivery_fee"] == 0 else vnd(m["delivery_fee"])
        rows += f'<div class="row"><span>{t("delivery")}</span><span>{fee}</span></div>'
    return rows + f'<div class="row total"><span>{t("total")}</span><span>{vnd(m["total"])}</span></div>'


def tracker(status: str) -> str:
    """Received → Making → Ready progress bar (Completed shows all done)."""
    steps = ["Received", "Making", "Ready"]
    idx = 3 if status == "Completed" else steps.index(status)
    out = '<div class="tracker">'
    for i, step in enumerate(steps):
        cls = "done" if i <= idx else ""
        if i == idx and status != "Completed":
            cls += " now"
        mark = "✓" if i < idx or status == "Completed" else i + 1
        out += f'<div class="step {cls}"><div class="dot">{mark}</div>{t(step)}</div>'
    return out + "</div>"


def empty_state(icon: str, title: str, text: str) -> None:
    st.markdown(f'<div class="empty panel"><div class="big">{icon}</div><h3>{esc(title)}</h3><p>{esc(text)}</p></div>',
                unsafe_allow_html=True)


def demo_qr(seed: str) -> str:
    """A QR-looking placeholder pattern as an SVG data URI (NOT a real payment code)."""
    bits = "".join(f"{b:08b}" for b in hashlib.sha256(seed.encode()).digest() * 2)
    cells = "".join(f'<rect x="{x}" y="{y}" width="1" height="1"/>'
                    for i, (x, y) in enumerate((x, y) for y in range(21) for x in range(21))
                    if bits[i % len(bits)] == "1" and not ((x < 8 and y < 8) or (x > 12 and y < 8) or (x < 8 and y > 12)))
    finder = "".join(f'<rect x="{x}" y="{y}" width="7" height="7" fill="none" stroke="#2E1F17"/>'
                     f'<rect x="{x + 2}" y="{y + 2}" width="3" height="3"/>' for x, y in [(0.5, 0.5), (13.5, 0.5), (0.5, 13.5)])
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 23 23" fill="#2E1F17"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/>{cells}{finder}</svg>'
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()


def qr_panel(amount: int, message: str) -> str:
    """Bank-transfer panel with the placeholder QR, amount and transfer message."""
    return (f'<div class="panel" style="text-align:center"><h3 style="margin-top:0">{t("qr_title")}</h3>'
            f'<img class="qr" src="{demo_qr(message)}" alt="Demo QR code"><p style="margin:.6rem 0 .2rem"><b>{vnd(amount)}</b></p>'
            f'<p class="muted" style="font-size:.85rem;margin:0">Pearlie Demo Bank · 0000 1234 5678<br>{esc(message)}<br>'
            f'{t("qr_note")}</p></div>')
