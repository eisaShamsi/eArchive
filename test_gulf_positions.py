"""Offline integrity, rights and word alignment checks for the QDL supplement."""
from pathlib import Path
import json
import unittest

import build_gulf_positions as builder


class GulfScans(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pages = {p["url"]: (f["reference"], p)
                     for f in json.loads(Path("gulf-pages.json").read_text())
                     if f["source"] == "qdl" for p in f["pages"]}
        cls.manifest = json.loads((builder.DEST / "manifest.json").read_text())
        cls.layouts = {entry["url"]: json.loads((Path("public") / entry["data"]).read_text())
                       for entry in cls.manifest["pages"]}

    def test_coverage_and_rights(self):
        self.assertEqual(set(self.pages), set(self.layouts))
        self.assertEqual(len(self.manifest["pages"]), len(self.pages))
        total = 0
        for entry in self.manifest["pages"]:
            url = entry["url"]
            reference, page = self.pages[url]
            self.assertEqual((entry["reference"], entry["page"], entry["folio"]),
                             (reference, page["page"], page["folio"]))
            self.assertTrue(entry["sourceImage"].startswith("https://iiif.qdl.qa/iiif/images/"))
            self.assertTrue(entry["data"].startswith(builder.PREFIX))
            lines = self.layouts[url]["lines"]
            total += sum(map(len, lines))
            image = builder.DEST / (url.rsplit("/", 1)[1] + ".jpg")
            if "quote" in page:
                self.assertTrue(entry["partial"])
                self.assertFalse(image.exists())
                self.assertEqual(entry["image"], entry["sourceImage"])
                self.assertEqual(" ".join(w[0] for line in lines for w in line), page["quote"])
            else:
                self.assertEqual(builder.LICENSE, entry["license"])
                self.assertEqual(image, Path("public") / entry["image"])
                self.assertTrue(image.read_bytes().startswith(b"\xff\xd8"))
        self.assertEqual(total, self.manifest["words"])

    def test_rectangles(self):
        for layout in self.layouts.values():
            self.assertEqual(layout["w"], 1600)
            self.assertTrue(layout["lines"])
            for line in layout["lines"]:
                for word, x, y, w, h in line:
                    self.assertTrue(word)
                    self.assertTrue(0 <= x < x + w <= layout["w"])
                    self.assertTrue(0 <= y < y + h <= layout["h"])

    def test_two_occurrences_and_distinct_spelling(self):
        by_folio = {item["folio"]: self.layouts[item["url"]]["lines"]
                    for item in self.manifest["pages"]}
        occurrences = []
        for line in by_folio["69r"]:
            for i, word in enumerate(line):
                if [w[0] for w in line[i:i + 3]] == ["Khaur", "al", "Madfaq"]:
                    occurrences.append(word[1:3])
        self.assertEqual(occurrences, [[931, 509], [770, 1110]])
        self.assertTrue(any("Khaur el Madfaq" in " ".join(w[0] for w in line)
                            for line in by_folio["64r"]))

    def test_ineligible_scans(self):
        self.assertTrue(builder.covers("69r", "front, 62r:84v, 96r"))
        self.assertFalse(builder.covers("69v", "front, 62r:69r, 96r"))
        self.assertFalse(builder.covers("69r", "62v, 69v:84r"))
        with self.assertRaises(ValueError):
            builder.excerpt_only({"lines": [[["one"]], [["two"]]]}, "one two")
        with self.assertRaises(ValueError):
            builder.parse_tsv("level\tleft\ttop\twidth\theight\ttext\n1\t0\t0\t1\t2\t", (2, 2))


if __name__ == "__main__":
    unittest.main()
