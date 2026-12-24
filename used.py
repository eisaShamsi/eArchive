"""Collect available, graded secondhand books from public product feeds."""
import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

sources = {
    "Bookends": ["https://bookends.ae/collections/arabic-collection-arabic-books-arabic-story-books",
                 "https://bookends.ae"],
    "World of Books": ["https://www.worldofbooks.com/en-gb"],
}
grades = {"GOOD": "جيدة", "VERY_GOOD": "جيدة جدًا", "LIKE_NEW": "كالجديدة",
          "ACCEPTABLE": "مقبولة", "WELL_READ": "كثيرة الاستخدام", "FAIR": "متوسطة"}


def isbn(text):
    match = re.search(r'(?<!\d)97[89]\d{10}(?!\d)', text)
    if match:
        n = match.group()
        if sum(int(v)*(1 if i%2==0 else 3) for i,v in enumerate(n)) % 10 == 0:
            return n
    return ""


def parse(source, product):
    handle = product["handle"]
    tags = product["tags"]
    for v in product["variants"]:
        if not v["available"] or not 0 < float(v["price"]) < 100000:
            continue
        if source == "Bookends":
            grade = next((s[10:].upper().replace(" ", "_") for s in tags if s.startswith("Quality - ")), "")
            code = isbn(product["body_html"].split("ISBN:")[-1][:20])
            author = product["vendor"]
            currency = "AED"
            url = "https://bookends.ae/products/" + handle
        else:
            if "TYPE|book" not in tags or v["option1"] != "GB":
                continue
            grade = v["option2"]
            code = isbn(handle)
            author = handle.split("-book-",1)[1].rsplit("-",1)[0].replace("-"," ").title() if "-book-" in handle else ""
            currency = "GBP"
            url = "https://www.worldofbooks.com/en-gb/products/" + handle + "?variant=" + str(v["id"])
        if grade not in grades:
            continue
        yield dict(title=product["title"], author=author, code=code, source=source,
                   cover=next((im["src"] for im in product["images"]), ""),
                   price=float(v["price"]), url=url, currency=currency,
                   condition="used", grade=grades[grade],
                   checked=datetime.now(timezone.utc).isoformat())


def refresh():
    path = Path("used.json")
    old = json.loads(path.read_text()) if path.exists() else []
    results = {}
    for source, bases in sources.items():
        rows = {}
        for base in bases:
            for page in [1, 2]:
                try:
                    time.sleep(1)
                    data = subprocess.check_output(["curl","-fsSL","--proto","=https","--max-time","25",
                                                    f"{base}/products.json?limit=250&page={page}"])
                    products = json.loads(data)["products"]
                    for product in products:
                        for row in parse(source, product):
                            rows[row["url"]] = row
                    if len(products)<250:
                        break
                except (ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
                    print(source, page, type(error).__name__)
                    break
        print(source, len(rows))
        if not rows:
            rows = {r["url"]:{**r,"failed":True} for r in old if r["source"]==source}
        results.update(rows)
    if results:
        path.write_text(json.dumps(list(results.values()), ensure_ascii=False, separators=(",",":")))
    else:
        raise RuntimeError("No inventory")

if __name__ == "__main__":
    refresh()
