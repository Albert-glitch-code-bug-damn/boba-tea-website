"""Download openly licensed photos from Wikimedia Commons into static/ and write docs/image-credits.md.

Only CC0, public-domain, CC BY and CC BY-SA files are accepted. Each is center-cropped to a 600x600 JPEG.
Usage: python tools/fetch_images.py            (skips items that already have a photo)
"""
from __future__ import annotations

import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "static"
CREDITS = ROOT / "docs" / "image-credits.json"
UA = {"User-Agent": "PearlieStudentProject/1.0 (university coursework; image download script)"}
OK_LICENSES = re.compile(r"^(CC0|Public domain|PD|CC BY(-SA)? \d)", re.I)

# item id -> Commons search terms (first file with a good license and size wins)
QUERIES = {
    "classic-pearl-milk-tea": "bubble tea glass",
    "brown-sugar-tiger": "boba milk tea",
    "taro-cloud-milk-tea": "taro milk tea",
    "uji-matcha-latte": "iced matcha latte",
    "jasmine-green-milk-tea": "pearl milk tea",
    "oolong-cheese-foam": "cheese tea",
    "thai-milk-tea": "thai iced tea",
    "white-peach-oolong": "peach iced tea",
    "passion-fruit-green-tea": "passion fruit juice glass",
    "strawberry-jasmine": "strawberry juice glass",
    "lychee-rose-tea": "lychee tea",
    "mango-pomelo-tea": "mango pomelo sago",
    "honey-lemon-black-tea": "lemon tea glass",
    "mango-sunrise-smoothie": "mango smoothie",
    "strawberry-yogurt-smoothie": "strawberry smoothie",
    "avocado-smoothie": "avocado smoothie",
    "coconut-pandan-slush": "pandan drink",
    "mixed-berry-yogurt": "blueberry smoothie",
    "black-pearls": "tapioca pearls",
    "crystal-pearls": "tapioca dessert",
    "egg-pudding": "custard pudding",
    "lychee-jelly": "coconut jelly nata de coco",
    "grass-jelly": "grass jelly dessert",
    "cream-cheese-foam": "whipped cream",
    "popping-boba": "popping boba",
    "aloe-vera": "aloe vera jelly",
}


def api(params: dict) -> dict:
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params | {"format": "json"})
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.load(r)


def strip_html(s: str) -> str:
    return re.sub(r"<[^>]+>", "", s or "").strip()


def candidates(query: str) -> list[dict]:
    data = api({"action": "query", "generator": "search", "gsrsearch": f"filetype:bitmap {query}", "gsrnamespace": 6,
                "gsrlimit": 12, "prop": "imageinfo", "iiprop": "url|extmetadata|size", "iiurlwidth": 700})
    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
    out = []
    for p in pages:
        ii = (p.get("imageinfo") or [{}])[0]
        meta = ii.get("extmetadata", {})
        lic = meta.get("LicenseShortName", {}).get("value", "")
        w, h = ii.get("width", 0), ii.get("height", 0)
        if OK_LICENSES.match(lic) and min(w, h) >= 500 and 0.5 <= w / max(h, 1) <= 2:
            out.append({"title": p["title"], "thumb": ii["thumburl"], "page": ii["descriptionurl"], "license": lic,
                        "author": strip_html(meta.get("Artist", {}).get("value", "Unknown"))[:120]})
    return out


def save_square(url: str, dest: Path) -> None:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        img = Image.open(io.BytesIO(r.read())).convert("RGB")
    side = min(img.size)
    left, top = (img.width - side) // 2, (img.height - side) // 2
    img.crop((left, top, left + side, top + side)).resize((600, 600), Image.LANCZOS).save(dest, "JPEG", quality=84)


def main(only: list[str]) -> None:
    ASSETS.mkdir(exist_ok=True)
    credits = json.loads(CREDITS.read_text(encoding="utf-8")) if CREDITS.exists() else {}
    skip = json.loads((ROOT / "tools" / "skip.json").read_text(encoding="utf-8")) if (ROOT / "tools" / "skip.json").exists() else {}
    for item, query in QUERIES.items():
        if only and item not in only:
            continue
        dest = ASSETS / f"{item}.jpg"
        if dest.exists() and not only:
            continue
        try:
            cands = [c for c in candidates(query) if c["title"] not in skip.get(item, [])]
            if not cands:
                print(f"NONE  {item}  ({query})")
                continue
            save_square(cands[0]["thumb"], dest)
            credits[item] = cands[0]
            print(f"OK    {item}  <- {cands[0]['title']} [{cands[0]['license']}]")
        except Exception as e:  # keep going; the SVG art is the fallback
            print(f"FAIL  {item}: {e}")
        time.sleep(1)
    CREDITS.write_text(json.dumps(credits, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
