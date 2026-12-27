import gzip
import json
import unittest
from unittest.mock import patch

from daily_activity import BASELINE, calculate, count_library, events, summarize


class PublicationLedgerTests(unittest.TestCase):
    def setUp(self):
        self.entries = [
            (BASELINE + 5, 'set-1/ids.bin', 'd'),
            (BASELINE + 1, 'set-0/ids.bin', 'b'),
            (BASELINE + 3, 'international-v2.bin', 'c'),
            (BASELINE, 'bombay.bin', 'a'),
            (BASELINE, 'british.bin', 'e'),
            (BASELINE + 3, 'bl-1/rows-0.bin', 'f'),
            (BASELINE + 1, 'frus1.bin', 'g'),
            (BASELINE + 1, 'frus2.bin', 'g'),
        ]
        self.contents = {
            'a': [['title', '', '', 'one']],
            'b': ['one', 'two', 'two'],
            'c': [['X', 'two'], ['Y', 'three']],
            'd': ['one', 'four'],
            'e': [[1, 'BL']],
            'f': [[1, 'renamed'], [2, 'BL']],
            'g': [['d1', 'a diplomatic paper']],
        }
        self.reads = []

    def read(self, entries):
        for t, path, blob in entries:
            self.reads.append(blob)
            yield t, path, self.contents[blob]

    @patch("daily_activity.subprocess.check_output")
    def test_optimized_matches_full_history_and_no_repeats(self, blob):
        blob.side_effect = lambda args: gzip.compress(json.dumps(self.contents[args[-1]]).encode())
        expected = events(self.entries)
        actual, _ = calculate(self.entries, {}, self.read)
        self.assertEqual(actual, expected)
        self.assertEqual(summarize(actual, BASELINE + 10), (2, {'IA': 3, 'BL': 1, 'FRUS': 2}))

    def test_spill_bucket_collision_never_merges_distinct_keys(self):
        rows = self.read(sorted(row for row in self.entries if row[2] in 'abcd'))
        self.assertEqual(count_library(rows, bins=1), [
            (BASELINE, {'IA': 1}), (BASELINE+1, {'IA': 1}),
            (BASELINE+3, {'IA': 1}), (BASELINE+5, {'IA': 1})])

    def test_only_changed_namespaces_recomputed(self):
        counts, hashes = calculate(self.entries, {}, self.read)
        prior = json.loads(json.dumps(dict(batches=counts, fingerprints=hashes)))
        self.reads.clear()
        self.assertEqual(calculate(self.entries[::-1], prior, self.read), (counts, hashes))
        self.assertEqual(self.reads, [])
        # A new ID batch must still compare against the entire IA history.
        self.contents['h'] = ['three', 'four', 'five']
        rows = self.entries + [(BASELINE+12, 'set-2/ids.bin', 'h')]
        added, _ = calculate(rows, prior, self.read)
        self.assertEqual(self.reads, list('abcdh'))
        self.assertEqual(added, counts + [(BASELINE+12, {'IA': 1})])

    def test_modified_results_and_rewritten_history_invalidate_cache(self):
        counts, hashes = calculate(self.entries, {}, self.read)
        prior = json.loads(json.dumps(dict(batches=counts, fingerprints=hashes)))
        prior['batches'][0][1]['BL'] += 1000000
        self.reads.clear()
        self.assertEqual(calculate(self.entries, prior, self.read), (counts, hashes))
        self.assertCountEqual(self.reads, list('efgg'))
        # Removing the earlier publication causes the later copy to count.
        amended = [row for row in self.entries if row[2] != 'a']
        rebuilt, _ = calculate(amended, prior, self.read)
        self.assertEqual(summarize(rebuilt, BASELINE + 10), (1, {'IA': 4, 'BL': 1, 'FRUS': 2}))

    def test_expiry_and_baseline_are_exclusive(self):
        now = BASELINE + 2*86400
        batches = [
            (BASELINE, {'BL': 2000000}),
            (now - 86400, {'IA': 1000000}),
            (now - 86399, {'IA': 3}),
            (now, {'IA': 4}),
            (now + 1, {'IA': 1000000}),
        ]
        self.assertEqual(summarize(batches, now), (2000000, {'IA': 7}))


if __name__ == '__main__':
    unittest.main()
