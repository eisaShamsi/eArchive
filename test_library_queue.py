import gzip
import json
import unittest
from collections import Counter
from itertools import islice
from unittest.mock import patch

from library_queue import ROOT, iter_library, settle_library


class Fixture:
    def __init__(self, keys, lengths, block=5000):
        self.sources = {k: [k, ''] for k in keys}
        self.parts, self.rows, self.requests = [], {}, []
        self.block = block
        for length in lengths:
            for key in keys:
                self.append(key, length)

    def append(self, key, length):
        name = 'set-' + str(len(self.parts))
        self.parts.append(dict(source=key, name=name, count=length))
        for start in range(0, length, self.block):
            url = ROOT + name + '/r' + str(start // self.block) + '.bin'
            rows = [[f"{name}-{n}", key, "", str(n), ""]
                    for n in range(start, min(length, start + self.block))]
            self.rows[url] = gzip.compress(json.dumps(rows).encode())

    def fetch(self, url, binary=False):
        if not binary:
            assert url == ROOT+'libraries.json'
            return json.dumps({'parts': self.parts})
        self.requests.append(url)
        return self.rows[url]

    def take(self, state, n, coverage=None):
        self.requests.clear()
        with patch('library_queue.Path.read_text', return_value=json.dumps(self.sources)), \
             patch('library_queue.BLOCK', self.block):
            return list(islice(iter_library(self.fetch, coverage, state), n))


class LibraryQueue(unittest.TestCase):
    def test_publication_adds_an_early_turn_without_restarting_rotation(self):
        db = Fixture('abcdefg', [4])
        db.sources['a'].append('newspaper')
        state = {'rotation': {'all': [2, 7]}, 'visits': {'c': 1}}
        for key in ['h', 'i']:
            db.sources[key] = [key, '']
            db.append(key, 2)
        for regular, new in [('c', 'i'), ('d', 'h')]:
            rows = db.take(state, 4, {'a': 20, 'c': 10, 'd': 10})
            self.assertEqual(rows[0][0], regular)
            self.assertIn(new, {r[0] for r in rows})
            self.assertIn('a', {r[0] for r in rows})
            self.assertLessEqual(len(db.requests), 4)

    def test_independent_cursors_cover_even_factors_and_row_tails(self):
        # Source, part and page counts share factors. Sampling with the same
        # clock slot for all three strands entire pages and repeats prefixes.
        db = Fixture('abcdef', [6, 6, 6, 6], block=3)
        db.sources['c'].append('newspaper')
        db.sources['f'].append('magazine')
        state, seen, coverage = {}, set(), Counter()
        for _ in range(6 * 4 * 2 * 3):
            rows = db.take(state, 5, coverage)
            self.assertLessEqual(len(db.requests), 4)
            self.assertTrue({'c', 'f'} & {r[0] for r in rows})
            seen.update(r[1] for r in rows)
            coverage.update(r[0] for r in rows)
            # A workflow starts with only JSON persisted in text-index.
            state = json.loads(json.dumps(state))
        self.assertEqual(seen, {f'set-{i}-{j}' for i in range(24) for j in range(6)})

    def test_added_parts_do_not_starve_earlier_rows(self):
        db = Fixture(['a'], [4, 2], block=2)
        state, seen = {}, set()
        for _ in range(15):
            seen.add(db.take(state, 1)[0][1])
            db.append('a', 2)
        self.assertTrue({'set-0-1', 'set-0-3', 'set-1-1', 'set-2-0'} <= seen)

    def test_fair_first_slot_even_when_only_one_row_is_read(self):
        db = Fixture('abcdef', [3, 3, 3, 3])
        state = {}
        rows = [db.take(state, 1)[0] for _ in range(72)]
        self.assertEqual([row[0] for row in rows], list('abcdef' * 12))
        self.assertEqual(len({row[1] for row in rows}), 72)

    def test_resume_after_budget_deferrals_and_checked_rows(self):
        db = Fixture('ab', [7])
        state = {}
        now = 100 * 86400
        rows = db.take(state, 10)
        # First two rows were known and filtered by the caller. The next
        # two completed (one successful, one temporarily unavailable), the
        # following two were deferred, one later row finished out of order.
        parts = [{'volumes': [rows[2], rows[6]]}]
        checked = {rows[3][1]: now-29*86400, rows[5][1]: now-31*86400}
        settle_library(state, rows[2:], parts, checked, now)
        state = json.loads(json.dumps(state))
        resumed = db.take(state, 2)
        self.assertEqual(set(resumed), set(rows[4:6]))
        settle_library(state, resumed, [{'volumes': resumed}], checked, now)
        self.assertEqual(set(db.take(state, 2)), set(rows[6:8]))

    def test_invalid_or_missing_block_does_not_erase_offset_or_stall_others(self):
        db = Fixture(['a'], [3, 2])
        state = {}
        first = db.take(state, 1)
        self.assertEqual(first[0][1], 'set-0-0')
        self.assertEqual(db.take(state, 1)[0][1], 'set-1-0')
        url = ROOT + 'set-0/r0.bin'
        raw = db.rows.pop(url)
        self.assertEqual(db.take(state, 4), [])
        self.assertEqual(db.take(state, 1)[0][1], 'set-1-1')
        db.rows[url] = gzip.compress(b'[]')
        self.assertEqual(db.take(state, 4), [])
        self.assertEqual(db.take(state, 1)[0][1], 'set-1-0')
        db.rows[url] = raw
        self.assertEqual(db.take(state, 1)[0][1], 'set-0-1')

    def test_old_rows_cannot_override_unknown_paths(self):
        db = Fixture(['a'], [3])
        db.parts.extend([dict(name='../set-0', source='a', count=5),
                         dict(name='set-8', source='unknown', count=5)])
        self.assertEqual(len(db.take({}, 8)), 3)
        self.assertEqual(db.requests, [ROOT+'set-0/r0.bin'])
