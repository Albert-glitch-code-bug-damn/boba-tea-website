"""Order storage.

`OrderRepository` is the interface the pages use. `SQLiteRepository` is the only
implementation today; to move to Google Sheets or Supabase, write another class with
the same methods and return it from `get_repo()`.
"""
from __future__ import annotations

import json
import os
import random
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Protocol

from core.menu import items_by_id, load_menu, unit_price

VN_TZ = timezone(timedelta(hours=7))  # Vietnam has no daylight saving time
STATUSES = ["Received", "Making", "Ready", "Completed"]
DB_PATH = Path(os.environ.get("BOBA_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "orders.db"))


def now_vn() -> datetime:
    """Current Vietnam time as a naive datetime (stored that way in the DB)."""
    return datetime.now(VN_TZ).replace(tzinfo=None, microsecond=0)


class OrderRepository(Protocol):
    def create_order(self, order: dict, lines: list[dict]) -> str: ...
    def get_order(self, order_no: str) -> dict | None: ...
    def find_order(self, order_no: str, phone: str) -> dict | None: ...
    def list_orders(self) -> list[dict]: ...
    def all_lines(self) -> list[dict]: ...
    def update_status(self, order_no: str, status: str) -> None: ...
    def count(self) -> int: ...
    def clear(self, sample_only: bool) -> None: ...


SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT UNIQUE, created_at TEXT, ready_at TEXT,
  name TEXT, phone TEXT, mode TEXT, slot TEXT, address TEXT, payment TEXT, note TEXT,
  subtotal INTEGER, discount INTEGER, delivery_fee INTEGER, total INTEGER, promo TEXT,
  status TEXT, is_sample INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, item_id TEXT, name TEXT, size TEXT,
  sugar INTEGER, ice TEXT, toppings TEXT, qty INTEGER, unit_price INTEGER, total INTEGER, note TEXT);
"""


class SQLiteRepository:
    """SQLite implementation (one short-lived connection per call; safe with Streamlit threads)."""

    def __init__(self, path: Path | str = DB_PATH):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._conn() as c:
            c.executescript(SCHEMA)

    def _conn(self) -> sqlite3.Connection:
        c = sqlite3.connect(self.path, timeout=10)
        c.row_factory = sqlite3.Row
        return c

    def create_order(self, order: dict, lines: list[dict]) -> str:
        cols = ["created_at", "ready_at", "name", "phone", "mode", "slot", "address", "payment", "note",
                "subtotal", "discount", "delivery_fee", "total", "promo", "status", "is_sample"]
        with self._conn() as c:
            cur = c.execute(f"INSERT INTO orders ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})",
                            [order.get(k, 0 if k == "is_sample" else "") for k in cols])
            oid = cur.lastrowid
            order_no = f"PL{1000 + oid}"
            c.execute("UPDATE orders SET order_no=? WHERE id=?", (order_no, oid))
            c.executemany(
                "INSERT INTO order_lines (order_id,item_id,name,size,sugar,ice,toppings,qty,unit_price,total,note)"
                " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                [(oid, l["item_id"], l["name"], l["size"], l["sugar"], l["ice"], json.dumps(l["toppings"]),
                  l["qty"], l["unit_price"], l["total"], l.get("note", "")) for l in lines])
        return order_no

    def _with_lines(self, c: sqlite3.Connection, row: sqlite3.Row | None) -> dict | None:
        if row is None:
            return None
        o = dict(row)
        o["lines"] = [dict(r) | {"toppings": json.loads(r["toppings"])}
                      for r in c.execute("SELECT * FROM order_lines WHERE order_id=?", (o["id"],))]
        return o

    def get_order(self, order_no: str) -> dict | None:
        with self._conn() as c:
            return self._with_lines(c, c.execute("SELECT * FROM orders WHERE order_no=?",
                                                 (order_no.strip().upper(),)).fetchone())

    def find_order(self, order_no: str, phone: str) -> dict | None:
        o = self.get_order(order_no)
        return o if o and o["phone"] == phone else None

    def list_orders(self) -> list[dict]:
        with self._conn() as c:
            return [dict(r) for r in c.execute("SELECT * FROM orders ORDER BY created_at DESC")]

    def all_lines(self) -> list[dict]:
        with self._conn() as c:
            return [dict(r) for r in c.execute(
                "SELECT l.*, o.created_at FROM order_lines l JOIN orders o ON o.id=l.order_id")]

    def update_status(self, order_no: str, status: str) -> None:
        if status not in STATUSES:
            raise ValueError(status)
        with self._conn() as c:
            c.execute("UPDATE orders SET status=? WHERE order_no=?", (status, order_no))

    def count(self) -> int:
        with self._conn() as c:
            return c.execute("SELECT COUNT(*) FROM orders").fetchone()[0]

    def clear(self, sample_only: bool) -> None:
        where = "WHERE is_sample=1" if sample_only else ""
        with self._conn() as c:
            c.execute(f"DELETE FROM order_lines WHERE order_id IN (SELECT id FROM orders {where})")
            c.execute(f"DELETE FROM orders {where}")


def get_repo() -> OrderRepository:
    """The repository the app uses. Swap the class here to change storage."""
    return SQLiteRepository()


def estimate_ready(cups: int, active_orders: int, slot: datetime | None, start: datetime | None = None) -> datetime:
    """Prep time = 5 min + 2 min per cup + 2 min per order ahead (capped), never before the chosen slot."""
    start = start or now_vn()
    ready = start + timedelta(minutes=5 + 2 * min(cups, 10) + 2 * min(active_orders, 10))
    return max(ready, slot) if slot else ready


def seed_sample_data(repo: OrderRepository, days: int = 30, rng_seed: int = 7) -> int:
    """Replace sample orders with ~30 days of realistic, reproducible demo orders. Returns orders created."""
    repo.clear(sample_only=True)
    rng = random.Random(rng_seed)
    menu = items_by_id()
    drink_ids = [i for i, v in menu.items() if v["category"] != "topping"]
    weights = [9 if menu[i].get("badge") == "Best seller" else 4 if menu[i].get("badge") else 3 for i in drink_ids]
    top_ids = [t for t, v in menu.items() if v["category"] == "topping"]
    hour_w = {8: 2, 9: 3, 10: 4, 11: 5, 12: 6, 13: 6, 14: 8, 15: 9, 16: 8, 17: 6, 18: 6, 19: 8, 20: 7, 21: 4}
    names = ["Linh", "Minh", "An", "Huy", "Trang", "Nam", "Vy", "Khoa", "Mai", "Bao", "Thu", "Duc"]
    now = now_vn()
    created = 0
    for d in range(days - 1, -1, -1):
        day = (now - timedelta(days=d)).date()
        n = int(rng.gauss(30 if day.weekday() >= 5 else 20, 4))
        for _ in range(max(n, 5)):
            hour = rng.choices(list(hour_w), list(hour_w.values()))[0]
            ts = datetime(day.year, day.month, day.day, hour, rng.randrange(60), rng.randrange(60))
            if ts > now:
                continue
            lines = []
            for _ in range(rng.choices([1, 2, 3, 4], [55, 30, 10, 5])[0]):
                iid = rng.choices(drink_ids, weights)[0]
                size = rng.choices(["M", "L"], [45, 55])[0]
                tops = rng.sample(top_ids, rng.choices([0, 1, 2], [45, 45, 10])[0])
                up = unit_price(iid, size, tops)
                lines.append({"item_id": iid, "name": menu[iid]["name"], "size": size,
                              "sugar": rng.choice([30, 50, 70, 100]), "ice": rng.choice(["50%", "70%", "100%"]),
                              "toppings": tops, "qty": 1, "unit_price": up, "total": up})
            sub = sum(l["total"] for l in lines)
            promo = "BOBA10" if rng.random() < 0.12 else ""
            disc = sub // 10 if promo else 0
            delivery = rng.random() < 0.35
            fee = 0 if not delivery or sub - disc >= load_menu()["delivery"]["free_over"] else load_menu()["delivery"]["fee"]
            age_min = (now - ts).total_seconds() / 60
            status = "Completed" if age_min > 40 else "Ready" if age_min > 20 else "Making" if age_min > 8 else "Received"
            repo.create_order({
                "created_at": ts.isoformat(sep=" "), "ready_at": (ts + timedelta(minutes=12)).isoformat(sep=" "),
                "name": rng.choice(names), "phone": f"09{rng.randrange(10**8):08d}",
                "mode": "delivery" if delivery else "pickup", "slot": "", "address": "Sample address" if delivery else "",
                "payment": rng.choice(["Cash", "Bank transfer"]), "note": "", "subtotal": sub, "discount": disc,
                "delivery_fee": fee, "total": sub - disc + fee, "promo": promo, "status": status, "is_sample": 1}, lines)
            created += 1
    return created


def ensure_seeded(repo: OrderRepository) -> None:
    """Seed demo data on an empty database, and refresh it when the newest order is over 3 days old
    (so a database shipped in the repo still shows a full 30-day dashboard months later)."""
    orders = repo.list_orders()
    if not orders or orders[0]["created_at"] < (now_vn() - timedelta(days=3)).isoformat(sep=" "):
        seed_sample_data(repo)


def pickup_slots(now: datetime | None = None) -> list[datetime]:
    """15-minute pickup slots from 15 minutes from now until last order; next day's slots if the shop is closed."""
    now = now or now_vn()
    h = load_menu()["hours"]
    open_h, open_m = map(int, h["open"].split(":"))
    last_h, last_m = map(int, h["last_order"].split(":"))
    for day_offset in (0, 1):
        day = (now + timedelta(days=day_offset)).date()
        first = datetime(day.year, day.month, day.day, open_h, open_m) + timedelta(minutes=15)
        last = datetime(day.year, day.month, day.day, last_h, last_m)
        t = max(first, now + timedelta(minutes=15))
        t = t + timedelta(minutes=(-t.minute) % 15, seconds=-t.second)
        slots = []
        while t <= last:
            slots.append(t)
            t += timedelta(minutes=15)
        if slots:
            return slots
    return []
