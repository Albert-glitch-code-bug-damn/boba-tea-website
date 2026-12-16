"""Cart lines, promo codes and order totals (pure functions, no Streamlit)."""
from __future__ import annotations

from dataclasses import dataclass, field, asdict

from core.i18n import field as loc, tr
from core.menu import items_by_id, load_menu, unit_price


@dataclass
class CartLine:
    """One customised drink in the cart."""
    item_id: str
    size: str = "M"
    sugar: int = 100
    ice: str = "100%"
    toppings: list[str] = field(default_factory=list)
    qty: int = 1
    note: str = ""

    @property
    def unit_price(self) -> int:
        return unit_price(self.item_id, self.size, self.toppings)

    @property
    def total(self) -> int:
        return self.unit_price * self.qty

    @property
    def name(self) -> str:
        return items_by_id()[self.item_id]["name"]

    def key(self) -> tuple:
        """Lines with the same key are merged."""
        return (self.item_id, self.size, self.sugar, self.ice, tuple(sorted(self.toppings)), self.note.strip())

    def display_name(self, lang: str = "en") -> str:
        return loc(items_by_id()[self.item_id], "name", lang)

    def options_text(self, lang: str = "en") -> str:
        return options_text(self.size, self.sugar, self.ice, self.toppings, lang)

    def to_dict(self) -> dict:
        return asdict(self)


def options_text(size: str, sugar: int, ice: str, toppings: list[str], lang: str = "en") -> str:
    """'Size L · 50% sugar · 70% ice · Egg Pudding' in the chosen language."""
    names = items_by_id()
    tops = ", ".join(loc(names[t], "name", lang) for t in toppings if t in names) or tr("no_toppings", lang)
    ice_txt = tr("hot", lang) if ice == "Hot" else tr("ice_pct", lang, n=ice)
    return f'{tr("size", lang)} {size} · {tr("sugar_pct", lang, n=sugar)} · {ice_txt} · {tops}'


def add_line(cart: list[CartLine], line: CartLine) -> list[CartLine]:
    """Add a line, merging the quantity into an identical existing line."""
    for existing in cart:
        if existing.key() == line.key():
            existing.qty = min(existing.qty + line.qty, 50)
            return cart
    cart.append(line)
    return cart


def subtotal(cart: list[CartLine]) -> int:
    return sum(line.total for line in cart)


def find_promo(code: str) -> dict | None:
    code = code.strip().upper()
    return next((p for p in load_menu()["promos"] if p["code"] == code), None)


def promo_discount(code: str, sub: int, lang: str = "en") -> tuple[int, str | None]:
    """Return (discount, error). Empty code -> (0, None)."""
    if not code.strip():
        return 0, None
    promo = find_promo(code)
    if promo is None:
        return 0, tr("promo_invalid", lang, code=code.strip())
    if sub < promo.get("min_subtotal", 0):
        return 0, tr("promo_min", lang, code=promo["code"], min=f"{promo['min_subtotal']:,}")
    if promo["kind"] == "percent":
        return sub * promo["value"] // 100, None
    return min(promo["value"], sub), None


def delivery_fee(after_discount: int, delivery: bool) -> int:
    if not delivery:
        return 0
    d = load_menu()["delivery"]
    return 0 if after_discount >= d["free_over"] else d["fee"]


def totals(cart: list[CartLine], code: str = "", delivery: bool = False, lang: str = "en") -> dict:
    """All money figures for a cart, in VND."""
    sub = subtotal(cart)
    disc, err = promo_discount(code, sub, lang)
    fee = delivery_fee(sub - disc, delivery)
    return {"subtotal": sub, "discount": disc, "delivery_fee": fee,
            "total": sub - disc + fee, "promo_error": err}
