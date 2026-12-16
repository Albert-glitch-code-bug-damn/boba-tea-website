"""Menu loading and pricing. The menu lives in data/menu.json."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

MENU_PATH = Path(__file__).resolve().parent.parent / "data" / "menu.json"
SUGAR_LEVELS = [0, 30, 50, 70, 100]
ICE_LEVELS = ["0%", "30%", "50%", "70%", "100%", "Hot"]


@lru_cache(maxsize=1)
def load_menu() -> dict:
    """Return the parsed menu.json (cached)."""
    return json.loads(MENU_PATH.read_text(encoding="utf-8"))


def items_by_id() -> dict[str, dict]:
    """Map item id -> item."""
    return {i["id"]: i for i in load_menu()["items"]}


def drinks(category: str | None = None, query: str = "") -> list[dict]:
    """Filter items by category and a case-insensitive search in English or Vietnamese name/description."""
    q = query.strip().lower()
    return [
        i for i in load_menu()["items"]
        if (category is None or i["category"] == category)
        and (not q or any(q in i.get(f, "").lower() for f in ("name", "description", "name_vi", "description_vi")))
    ]


def toppings() -> list[dict]:
    """All add-on toppings."""
    return drinks("topping")


def unit_price(item_id: str, size: str, topping_ids: list[str]) -> int:
    """Price of one cup in VND: base + size L extra + toppings."""
    items = items_by_id()
    price = items[item_id]["price"]
    if size == "L":
        price += load_menu()["size_l_extra"]
    return price + sum(items[t]["price"] for t in topping_ids)


def vnd(amount: int) -> str:
    """Format an integer amount as '45,000 ₫'."""
    return f"{int(amount):,} ₫"
