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
 print(json.dumps(dict(metadata={{}}, files=[dict(name='single_djvu.xml',size=len(data))])))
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
