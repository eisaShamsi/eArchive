"""Offline regression tests for reading public IA scans."""
from collections import Counter
from contextlib import chdir
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from update_text import download, pending_downloads, press_rotation, run, unpack


class PublicOcr(unittest.TestCase):
    def retrieve(self, name, private=False, restricted=False):
        meta = {'metadata': {'access-restricted-item': restricted},
                'files': [{'name': name, 'private': private, 'size': '3'}]}
        with patch('update_text.fetch', side_effect=[json.dumps(meta), b'xml']) as fetch:
            result = download('test-scan', False)
            return result, fetch

    def test_punctuation(self):
        result, fetch = self.retrieve('Bombay (1884), Vol. 1_djvu.xml')
        self.assertEqual(result, b'xml')
        fetch.assert_called_with('https://archive.org/download/test-scan/'
                                 'Bombay%20%281884%29%2C%20Vol.%201_djvu.xml', binary=True)

    def test_skip_invalid_or_restricted(self):
        for name in ('../test_djvu.xml', 'test\\path_djvu.xml', 'test\n_djvu.xml'):
            self.assertIsNone(self.retrieve(name)[0])
        for options in ({'private': True}, {'restricted': 'True'}):
            result, fetch = self.retrieve('test_djvu.xml', **options)
            self.assertIsNone(result)
            self.assertEqual(fetch.call_count, 1)


class PressRotation(unittest.TestCase):
    def test_reserve_slots_across_countries_without_losing_books(self):
        config = {"a": ["Daily", "DE", "newspaper"],
                  "b": ["Weekly", "DE", "magazine"],
                  "c": ["Monthly", "GH", "magazine"],
                  "d": ["Paper", "LK", "newspaper"],
                  "e": ["Library", "ZA"]}
        queue = [(s, i, "Title", 1900) for i, s in enumerate("eeeeeeeeaabcd")]
        ordered = press_rotation(queue, config, Counter(a=4, d=2), slots=3)
        self.assertEqual([row[0] for row in ordered[:9:3]], ["c", "d", "a"])
        self.assertCountEqual(queue, ordered)
        self.assertEqual(press_rotation(queue[:3], config, Counter()), queue[:3])


class OnlineBatches(unittest.TestCase):
    def test_international_window_is_bounded_and_rate_limited(self):
        # Model submission times independently of host CPU speed.
        now = 0
        starts = []

        def wait(seconds):
            nonlocal now
            now += seconds

        def submit(fn, key, diplomatic):
            starts.append(now)
            return key

        rows = [('paper', str(i), 'Issue', 1912) for i in range(8)]
        with patch('update_text.time') as clock, patch('update_text.ThreadPoolExecutor') as pool:
            clock.monotonic.side_effect = lambda: now
            clock.sleep.side_effect = wait
            pool.return_value.__enter__.return_value.submit.side_effect = submit
            jobs = pending_downloads(rows, None, 'international', deadline=9)
            self.assertEqual(next(jobs), (rows[0], '0'))
            pool.assert_called_once_with(max_workers=3)
            self.assertEqual(starts, [1, 2, 3])
            wait(3)  # Parsing took longer than the request interval.
            self.assertEqual(list(jobs), [(r, r[1]) for r in rows[1:6]])
            self.assertEqual(starts, [1, 2, 3, 6, 7, 8])

    def test_real_postings_for_expanded_and_shared_batches(self):
        xml = b'<BODY><OBJECT/><OBJECT><WORD>Orchard</WORD></OBJECT></BODY>'

        def rows(source, count):
            return [(source, source+str(i), 'Volume', 1912) for i in range(count)]

        for bombay, expected in ((0, 144), (1, 24)):
            with self.subTest(bombay=bombay), TemporaryDirectory() as tmp, chdir(tmp):
                Path('collections.json').write_text(json.dumps({'paper': ['Daily', 'NZ', 'newspaper']}))
                Path('local-ocr.json').write_text(json.dumps({'parts': [{'volumes': rows('book', 1)}]}))
                queue = rows('book', 150) + rows('paper', 48)
                library = rows('book', 2) + rows('library', 48)  # Includes duplicate IDs.
                with patch('update_text.candidates', return_value=rows('bombay', bombay)), \
                     patch('update_text.international', return_value=queue), \
                     patch('update_text.library_candidates', return_value=library), \
                     patch('update_text.download', return_value=xml), \
                     patch('update_text.time.sleep'), patch('update_text.print'):
                    run(Path('.'), Path('.'), include_libraries=True)
                parts = json.loads(Path('text.json').read_text())['parts']
                self.assertEqual(len(parts), 1+bombay)
                part = parts[-1]
                vols = part['volumes']
                self.assertEqual(Counter(v[0] for v in vols), {
                    'paper': expected//4, 'library': expected//4, 'book': expected//2})
                self.assertEqual(len({v[1] for v in vols}), expected)
                self.assertNotIn('book0', [v[1] for v in vols])
                bucket = sum(map(ord, 'orchard')) % part['shards']
                index = unpack(Path(part['name']) / f'{bucket}.bin')
                self.assertEqual(index['orchard'], [[i, [1]] for i in range(expected)])

    def test_resume_with_pending_and_unavailable_volumes(self):
        rows = [('paper', key, 'Issue', 1890) for key in ('missing', 'later', 'ready')]

        def retrieve(key, diplomatic):
            if key == 'later':
                raise OSError('Temporary failure')
            if key == 'ready':
                return b'<BODY><OBJECT><WORD>Festival</WORD></OBJECT></BODY>'
            return None

        with TemporaryDirectory() as tmp, patch('update_text.time.sleep'), \
             patch('update_text.candidates', return_value=[]), \
             patch('update_text.international', return_value=rows), \
             patch('update_text.download', side_effect=retrieve) as download, \
             patch('update_text.print'):
            out = Path(tmp)
            run(out, out)
            manifest = json.loads((out/'text.json').read_text())
            self.assertEqual(manifest['parts'][0]['volumes'][0][1], 'ready')
            self.assertEqual(set(manifest['checked']), {'missing', 'later'})
            self.assertGreater(manifest['checked']['missing'], manifest['checked']['later'])
            download.reset_mock()
            run(out, out)
            download.assert_not_called()
            self.assertEqual(json.loads((out/'text.json').read_text()), manifest)
