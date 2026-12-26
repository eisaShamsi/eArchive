import gzip
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from audit_day import BASELINE
from daily_activity import events
from update_libraries import advance, budget, service_ad


class LibraryBatches(unittest.TestCase):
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
        self.assertEqual(budget(data, BASELINE+1), 12)
        self.assertEqual(budget(data, BASELINE+2), 6)
        self.assertEqual(budget(data, BASELINE+3), 2)
        self.assertEqual(budget(data, BASELINE+86402), 12)
