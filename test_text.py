"""Offline regression tests for reading public IA scans."""
from collections import Counter
import gzip
from contextlib import chdir
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from threading import Event, Lock
import time
from publish_index import publish
from update_catalogues import fetch as fetch_source
from update_text import (read_scan, Issue, download, pending_downloads, press_rotation, run, unpack,
                         DownloadWindow, Deferred, IA_WORKERS, library_candidates)


class IndexPublication(unittest.TestCase):
    # Never run Git in these tests, including on the failure paths.
    def test_interrupted_upload_retries_same_branch_without_force(self):
        for branch in ('text-index', 'layout-index'):
            failed = subprocess.CompletedProcess([], 1, 'error: RPC failed; HTTP 408 curl 22')
            accepted = subprocess.CompletedProcess([], 0, 'Everything up-to-date')
            with patch('publish_index.subprocess.run', side_effect=[failed, accepted]) as run, \
                    patch('publish_index.time.sleep') as sleep, patch('publish_index.print'):
                publish(branch)
            self.assertEqual([c.args[0] for c in run.call_args_list],
                             [['git', 'push', 'origin', 'HEAD:refs/heads/' + branch]] * 2)
            sleep.assert_called_once_with(10)

    def test_bounded_publication_retries_and_rejections(self):
        for message, attempts in [('returned error: 502', 3), ('Connection reset by peer', 3),
                                  ('HTTP 403', 1), ('[rejected] non-fast-forward', 1),
                                  ('[remote rejected] HTTP 503', 1), ('unknown error', 1)]:
            failure = subprocess.CompletedProcess([], 1, message)
            with patch('publish_index.subprocess.run', return_value=failure) as run, \
                    patch('publish_index.time.sleep') as sleep, patch('publish_index.print'):
                with self.assertRaises(subprocess.CalledProcessError):
                    publish('layout-index')
                self.assertEqual(run.call_count, attempts)
                self.assertEqual(sleep.call_count, attempts - 1)
        with patch('publish_index.subprocess.run') as run, self.assertRaises(ValueError):
            publish('main')
        run.assert_not_called()


class PublicOcr(unittest.TestCase):
    def retrieve(self, name, private=False, restricted=False):
        meta = {'metadata': {'access-restricted-item': restricted},
                'files': [{'name': name, 'private': private, 'size': '3'}]}
        with patch('update_text.fetch', side_effect=[json.dumps(meta), b'xml']) as fetch:
            result = download('test-scan', False)
            return result, fetch

    def test_interrupted_transfers_use_a_seekable_destination_and_clean_up(self):
        paths = []
        def transfer(args, *, check, timeout):
            self.assertTrue(check)
            self.assertEqual(timeout, 95)
            path = Path(args[args.index('--output')+1])
            paths.append(path)
            path.write_bytes(b'partial')
            if len(paths) == 1:
                raise subprocess.TimeoutExpired(args, timeout)
            path.write_bytes(b'complete')
        with patch('update_catalogues.subprocess.run', side_effect=transfer):
            with self.assertRaises(subprocess.TimeoutExpired):
                fetch_source('https://archive.org/download/item/book', binary=True, transfer_timeout=95)
            self.assertFalse(paths[0].exists())
            self.assertEqual(fetch_source('https://archive.org/download/item/book',
                                          binary=True, transfer_timeout=95), b'complete')
        self.assertNotEqual(*paths)
        self.assertFalse(paths[1].exists())

    def test_bound_slow_downloads_and_leave_cutoffs_eligible(self):
        window = DownloadWindow(100, 50)
        with patch('update_text.time.monotonic', return_value=90), \
             patch('update_text.fetch', return_value=b'ok') as fetch:
            self.assertEqual(read_scan('scan', window, binary=True), b'ok')
            fetch.assert_called_once_with('scan', transfer_timeout=30, binary=True)
        with patch('update_text.fetch', side_effect=subprocess.TimeoutExpired('curl', 95)):
            with patch('update_text.time.monotonic', return_value=99):
                with self.assertRaises(subprocess.TimeoutExpired):
                    read_scan('scan', window)
            with patch('update_text.time.monotonic', side_effect=[95, 110]):
                with self.assertRaises(Deferred):
                    read_scan('scan', window)

    def test_select_public_issue_only_for_new_or_pinned_scan(self):
        files = [{'name': name + '_djvu.xml', 'size': '3'} for name in ('other', 'May 01')]
        files.append({'name': 'May 01_jp2.zip', 'filecount': '4'})
        meta = json.dumps({'metadata': {'identifier': 'item'}, 'files': files})
        window = DownloadWindow(float('inf'), 12)
        with patch('ia_edition._default_name', return_value='May 01_0000.jpg') as head, \
             patch('update_text.fetch', side_effect=[meta, meta, b'xml', meta, b'xml']) as get:
            self.assertIsNone(download('item', False, window=window))
            head.assert_not_called()
            for window.select_issue in (True, False):
                if not window.select_issue:
                    window.editions = {'item': ['May 01', 'digest']}
                self.assertEqual(download('item', False, window=window), Issue(b'xml', 'May 01', 4))
                get.assert_called_with('https://archive.org/download/item/May%2001_djvu.xml',
                                       transfer_timeout=95, binary=True)
        self.assertEqual(window.remaining, 6)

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


    def test_never_index_restricted_or_ambiguous_edition(self):
        xml = {'name': 'public_djvu.xml', 'size': '3'}
        for meta, files in [
            ({'collection': ['printdisabled']}, [xml]),
            ({'is_dark': True}, [xml]),
            ({'identifier': 'other-scan'}, [xml]),
            ({}, [xml, dict(xml, private=True)]),
            ({}, [xml, dict(xml, name='second_djvu.xml')]),
            ({}, [dict(xml, format='Encrypted XML')]),
        ]:
            with patch('update_text.fetch', return_value=json.dumps(
                    {'metadata': meta, 'files': files})) as fetch:
                if 'identifier' in meta:
                    with self.assertRaisesRegex(ValueError, 'Mismatched IA item'):
                        download('public', False)
                else:
                    self.assertIsNone(download('public', False))
                fetch.assert_called_once()


class LibraryRotation(unittest.TestCase):
    def test_mix_press_rotation_and_thin_coverage(self):
        with TemporaryDirectory() as tmp, chdir(tmp):
            keys = ['old', 'next', 'more', 'thin', 'press']
            sources = {key: [key, 'IN'] for key in keys}
            sources['press'].append('newspaper')
            Path('library_sources.json').write_text(json.dumps(sources))
            parts = [dict(source=k, name=f'set-{i}', count=2) for i,k in enumerate(keys)]
            coverage = Counter({key: 7 for key in keys if key != 'thin'})
            def source(url, binary=False):
                if not binary:
                    return json.dumps({'parts': parts})
                return gzip.compress(json.dumps([['id1','','','',''],['id2','','','','']]).encode())
            with patch('update_text.fetch', side_effect=source), patch('update_text.time.time', return_value=0):
                rows = list(library_candidates(coverage))
                self.assertEqual([r[0] for r in rows[:4]], ['old','thin','press','next'])
                self.assertEqual([r[1] for r in rows], ['id1']*4 + ['id2']*4)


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
    def test_keep_four_slots_busy_during_parse_without_exceeding_the_byte_budget(self):
        rows = [('paper', str(i), 'Issue', 1933) for i in range(14)]
        window = DownloadWindow(float('inf'), 10 * (IA_WORKERS + 1))
        started = []
        filled = Event()
        lock = Lock()

        def transfer(key, diplomatic, *, window):
            window.reserve(10)
            with lock:
                started.append(key)
                if len(started) == IA_WORKERS + 1:
                    filled.set()
            return key

        with patch('update_text.time.sleep'), patch('update_text.download', side_effect=transfer):
            jobs = pending_downloads(rows, None, 'international', window.deadline, window.remaining,
                                     window=window, prefetch=True)
            first = next(jobs)
            # The caller is still processing the first completed scan.
            # Only the one vacated slot may be filled before the next yield.
            self.assertTrue(filled.wait(timeout=3))
            self.assertEqual(len(started), IA_WORKERS + 1)
            results = [first, *jobs]
        self.assertCountEqual([row[1] for row, _ in results], started)
        self.assertTrue(all(row[1] == job.result() for row, job in results))
        self.assertEqual(window.remaining, 0)

    def test_stopping_early_only_prefetches_one_additional_scan(self):
        rows = [('paper', str(i), 'Issue', 1933) for i in range(60)]
        with patch('update_text.time.sleep'), patch('update_text.download', return_value=b'xml') as get:
            stream = pending_downloads(rows, None, 'international', float('inf'), 500, prefetch=True)
            next(stream)
            stream.close()
            self.assertLessEqual(get.call_count, IA_WORKERS + 1)

    def test_window_spaces_starts_stops_on_deadline_and_reserves_bytes(self):
        now = 0
        def advance(seconds):
            nonlocal now
            now += seconds

        with patch('update_text.time') as clock:
            clock.monotonic.side_effect = lambda: now
            clock.sleep.side_effect = advance
            w = DownloadWindow(5, 10)
            w.start()
            w.start()
            self.assertEqual(now, 1)
            w.reserve(7)
            with self.assertRaises(Deferred):
                w.reserve(4)
            self.assertEqual(w.remaining, 3)
            advance(3)
            w.start()
            with self.assertRaises(Deferred):
                w.start()
            advance(1)
            with self.assertRaises(Deferred):
                w.reserve(1)

    def test_finish_smaller_issue_before_hung_first_request(self):
        rows = [('paper', str(i), 'Issue', 1912) for i in range(32)]
        release = Event()
        started = []
        lock = Lock()
        def retrieve(key, diplomatic, **options):
            with lock:
                started.append(key)
            if key == '0':
                self.assertTrue(release.wait(timeout=4))
            return key
        with patch('update_text.download', side_effect=retrieve), patch('update_text.time.sleep'):
            jobs = pending_downloads(rows, None, 'international', time.monotonic()+8, 500)
            try:
                row, job = next(jobs)
                self.assertNotEqual(row[1], '0')
                self.assertEqual(row[1], job.result())
                self.assertLessEqual(len(started), IA_WORKERS)
            finally:
                release.set()
            self.assertCountEqual([row]+[r for r, _ in jobs], rows)
            self.assertCountEqual(started, [r[1] for r in rows])

    def test_public_ocr_not_lost_when_layout_storage_fails(self):
        xml = b'<BODY><OBJECT width="10" height="10"><WORD coords="1,8,9,2">A</WORD></OBJECT></BODY>'
        with TemporaryDirectory() as tmp, patch('update_text.candidates', return_value=[]), \
                patch('update_text.international',return_value=[('src','key','issue',1933)]), \
                patch('update_text.download', return_value=xml), \
                patch('word_layout.save_encoded',side_effect=OSError), patch('update_text.print'):
            out=Path(tmp)
            (out/'positions.json').write_text('{"version":1,"volumes":{}}')
            run(out, out, layout_dir=out)
            self.assertEqual(unpack(out/'part-0/97.bin'),{'a':[[0,[0]]]})
            self.assertEqual(json.loads((out/'text.json').read_text())['checked'],{})

    def test_real_postings_for_expanded_and_shared_batches(self):
        xml = b'<BODY><OBJECT/><OBJECT><WORD>Orchard</WORD></OBJECT></BODY>'

        def rows(source, count):
            return [(source, source+str(i), 'Volume', 1912) for i in range(count)]

        for bombay, expected in ((0, 432), (1, 72)):
            with self.subTest(bombay=bombay), TemporaryDirectory() as tmp, chdir(tmp):
                Path('collections.json').write_text(json.dumps({'paper': ['Daily', 'NZ', 'newspaper']}))
                Path('local-ocr.json').write_text(json.dumps({'parts': [{'volumes': rows('book', 1)}]}))
                queue = rows('book', 300) + rows('paper', 115)
                library = rows('book', 2) + rows('library', 115)  # Includes duplicate IDs.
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

        def retrieve(key, diplomatic, **options):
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
