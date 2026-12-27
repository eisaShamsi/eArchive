"""Publication safety and shared pacing of the two public scan streams."""
import gzip
import json
import multiprocessing
import os
from pathlib import Path
import subprocess
import sys
import time
import unittest
from contextlib import chdir
from tempfile import TemporaryDirectory
from unittest.mock import patch

import layout_recovery as recovery
import update_text as text
import word_layout

SCRIPT = Path(text.__file__).resolve()
XML = b'<BODY><OBJECT width="90" height="100"><WORD coords="5,20,18,1">Hello</WORD></OBJECT></BODY>'


class ParallelScans(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(chdir(temp.name))
        self.out = Path('text-data')
        self.layout = Path('layout-data')
        self.work = Path('work')
        for folder in [self.out, self.layout, self.work]:
            folder.mkdir()
        word_layout.store(self.layout, {})
        self.row = ['books', 'early', '', '', 1]
        (self.out/'text.json').write_text(json.dumps(dict(
            parts=[dict(name='part-0', volumes=[self.row])], checked={})))
        Path('local-ocr.json').write_text('{"parts":[]}')
        Path('collections.json').write_text('{"books":["Books","GB"]}')

    def test_two_clocks_reserve_separate_starts_but_separate_byte_limits(self):
        gate = multiprocessing.get_context('spawn').Value('d', 0)
        first = text.DownloadWindow(2, 100, gate)
        second = text.DownloadWindow(2, 40, gate)
        with patch('update_text.time.monotonic', return_value=0), \
             patch('update_text.time.sleep') as sleep:
            first.start()
            second.start()
            sleep.assert_called_once_with(1)
            with self.assertRaises(text.Deferred):
                first.start()
            first.reserve(100)
            second.reserve(40)

    def test_reuse_only_finished_capacity_and_only_once(self):
        rows = [('books', str(n), 'Book', 1912) for n in range(9)]
        path = self.work/'.unused.json'

        def transfer(key, diplomatic, *, window):
            # Reserve even when a transfer subsequently fails.
            window.reserve(10)
            if key == '1':
                raise OSError('transient')
            return XML

        with patch('update_text.INTERNATIONAL_BATCH', (3, 30)), \
             patch('update_text.LAYOUT_RETRIES', 4), patch('update_text.LAYOUT_RETRY_BYTES', 40), \
             patch('update_text.IA_WORKERS', 1), patch('update_text.time.sleep'), \
             patch('update_text.download', side_effect=transfer):
            def consume():
                w = text.DownloadWindow(float('inf'), 30)
                jobs = text.pending_downloads(rows, None, 'international', w.deadline, 30,
                                              capacity=path, window=w)
                first = next(jobs)
                return w, first, jobs

            w, _, jobs = consume()
            self.assertEqual(len(list(jobs)), 2)
            self.assertEqual(w.remaining, 0)
            w, _, jobs = consume()
            text.release_capacity(self.work, 2, 40)
            self.assertEqual(len(list(jobs)), 4)
            self.assertEqual(w.remaining, 20)
            text.release_capacity(self.work, 0, 10)
            w, _, jobs = consume()
            self.assertEqual(len(list(jobs)), 3)
            self.assertEqual(w.remaining, 0)

    def test_release_after_size_misses_reopens_unused_slots(self):
        rows = [('books', str(n), 'Book', 1912) for n in range(3)]
        def transfer(key, diplomatic, *, window):
            window.reserve(10)
            return XML

        with patch('update_text.INTERNATIONAL_BATCH', (2, 5)), \
             patch('update_text.LAYOUT_TAIL_MISSES', 2), patch('update_text.IA_WORKERS', 1), \
             patch('update_text.time.sleep'), patch('update_text.download', side_effect=transfer):
            jobs = text.pending_downloads(rows, None, 'international', float('inf'), 5,
                                          capacity=self.work/'.unused.json')
            for _ in range(2):
                self.assertIsInstance(next(jobs)[1].exception(), text.Deferred)
            text.release_capacity(self.work, text.LAYOUT_RETRIES-1, 10)
            self.assertEqual(next(jobs)[1].result(), XML)
            self.assertEqual(list(jobs), [])

    def test_unused_capacity_preserves_part_offsets_and_languages(self):
        rows = [('books', str(n), 'Book', 1912) for n in range(9)]

        def transfer(key, diplomatic, *, window):
            window.reserve(len(XML))
            if key != '2':
                window.languages[key] = 'eng' if int(key) % 2 else 'ara'
            return XML

        with patch('update_text.INTERNATIONAL_BATCH', (3, len(XML)*3)), \
             patch('update_text.LAYOUT_RETRIES', 4), patch('update_text.LAYOUT_RETRY_BYTES', len(XML)*4), \
             patch('update_text.IA_WORKERS', 1), patch('update_text.time.sleep'), \
             patch('update_text.candidates', return_value=[]), \
             patch('update_text.international', return_value=rows), \
             patch('update_text.download', side_effect=transfer):
            text.release_capacity(self.work, 2, len(XML)*2)
            text.run(self.out, self.out, layout_dir=self.layout, capacity=self.work/'.unused.json')
        parts = json.loads((self.out/'text.json').read_text())['parts'][1:]
        self.assertEqual([p['languages'] for p in parts], [['ara','eng',''], ['eng','ara']])
        self.assertEqual([v[1] for p in parts for v in p['volumes']], list('01234'))
        for p in parts:
            self.assertTrue(all(len(v) == 5 for v in p['volumes']))
            bucket = sum(map(ord, 'hello')) % p['shards']
            hits = text.unpack(self.out/p['name']/f'{bucket}.bin')
            self.assertEqual(hits['hello'], [[i, [0]] for i in range(len(p['volumes']))])
        self.assertEqual(set(text.layout_manifest(self.layout)), set('01234'))

    def test_recovery_handoff_counts_attempts_and_reservations_including_failures(self):
        text.stage_backlog(self.work, [('one', 1), ('two', 1)], {})
        word_layout.store(self.work, {})
        pacing = multiprocessing.get_context('spawn').Value('d', 0)
        def retrieve(key, diplomatic, *, window):
            window.reserve(100)
            if key == 'one':
                raise OSError('short')
            return XML
        with patch('update_text.download', side_effect=retrieve), patch('update_text.time.sleep'):
            recovery.recover(self.work, pacing)
        self.assertEqual(json.loads((self.work/'.unused.json').read_text()),
                         [text.LAYOUT_RETRIES-2, text.LAYOUT_RETRY_BYTES-200])

    def test_parallel_cli_replays_both_streams_without_network(self):
        lists = Path('lists')
        lists.mkdir()
        (lists/'guides.json').write_text('{}')
        Path('public/indices').mkdir(parents=True)
        for path, rows in ((lists/'bombay.bin', []), (Path('public/indices/globalDocs.bin'), []),
                           (lists/'international-v2.bin', [['books', 'new', 'New', '', '1920']])):
            path.write_bytes(gzip.compress(json.dumps(rows).encode()))
        # The child has a fresh Python interpreter. Simulate both catalogue
        # responses on PATH and fail on any unscripted request.
        curl = Path('curl')
        curl.write_text(f"""#!{sys.executable}
import json,sys
data={XML!r}
url=sys.argv[-1]
sys.stdout=open(sys.argv[sys.argv.index('--output')+1], 'w')
if '/metadata/' in url:
 print(json.dumps(dict(metadata={{'language':['eng','ara']}}, files=[dict(name='single_djvu.xml',size=len(data))])))
elif '/download/' in url:
 sys.stdout.buffer.write(data)
else:
 sys.exit(4)
""")
        curl.chmod(0o700)
        result = subprocess.run([sys.executable, str(SCRIPT), str(self.out), str(lists),
                                 '--parallel-backfill', '--layout-dir', str(self.layout)],
                                env={**os.environ, 'PATH': str(Path.cwd())}, capture_output=True,
                                text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn('::warning::', result.stdout)
        rows = json.loads((self.out/'text.json').read_text())['parts']
        self.assertEqual([p['volumes'][0][1] for p in rows], ['early', 'new'])
        self.assertEqual(rows[1]['languages'], ['eng · ara'])
        self.assertEqual(set(text.layout_manifest(self.layout)), {'early', 'new'})
        self.assertEqual(len(list(self.layout.rglob('*.bin'))), 1)

    def test_pause_only_real_attempts_then_restore_eligibility(self):
        q, paused = recovery.prepare(self.out, self.layout, self.work)
        self.assertEqual(q, {'early': 1})
        with patch('update_text.download', return_value=None):
            recovery.recover(self.work, None)
        recovery.merge(self.layout, self.work, q, paused)
        self.assertEqual(recovery.prepare(self.out, self.layout, self.work)[0], {})
        with patch('time.time', return_value=time.time()+8*86400):
            self.assertEqual(recovery.prepare(self.out, self.layout, self.work)[0], q)
        with patch('update_text.download', side_effect=text.Deferred):
            recovery.recover(self.work, None)
        self.assertEqual((self.work/'deferred.json').read_text(), '{}')

    def test_incomplete_or_wrong_edition_cannot_replace_new_work(self):
        q, paused = recovery.prepare(self.out, self.layout, self.work)
        new = word_layout.save(self.layout, 'new', XML, 1)
        word_layout.store(self.layout, {'new': new})
        previous = word_layout.save(self.work, 'early', XML, 1)
        word_layout.store(self.work, {'early': previous})
        with self.assertRaises(ValueError):
            recovery.merge(self.layout, self.work, {'early': 2}, paused)
        next(self.work.rglob('*.bin')).write_bytes(b'partial')
        with self.assertRaises(ValueError):
            recovery.merge(self.layout, self.work, q, paused)
        self.assertEqual(text.layout_manifest(self.layout), {'new': new})

    def test_concurrent_supplement_keeps_both_publications_and_drops_resolved_retries(self):
        prior = Path('prior')
        prior.mkdir()
        entry = word_layout.save(self.layout, 'a', XML, 1)
        word_layout.store(prior, {'a': entry})
        word_layout.store(self.layout, {'a': entry, 'b': entry})
        word_layout.store(self.work, {'a': entry, 'c': entry})
        (self.layout/'retry.json').write_text('{"c": 200, "other": 100}')
        (self.work/'retry.json').write_text('{"b": 300, "later": 300, "other": 200}')
        recovery.refresh_base(self.layout, prior, self.work)
        self.assertEqual(set(text.layout_manifest(self.layout)), {'a', 'b', 'c'})
        self.assertEqual(json.loads((self.layout/'retry.json').read_text()), {'later': 300, 'other': 200})
        for invalid in ({}, {'a': entry, 'b': ['different', *entry[1:]]}):
            word_layout.store(self.work, invalid)
            with self.assertRaises(ValueError):
                recovery.refresh_base(self.layout, prior, self.work)
            self.assertEqual(set(text.layout_manifest(self.layout)), {'a', 'b', 'c'})

    def test_identical_content_does_not_lose_an_identifier(self):
        row = word_layout.save(self.work, 'first', XML, 1)
        word_layout.store(self.work, {'first': row, 'second': row})
        recovery.merge(self.layout, self.work, {'first': 1, 'second': 1}, {})
        self.assertEqual(set(text.layout_manifest(self.layout)), {'first', 'second'})
