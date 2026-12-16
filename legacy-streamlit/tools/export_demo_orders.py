"""One-off converter used for the static site (v2).

Reads legacy-streamlit/data/orders.db and writes data/demo-orders.json (plain export,
e.g. for a later Supabase import) and data/demo-orders.js (what the site loads). Browsers block fetch() on pages opened by
double-click (file://), so the site loads its data as plain <script> files.
Run from the project root:  python legacy-streamlit/tools/export_demo_orders.py
"""
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / "legacy-streamlit" / "data" / "orders.db"
STATUS = {"Received": "new", "Making": "preparing", "Ready": "ready", "Completed": "done"}

c = sqlite3.connect(DB)
c.row_factory = sqlite3.Row
lines: dict[int, list] = {}
for r in c.execute("SELECT * FROM order_lines ORDER BY id"):
    lines.setdefault(r["order_id"], []).append({
        "id": r["item_id"], "size": r["size"], "sugar": r["sugar"], "ice": r["ice"],
        "toppings": json.loads(r["toppings"]), "qty": r["qty"], "unit": r["unit_price"]})
orders = []
for o in c.execute("SELECT * FROM orders ORDER BY created_at"):
    orders.append({
        "code": o["order_no"], "createdAt": o["created_at"].replace(" ", "T"), "name": o["name"],
        "phone": o["phone"], "mode": o["mode"], "address": o["address"], "slot": o["slot"],
        "payment": "bank" if o["payment"] == "Bank transfer" else "cash", "note": o["note"],
        "subtotal": o["subtotal"], "discount": o["discount"], "deliveryFee": o["delivery_fee"],
        "total": o["total"], "promo": o["promo"], "status": STATUS[o["status"]], "demo": True,
        "lines": lines[o["id"]]})
assert len(orders) == 687, len(orders)
# Every stored total must add up before we ship it.
for o in orders:
    assert sum(l["unit"] * l["qty"] for l in o["lines"]) == o["subtotal"], o["code"]
    assert o["subtotal"] - o["discount"] + o["deliveryFee"] == o["total"], o["code"]

data = ROOT / "data"
(data / "demo-orders.json").write_text(json.dumps(orders, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
(data / "demo-orders.js").write_text(
    "/* 687 demo orders converted from the Streamlit SQLite database. Generated: do not edit by hand. */\n"
    "window.PEARLIE_DEMO_ORDERS=" + json.dumps(orders, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print("orders:", len(orders), "lines:", sum(len(o["lines"]) for o in orders))
