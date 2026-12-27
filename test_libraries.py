import gzip
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from audit_day import BASELINE
from daily_activity import events
from update_libraries import SOURCES, advance, budget, new_to_libraries, run, service_ad


class LibraryBatches(unittest.TestCase):
    @patch("update_libraries.SOURCES", dict.fromkeys("abcde"))
    @patch("update_libraries.SIZE", 2)
    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_onboard_new_collections_and_deduplicate_before_sizing_regular_turn(self, page, _):
        def row(key):
            return {"identifier": key, "title": "Public issue"}
        page.side_effect = [
            ([row("old")], "resume", 20),
            ([row("one"), row("old")], "more-b", 30),
            ([row("one"), row("two")], "more-c", 30),
            ([row("a1"), row("a2")], "p2", 19),
            ([row("a3"), row("a4")], "p3", 17),
            ([row("a5"), row("a6")], "p4", 15),
        ]
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            state = {"parts": [], "sources": {}, "turn": 9, "nextSource": "a"}
            advance(out, state, "a", 1)
            (out/"libraries.json").write_text(json.dumps(state))
            self.assertEqual(run(out, 4), 10)
            state = json.loads((out/"libraries.json").read_text())
            self.assertEqual([c.args for c in page.call_args_list[1:]],
                             [("b", ""), ("c", ""), ("a", "resume"), ("a", "p2"), ("a", "p3")])
            self.assertEqual(new_to_libraries(out, state["parts"], 1), 8)
            self.assertEqual(state["sources"]["b"]["cursor"], "more-b")
            self.assertEqual(state["nextSource"], "b")

    @patch("update_libraries.SOURCES", dict.fromkeys("abcd"))
    @patch("update_libraries.SIZE", 1)
    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_failed_new_collection_does_not_block_the_next_one(self, page, _):
        row = lambda n: [{"identifier": n, "title": "Muscat"}]
        page.side_effect = [OSError(), (row("a1"), "after", 10), (row("a2"), "again", 9),
                            (row("c1"), "", 1), (row("b1"), "", 1)]
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            (out/"libraries.json").write_text(json.dumps(
                {"parts": [], "sources": {"a": {}}, "turn": 0}))
            self.assertEqual(run(out, 2), 2)
            self.assertEqual(run(out, 2), 2)
            self.assertEqual([c.args[0] for c in page.call_args_list], list("baacb"))

    def test_collection_identifiers_and_press_formats(self):
        # Smithsonian already exists in both historical indexes.
        overlaps = SOURCES.keys() & json.loads(Path("collections.json").read_text()).keys()
        self.assertFalse(overlaps - {"smithsonian"})
        self.assertEqual(len(SOURCES), len({row[0] for row in SOURCES.values()}))
        for key, (name, country, *formats) in SOURCES.items():
            self.assertRegex(key, r"^[A-Za-z0-9_.-]+$")
            self.assertTrue(name.strip())
            self.assertRegex(country, r"^([A-Z]{2})?$")
            self.assertIn(formats, [[], ["newspaper"], ["magazine"]])
        self.assertEqual(SOURCES["arubanewspapers"][1:], ["AW", "newspaper"])
        self.assertEqual(SOURCES["aruba-revista"][1:], ["AW", "magazine"])

    def test_service_ad_requires_both_service_and_phone(self):
        self.assertTrue(service_ad("شركة تنظيف في الشارقة 0500000000"))
        self.assertFalse(service_ad("دليل تأسيس شركة تنظيف"))
        self.assertFalse(service_ad("تاريخ الشارقة 0500000000"))

    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_resume_and_unique_rows(self, page, _):
        state = {"parts": [], "sources": {}}
        one = {"identifier": "one", "title": "عُمان"}
        two = {"identifier": "two", "title": "Dubai"}
        page.side_effect = [([one, one], "after", 2), OSError(), ([one, two], "", 1)]
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            self.assertEqual(advance(out, state, "toronto", 2), 1)
            self.assertEqual(advance(out, state, "toronto", 2), 1)
            page.assert_called_with("toronto", "after")
            info = state["sources"]["toronto"]
            self.assertTrue(info["done"])
            self.assertEqual(info["count"], 2)
            self.assertEqual(info["total"], 2)
            with gzip.open(out/"set-1"/"ids.bin") as f:
                self.assertEqual(json.load(f), ["two"])

    @patch("daily_activity.subprocess.check_output")
    def test_overlaps_with_bombay_and_other_libraries(self, read):
        read.side_effect = [gzip.compress(json.dumps(r).encode()) for r in
                            [[["title", "", "", "one"]], ["one", "two"], ["two", "three"]]]
        self.assertEqual(events([(1, "bombay.bin", "a"), (2, "set-0/ids.bin", "b"),
                                 (3, "set-1/ids.bin", "c")]),
                         [(1, {"IA": 1}), (2, {"IA": 1}), (3, {"IA": 1})])

    def test_opening_balance_and_expiry(self):
        data = {"batches": [(BASELINE, {"IA": 2000000}), (BASELINE+1, {"BL": 1500000}),
                            (BASELINE+2, {"IA": 1200000}), (BASELINE+3, {"IA": 200000})]}
        self.assertEqual(budget(data, BASELINE+1), 16)
        self.assertEqual(budget(data, BASELINE+2), 8)
        self.assertEqual(budget(data, BASELINE+3), 8)
        self.assertEqual(budget(data, BASELINE+86402), 16)

    def test_expiring_burst_and_future_events(self):
        now = BASELINE + 2 * 86400
        data = {"batches": [(now-18*3600, {"IA": 1500000}),
                            (now+1, {"IA": 3000000})]}
        self.assertEqual(budget(data, now), 16)
        data["batches"][0] = (now-60, {"IA": 1500000})
        self.assertEqual(budget(data, now), 8)

    def test_prepare_for_two_hour_expiry_before_coverage_drops(self):
        now = BASELINE + 2 * 86400
        data = {"batches": [(now-23*3600, {"IA": 350000}), (now-3600, {"IA": 950000})]}
        self.assertEqual(budget(data, now), 12)

    @patch("update_libraries.SOURCES", {"a": [], "b": [], "c": [], "d": []})
    @patch("update_libraries.SIZE", 2)
    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_spend_remaining_capacity_on_second_source(self, page, _):
        row = lambda n: {"identifier": str(n), "title": "Muscat"}
        page.side_effect = [([row(1), row(2)], "", 2),
                            ([row(1), row(2)], "", 2),
                            ([row(3)], "next", 5)]
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            self.assertEqual(run(out, 1), 2)
            self.assertEqual(run(out, 1), 3)
            state = json.loads((out / "libraries.json").read_text())
            self.assertEqual(state["turn"], 3)
            self.assertEqual(state["sources"]["c"]["cursor"], "next")
            self.assertEqual([p["source"] for p in state["parts"]], ["a", "b", "c"])

    @patch("update_libraries.SOURCES", {"a": [], "b": [], "c": [], "d": []})
    @patch("update_libraries.SIZE", 2)
    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_overlap_and_small_libraries_reach_fourth(self, page, _):
        def batch(key):
            return ([{"identifier": key, "title": "Sharjah"}], "", 1)
        page.side_effect = [batch("same"), batch("same"), batch("new"), batch("more")]
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            self.assertEqual(run(out, 3), 4)
            state = json.loads((out/"libraries.json").read_text())
            self.assertEqual([p["source"] for p in state["parts"]], ["a", "b", "c", "d"])
            self.assertEqual(state["turn"], 4)
            self.assertEqual(page.call_count, 4)
            ids = set()
            for part in state["parts"]:
                with gzip.open(out/part["name"]/"ids.bin") as f:
                    ids.update(json.load(f))
            self.assertEqual(ids, {"same", "new", "more"})

    @patch("update_libraries.SOURCES", {str(i): [] for i in range(10)})
    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_page_attempts_include_errors_and_rotation_continues(self, page, _):
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            page.side_effect = [OSError(), ([], "", 0), ([], "", 0), ([], "", 0)]
            self.assertEqual(run(out, 2), 0)
            self.assertEqual(page.call_count, 4)
            self.assertEqual(json.loads((out/"libraries.json").read_text())["turn"], 4)

    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_duplicate_only_page_keeps_progress_after_failure(self, page, _):
        row = {"identifier": "one", "title": "Dubai"}
        page.side_effect = [([row], "next", 3), ([row], "later", 2), OSError()]
        state = {"parts": [], "sources": {}}
        with tempfile.TemporaryDirectory() as root:
            out = Path(root)
            self.assertEqual(advance(out, state, "a", 1), 1)
            self.assertEqual(advance(out, state, "a", 2), 0)
            self.assertEqual(state["sources"]["a"]["cursor"], "later")
            self.assertEqual(len(state["parts"]), 1)

    @patch("update_libraries.time.sleep")
    @patch("update_libraries.page")
    def test_deadline_checkpoints_last_received_page(self, page, _):
        clock = [0]
        def receive(*args):
            clock[0] = 15
            return ([{"identifier": "one", "title": "Sharjah"}], "resume", 7)
        page.side_effect = receive
        state = {"parts": [], "sources": {}}
        with tempfile.TemporaryDirectory() as root, patch(
                "update_libraries.time.monotonic", side_effect=lambda: clock[0]):
            out = Path(root)
            self.assertEqual(advance(out, state, "a", 4, deadline=10), 1)
            self.assertEqual(advance(out, state, "a", 4, deadline=10), 0)
            page.assert_called_once_with("a", "")
            self.assertFalse(state["sources"]["a"]["done"])
            self.assertEqual(state["sources"]["a"]["cursor"], "resume")
            self.assertEqual(state["parts"][0]["count"], 1)
