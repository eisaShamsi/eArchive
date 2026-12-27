"""Run with python3 -m unittest test_pilot_index using only the packaged index."""
import gzip
import hashlib
import json
import unittest
from collections import Counter
from itertools import accumulate

import pilot_index as pilot


class BuilderTests(unittest.TestCase):
    def test_dense_ids_and_page_numbers(self):
        parts = [({"name":"part-local", "volumes":[
            ["s", "one", "Book I", 1910, 3],
            ["s", "one", "Duplicate catalogue record", 1910, 3],
            ["s", "pdf", "PDF file", 1910, 1, "test.pdf"],
        ]}, [{f"abc{i}":[[0,[0,2]], [1,[0,2]], [2,[0]]] for i in range(12)}])]
        md, lengths, words = pilot.add(parts, {"s": ["Library", "GB"]})
        docs, data, ids = pilot.choose(md, lengths, 2)
        self.assertEqual([v["id"] for v in docs], ["one"])
        self.assertEqual(data["positions"], [0,2])
        self.assertEqual(data["lengths"], [12,12])
        self.assertEqual(pilot.encode(words["abc0"], ids), [0,1])
        with self.assertRaises(ValueError):
            pilot.choose(md, lengths, 3)

    def test_invalid_position(self):
        for hits in [[-1], [2], [1,1]]:
            part = {"name":"part-local", "volumes":[["s","one","Title","",2]]}
            with self.assertRaises(ValueError):
                pilot.add([(part, [{"abc":[[0,hits]]}])], {"s":["Library","GB"]})


class SampleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = json.loads((pilot.DEST / "manifest.json").read_bytes())
        cls.volumes = {v["id"]: v for v in cls.meta["volumes"]}
        cls.pages = json.loads(gzip.decompress((pilot.DEST / "pages.bin").read_bytes()))

    def test_source_and_coverage(self):
        self.assertEqual(len(self.meta["volumes"]), len(self.volumes))
        cursor = 0
        counts = Counter()
        for key, v in self.volumes.items():
            self.assertEqual(cursor, v["base"])
            self.assertEqual(v["url"], "https://archive.org/details/" + key)
            self.assertTrue(v["source"] and v["title"] and v["repository"])
            self.assertIn(v["type"], {"records","book","newspaper","magazine","report","manuscript"})
            self.assertRegex(v["country"], r"^(?:[A-Z]{2})?$")
            selected = self.pages["positions"][cursor:cursor + v["count"]]
            self.assertEqual(selected, sorted(set(selected)))
            self.assertGreaterEqual(selected[0], 0)
            self.assertLess(selected[-1], v["images"])
            cursor += v["count"]
            counts[v["type"]] += v["count"]
        self.assertEqual(cursor, 100000)
        self.assertEqual(cursor, self.meta["pages"])
        self.assertEqual(counts, self.meta["pageTypes"])
        for k in ["lengths", "positions"]:
            self.assertEqual(len(self.pages[k]), cursor)
        self.assertGreaterEqual(min(self.pages["lengths"]), pilot.MIN_TERMS)
        self.assertEqual(sum(self.pages["lengths"]), self.meta["postings"])

    def test_release_integrity(self):
        # Catch any stale or missing partition, including for terms outside
        # the regression questions. Hash uncompressed bytes to ignore OS and
        # zlib metadata differences across rebuilds.
        meta = dict(self.meta)
        version = meta.pop("version")
        digest = hashlib.sha256(pilot.raw(self.pages))
        for i in range(meta["shards"]):
            payload = (pilot.DEST / f"{i}.bin").read_bytes()
            digest.update(gzip.decompress(payload))
        digest.update(pilot.raw(meta))
        self.assertEqual(version, "1-" + digest.hexdigest()[:16])

    def test_source_anchors(self):
        # These are independently inspectable original scan numbers, zero-based.
        for key, offset, terms in [
            ("NPCM19320226", 8, "stamboul beyrouth"),
            ("b21963599", 84, "avicenna"),
            ("ddd_010256635_mpeg21", 2, "constantinople"),
            ("10331.-e-17616-history-of-nepal", 5, "kathmandu"),
            ("1974-02-vietnam-courier", 4, "hanoi"),
            ("20211113_20211113_1126", 752, "جزيرة العرب"),
        ]:
            with self.subTest(volume=key):
                v = self.volumes[key]
                p = self.pages["positions"].index(offset, v["base"], v["base"] + v["count"])
                for word in terms.split():
                    block = pilot.DEST / f"{pilot.shard(word)}.bin"
                    deltas = json.loads(gzip.decompress(block.read_bytes()))[word]
                    self.assertIn(p, accumulate(deltas))


if __name__ == "__main__":
    unittest.main()
