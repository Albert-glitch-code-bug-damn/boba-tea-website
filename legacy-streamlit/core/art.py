"""Original SVG illustrations for every menu item, built from the `art` block in menu.json."""
from __future__ import annotations

import base64
from functools import lru_cache
from pathlib import Path

from core.menu import items_by_id

STATIC = Path(__file__).resolve().parent.parent / "static"  # served at app/static/ (enableStaticServing)
CUP = "M58,64 L142,64 L133,176 Q132,186 122,186 L78,186 Q68,186 67,176 Z"


def _garnish(kind: str) -> str:
    if kind in ("lemon", "peach", "passion"):
        fill, rim = {"lemon": ("#FFF3A8", "#F2C230"), "peach": ("#FFD3B8", "#F08E6B"),
                     "passion": ("#F7D24A", "#7A4A8C")}[kind]
        seeds = "".join(f'<circle cx="{86 + dx}" cy="{122 + dy}" r="2" fill="#3B2418"/>'
                        for dx, dy in [(-5, -4), (4, -5), (6, 4), (-4, 5), (0, 0)]) if kind == "passion" else (
            '<path d="M86,108 L86,136 M72,122 L100,122 M76,112 L96,132 M96,112 L76,132" stroke="#fff" stroke-width="2" opacity=".8"/>')
        return (f'<circle cx="86" cy="122" r="15" fill="{rim}"/><circle cx="86" cy="122" r="12" fill="{fill}"/>{seeds}'
                f'<circle cx="114" cy="148" r="11" fill="{rim}"/><circle cx="114" cy="148" r="8.5" fill="{fill}"/>')
    if kind in ("strawberry", "berry"):
        out = ""
        for x, y, c in [(84, 120, "#E8394F"), (114, 146, "#E8394F" if kind == "strawberry" else "#4C3B8F"),
                        (96, 160, "#C2185B" if kind == "berry" else "#E8394F")]:
            out += (f'<path d="M{x-9},{y-6} Q{x},{y-12} {x+9},{y-6} Q{x+8},{y+8} {x},{y+12} Q{x-8},{y+8} {x-9},{y-6} Z" fill="{c}"/>'
                    f'<circle cx="{x-3}" cy="{y}" r="1" fill="#FFE9A8"/><circle cx="{x+3}" cy="{y+4}" r="1" fill="#FFE9A8"/>')
        return out
    if kind == "mango":
        return "".join(f'<rect x="{x}" y="{y}" width="15" height="15" rx="4" fill="#FFB524" transform="rotate({r} {x+7} {y+7})"/>'
                       for x, y, r in [(76, 112, 12), (106, 138, -18), (88, 154, 30)])
    if kind == "lychee":
        return "".join(f'<circle cx="{x}" cy="{y}" r="9" fill="#FFF9F2" stroke="#F2C9D6" stroke-width="2"/>'
                       for x, y in [(84, 120), (112, 140), (94, 158)])
    if kind == "leaf":
        return ('<path d="M80,128 Q92,104 112,108 Q104,130 80,128 Z" fill="#5E8C3A"/>'
                '<path d="M80,128 Q96,116 112,108" stroke="#CFE3B0" stroke-width="1.5" fill="none"/>')
    return ""


def drink_svg(art: dict) -> str:
    """A cup with liquid gradient, optional foam layer, stripes, pearls, garnish, ice and lid."""
    top, bottom = art["liquid"]
    parts = [f'<circle cx="100" cy="112" r="90" fill="{art["bg"]}"/>',
             '<ellipse cx="100" cy="190" rx="44" ry="6" fill="#3B2418" opacity=".12"/>',
             f'<line x1="122" y1="8" x2="102" y2="168" stroke="{art["straw"]}" stroke-width="10" stroke-linecap="round"/>',
             f'<g clip-path="url(#cup)"><rect x="50" y="74" width="100" height="120" fill="url(#liq)"/>']
    if art.get("stripes"):
        parts += [f'<path d="M60,{y} Q80,{y+14} 100,{y+2} T140,{y+8}" stroke="{art["stripes"]}" stroke-width="7" fill="none" opacity=".75" stroke-linecap="round"/>'
                  for y in (92, 118, 144)]
    if art.get("ice"):
        parts += [f'<rect x="{x}" y="{y}" width="16" height="16" rx="3" fill="#fff" opacity=".45" transform="rotate({r} {x+8} {y+8})"/>'
                  for x, y, r in [(70, 82, 15), (104, 86, -10), (118, 104, 25)]]
    if art.get("layer"):
        parts.append(f'<path d="M50,64 L150,64 L150,88 Q125,96 100,88 Q75,80 50,90 Z" fill="{art["layer"]}"/>')
    parts.append(_garnish(art.get("garnish", "")))
    if art.get("pearls"):
        for row, (y, xs) in enumerate([(178, range(74, 130, 11)), (168, range(79, 126, 11)), (158, range(84, 120, 11))]):
            for x in xs:
                parts.append(f'<circle cx="{x}" cy="{y}" r="5.2" fill="{art["pearls"]}"/>'
                             f'<circle cx="{x-1.6}" cy="{y-1.8}" r="1.4" fill="#fff" opacity=".45"/>')
    parts.append('</g>')
    parts.append(f'<path d="{CUP}" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/>')
    parts.append('<path d="M68,74 L74,170" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".35"/>')
    if art.get("lid") == "dome":
        parts.append('<path d="M56,64 Q56,30 100,28 Q144,30 144,64 Z" fill="#fff" opacity=".55" stroke="#fff" stroke-width="2"/>')
    parts.append('<rect x="52" y="58" width="96" height="10" rx="5" fill="#fff"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>'
            f'<linearGradient id="liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/>'
            f'<stop offset="1" stop-color="{bottom}"/></linearGradient>'
            f'<clipPath id="cup"><path d="{CUP}"/></clipPath></defs>{"".join(parts)}</svg>')


def topping_svg(art: dict) -> str:
    """A bowl filled with the topping."""
    c, kind = art["color"], art["kind"]
    fill = ""
    if kind in ("pearls", "popping"):
        for y, xs in [(112, range(62, 142, 13)), (100, range(68, 136, 13)), (88, range(80, 124, 13))]:
            for x in xs:
                op = ' opacity=".85"' if kind == "popping" else ""
                fill += (f'<circle cx="{x}" cy="{y}" r="7.5" fill="{c}" stroke="#00000018"{op}/>'
                         f'<circle cx="{x-2.5}" cy="{y-2.5}" r="2" fill="#fff" opacity=".6"/>')
    elif kind == "cubes":
        for x, y, r in [(60, 98, 10), (84, 92, -12), (108, 96, 18), (128, 100, -6), (72, 80, 25), (98, 76, -20), (118, 82, 8)]:
            fill += f'<rect x="{x}" y="{y}" width="20" height="20" rx="4" fill="{c}" stroke="#00000020" transform="rotate({r} {x+10} {y+10})"/>'
    elif kind == "pudding":
        fill = (f'<path d="M70,112 L76,74 Q100,66 124,74 L130,112 Z" fill="{c}"/>'
                '<path d="M76,74 Q100,64 124,74 Q100,84 76,74 Z" fill="#B5651D"/>')
    else:  # foam
        fill = (f'<path d="M58,112 Q52,92 72,88 Q74,66 98,70 Q116,56 128,76 Q150,80 142,112 Z" fill="{c}" stroke="#F0E2C8" stroke-width="2"/>'
                '<path d="M80,96 Q100,84 120,96" stroke="#F0E2C8" stroke-width="3" fill="none"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">'
            f'<circle cx="100" cy="106" r="90" fill="{art["bg"]}"/>{fill}'
            '<ellipse cx="100" cy="166" rx="46" ry="6" fill="#3B2418" opacity=".12"/>'
            '<path d="M44,110 L156,110 Q150,162 100,164 Q50,162 44,110 Z" fill="#FFFDF8" stroke="#EADBC8" stroke-width="2"/>'
            '<path d="M56,124 Q100,134 144,124" stroke="#C0703A" stroke-width="3" fill="none" opacity=".5"/></svg>')


@lru_cache(maxsize=None)
def image_src(item_id: str) -> str:
    """Image URL for an item: the photo static/<id>.jpg|png if present, otherwise an SVG data URI."""
    for ext in ("jpg", "png"):
        if (STATIC / f"{item_id}.{ext}").exists():
            return f"app/static/{item_id}.{ext}"
    item = items_by_id()[item_id]
    svg = topping_svg(item["art"]) if item["category"] == "topping" else drink_svg(item["art"])
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
