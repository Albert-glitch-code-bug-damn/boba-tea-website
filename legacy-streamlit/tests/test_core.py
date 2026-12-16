"""Tests for pricing, cart, promo codes, validation, storage and analytics. Run: python -m pytest"""
import sys
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import analytics as an
from core.cart import CartLine, add_line, delivery_fee, promo_discount, subtotal, totals
from core.db import SQLiteRepository, pickup_slots, seed_sample_data
from core.menu import load_menu, unit_price, vnd
from core.validation import is_valid_phone, normalize_phone, validate_checkout


def test_unit_price_size_and_toppings():
    assert unit_price("classic-pearl-milk-tea", "M", []) == 45000
    assert unit_price("classic-pearl-milk-tea", "L", []) == 53000
    assert unit_price("classic-pearl-milk-tea", "L", ["egg-pudding", "cream-cheese-foam"]) == 53000 + 10000 + 15000


def test_vnd_format():
    assert vnd(1234567) == "1,234,567 ₫"


def test_cart_merges_identical_lines_and_subtotal():
    cart = []
    add_line(cart, CartLine("thai-milk-tea", "M", qty=1))
    add_line(cart, CartLine("thai-milk-tea", "M", qty=2))
    add_line(cart, CartLine("thai-milk-tea", "L", qty=1))
    assert len(cart) == 2 and cart[0].qty == 3
    assert subtotal(cart) == 3 * 48000 + 56000


def test_promo_codes():
    assert promo_discount("", 100000) == (0, None)
    assert promo_discount("boba10", 95000) == (9500, None)
    assert promo_discount("WELCOME20", 120000) == (20000, None)
    disc, err = promo_discount("WELCOME20", 90000)
    assert disc == 0 and "at least" in err
    disc, err = promo_discount("FREE", 90000)
    assert disc == 0 and "not a valid" in err


def test_totals_add_up_with_delivery():
    cart = [CartLine("mango-pomelo-tea", qty=2)]  # 110,000
    t = totals(cart, "BOBA10", delivery=True)
    assert t == {"subtotal": 110000, "discount": 11000, "delivery_fee": 15000, "total": 114000, "promo_error": None}
    assert delivery_fee(load_menu()["delivery"]["free_over"], True) == 0
    assert delivery_fee(10000, False) == 0


def test_phone_validation():
    assert normalize_phone("+84 912.345.678") == "0912345678"
    assert is_valid_phone("0912 345 678") and is_valid_phone("0381234567")
    assert not is_valid_phone("0112345678") and not is_valid_phone("09123") and not is_valid_phone("abc")


def test_checkout_validation_messages():
    assert validate_checkout("Linh", "0912345678", "pickup", "", "slot") == {}
    errs = validate_checkout("", "123", "delivery", "short", None)
    assert set(errs) == {"name", "phone", "address"}
    assert "slot" in validate_checkout("Linh", "0912345678", "pickup", "", None)


def test_pickup_slots_open_and_closed():
    slots = pickup_slots(datetime(2026, 12, 5, 14, 7))
    assert slots[0] == datetime(2026, 12, 5, 14, 30) and slots[-1] == datetime(2026, 12, 5, 21, 45)
    late = pickup_slots(datetime(2026, 12, 5, 23, 0))
    assert late[0] == datetime(2026, 12, 6, 8, 15)


def test_repository_roundtrip_and_sample_data(tmp_path):
    repo = SQLiteRepository(tmp_path / "t.db")
    line = CartLine("thai-milk-tea", toppings=["egg-pudding"])
    no = repo.create_order({"created_at": "2026-12-05 10:00:00", "ready_at": "2026-12-05 10:12:00", "name": "An",
                            "phone": "0912345678", "mode": "pickup", "payment": "Cash", "subtotal": line.total,
                            "discount": 0, "delivery_fee": 0, "total": line.total, "status": "Received"},
                           [line.to_dict() | {"name": line.name, "unit_price": line.unit_price, "total": line.total}])
    assert repo.find_order(no, "0912345678")["lines"][0]["toppings"] == ["egg-pudding"]
    assert repo.find_order(no, "0999999999") is None
    repo.update_status(no, "Ready")
    assert repo.get_order(no)["status"] == "Ready"
    n = seed_sample_data(repo)
    assert n > 300 and repo.count() == n + 1
    for o in repo.list_orders():  # every stored total is internally consistent
        assert o["total"] == o["subtotal"] - o["discount"] + o["delivery_fee"]


def test_analytics_fill_zero_days_and_average():
    orders = [{"order_no": "A", "created_at": "2026-12-01 10:00:00", "subtotal": 100000, "discount": 10000, "total": 90000, "status": "Completed"},
              {"order_no": "B", "created_at": "2026-12-03 15:30:00", "subtotal": 50000, "discount": 0, "total": 65000, "status": "Completed"}]
    start, end = date(2026, 12, 1), date(2026, 12, 4)
    df = an.orders_frame(orders, start, end)
    assert an.kpis(df) == {"orders": 2, "net_sales": 140000, "aov": 70000}
    daily = an.per_day(df, start, end)
    assert list(daily["orders"]) == [1, 0, 1, 0]
    peaks = an.peak_hours(df, 4)
    assert peaks.loc[peaks["hour"] == "10:00", "avg_orders"].item() == 0.25


def test_vietnamese_translations_complete():
    from core.i18n import S, field, tr
    from core.menu import load_menu
    assert all(len(pair) == 2 and all(pair) for pair in S.values())
    for item in load_menu()["items"]:
        assert item.get("name_vi") and item.get("description_vi"), item["id"]
    assert field(load_menu()["items"][0], "name", "vi") == "Trà sữa trân châu truyền thống"
    assert promo_discount("XYZ", 1000, "vi")[1].endswith("không phải mã giảm giá hợp lệ.")
    assert validate_checkout("", "0912345678", "pickup", "", "s", "vi")["name"].startswith("Vui lòng")
    assert tr("add_to_cart", "en", amount="5 ₫") == "Add to cart · 5 ₫"


def test_demo_qr_is_deterministic_svg():
    import base64
    from core.ui import demo_qr
    a, b = demo_qr("PL1001"), demo_qr("PL1001")
    assert a == b and a != demo_qr("PL1002")
    assert base64.b64decode(a.split(",")[1]).startswith(b"<svg")
