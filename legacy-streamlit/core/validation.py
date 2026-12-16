"""Checkout form validation."""
from __future__ import annotations

import re

from core.i18n import tr

PHONE_RE = re.compile(r"^0(3|5|7|8|9)\d{8}$")


def normalize_phone(raw: str) -> str:
    """Strip spaces/dots/dashes and turn +84 into 0."""
    p = re.sub(r"[\s.\-()]", "", raw or "")
    if p.startswith("+84"):
        p = "0" + p[3:]
    elif p.startswith("84") and len(p) == 11:
        p = "0" + p[2:]
    return p


def is_valid_phone(raw: str) -> bool:
    """Vietnamese mobile number: 10 digits starting 03/05/07/08/09."""
    return bool(PHONE_RE.match(normalize_phone(raw)))


def validate_checkout(name: str, phone: str, mode: str, address: str, slot: object | None, lang: str = "en") -> dict[str, str]:
    """Return {field: message} for every problem; empty dict means valid."""
    errors: dict[str, str] = {}
    if len(name.strip()) < 2:
        errors["name"] = tr("err_name", lang)
    if not phone.strip():
        errors["phone"] = tr("err_phone_empty", lang)
    elif not is_valid_phone(phone):
        errors["phone"] = tr("err_phone", lang)
    if mode == "delivery" and len(address.strip()) < 10:
        errors["address"] = tr("err_address", lang)
    if mode == "pickup" and not slot:
        errors["slot"] = tr("err_slot", lang)
    return errors
