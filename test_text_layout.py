"""Offline integration checks for text and position indexing."""
from contextlib import chdir
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import update_text
import word_layout


XML = (b'<BODY><OBJECT width="400" height="200"><LINE>'
       b'<WORD coords="15,24,80,4">Text.</WORD></LINE></OBJECT></BODY>')
TEI = (b'<TEI xmlns="http://www.tei-c.org/ns/1.0">'
       b'<div type="document" xml:id="doc1">Message</div></TEI>')


class Integration(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.enterContext(chdir(work.name))
        Path("local-ocr.json").write_text('{"parts":[]}')
        Path("collections.json").write_text('{}')
        self.folder = Path("layout-data")
        self.folder.mkdir()
        word_layout.store(self.folder, {})
        self.enterContext(patch("update_text.time.sleep"))
        self.enterContext(patch("update_text.print"))
        self.enterContext(patch("update_text.international", return_value=[]))

    def run_batch(self, rows):
        with patch('update_text.candidates', return_value=rows):
            update_text.run(Path('.'), Path('.'), layout_dir=self.folder)

    def test_issue_identity_survives_missed_layout_and_rejects_changed_default(self):
        scan = update_text.Issue(XML, 'Issue 19', 1)
        rows = [('paper', 'annual', 'Newspaper', 1950)]
        with patch('update_text.download', return_value=scan), \
             patch('word_layout.save_encoded', side_effect=OSError):
            self.run_batch(rows)
        meta = json.loads(Path('text.json').read_text())
        self.assertEqual(meta['parts'][0]['volumes'], [
            ['paper', 'annual', 'Issue 19 · Newspaper', '1950', 1]])
        self.assertEqual(meta['issues']['annual'], scan.identity())
        self.run_batch([])
        for other in (XML, update_text.Issue(XML, 'Issue 20', 1),
                      update_text.Issue(XML.replace(b'Text', b'Else'), scan.stem, 1)):
            with patch('update_text.download', return_value=other):
                update_text.retry_layout(self.folder)
            self.assertEqual(update_text.layout_manifest(self.folder), {})
        with patch('update_text.download', return_value=scan):
            update_text.retry_layout(self.folder)
        self.assertEqual(list(update_text.layout_manifest(self.folder)), ['annual'])

    def test_issue_must_match_scan_count_before_either_index_is_written(self):
        with patch('update_text.download', return_value=update_text.Issue(XML, 'April', 2)):
            self.run_batch([('paper', 'annual', 'Title', 1951)])
        meta = json.loads(Path('text.json').read_text())
        self.assertFalse(meta['parts'])
        self.assertNotIn('issues', meta)
        self.assertEqual(update_text.layout_manifest(self.folder), {})

    def test_timeout_retries_after_six_hours_only_if_attempted(self):
        now = 1800000000
        with patch('update_text.time.time', return_value=now), \
             patch('update_text.download', side_effect=subprocess.TimeoutExpired('curl', 95)):
            self.run_batch([('paper', 'slow', 'Title', 1951)])
        with patch('update_text.download', side_effect=update_text.Deferred):
            self.run_batch([('paper', 'late', 'Title', 1951)])
        checked = json.loads(Path('text.json').read_text())['checked']
        self.assertEqual(checked, {'slow': now - 30 * 86400 + 6 * 3600})

    def test_reuse_public_xml_skip_restricted_and_tei(self):
        rows = [('bombay', k, 'Scan', 1905) for k in ['good', 'good', 'private', 'broken']]
        rows.append(('frUS', 'diplomacy', 'Treaty', 1906))
        scans = {'good': XML, 'private': None, 'broken': XML.replace(b'coords', b'bad'),
                 'diplomacy': TEI}
        with patch('update_text.download', side_effect=lambda k, d, **opts: scans[k]) as fetch:
            self.run_batch(rows)
            update_text.retry_layout(self.folder)
            self.assertEqual(fetch.call_count, 4)
            self.assertCountEqual([c.args[0] for c in fetch.call_args_list], scans)
        text = json.loads(Path('text.json').read_text())
        self.assertCountEqual([v[1] for p in text['parts'] for v in p['volumes']],
                              ['good', 'broken', 'diplomacy'])
        volumes = update_text.layout_manifest(self.folder)
        self.assertEqual(list(volumes), ['good'])
        name, size, pages, words, ranges = volumes['good']
        self.assertEqual((pages, words, ranges), (1, 1, [[0, 1]]))
        self.assertEqual((self.folder/'positions'/name[:2]/(name+'.bin')).stat().st_size, size)

    def test_missing_or_failed_positions_do_not_abort_text(self):
        with patch("update_text.download", return_value=XML):
            self.folder = Path("missing")
            self.run_batch([("bombay", "one", "A", 1935)])
            self.folder = Path("layout-data")
            with patch("word_layout.store", side_effect=OSError("out of space")):
                self.run_batch([("bombay", "two", "B", 1936)])
        parts = json.loads(Path("text.json").read_text())["parts"]
        self.assertEqual([p["volumes"][0][1] for p in parts], ["one", "two"])
        self.assertEqual(update_text.layout_manifest(self.folder), {})

    def test_resume_previous_omissions_with_pilot_priority(self):
        manifest = Path("public/indices/pilot/manifest.json")
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({"volumes": [
            {"id": "old7", "images": 1}, {"id": "old7", "images": 1}]}))
        rows = [['book', 'old'+str(i), 'Scan', 1950, 1] for i in range(450)]
        rows += [['frUS', 'tei', 'Text', 1950, 1], ['paper', 'pdf', 'PDF', 1900, 1, "a.pdf"]]
        local = {"parts": [{"volumes": rows}]}
        Path('local-ocr.json').write_text(json.dumps(local))
        entry = word_layout.save(self.folder, 'old6', XML, 1)
        word_layout.store(self.folder, {'old6': entry})
        self.run_batch([])
        queue = json.loads((self.folder/'.layout-queue.json').read_text())
        keys = [key for key, _ in queue]
        self.assertEqual(len(queue), 384)
        self.assertEqual(len(set(keys)), 384)
        self.assertEqual(keys[0], 'old7')
        self.assertFalse({'old6', 'tei', 'pdf'}.intersection(keys))
        with patch('update_text.download', return_value=XML) as fetch:
            update_text.retry_layout(self.folder)
            update_text.retry_layout(self.folder)
            self.assertEqual(fetch.call_count, 384)
            self.assertTrue(all(c.args[1] is False for c in fetch.call_args_list))
        self.assertEqual(set(update_text.layout_manifest(self.folder)), set(keys) | {'old6'})

    def test_backfill_tail_prioritizes_short_issues_and_leaves_skips_eligible(self):
        # Use one worker so the reservation order and counters are deterministic.
        limit = update_text.LAYOUT_TAIL_MISSES
        queue = [('first', 1)] + [(f'large{i}', 800) for i in range(30)]
        queue += [(f'miss{i}', 1) for i in range(limit - 1)] + [('fits', 1)]
        update_text.stage_backlog(self.folder, queue, {})
        started = []
        paused = {}

        def retrieve(key, diplomatic, *, window):
            started.append(key)
            window.reserve({'first': 9900, 'fits': 60}.get(key, 101))
            return XML

        with patch('update_text.IA_WORKERS', 1), patch('update_text.LAYOUT_RETRY_BYTES', 10000), \
                patch('update_text.download', side_effect=retrieve), patch('update_text.print') as log:
            update_text.retry_layout(self.folder, cooldown=paused)
        self.assertEqual(started, ['first'] + [f'miss{i}' for i in range(limit - 1)]
                         + ['fits'] + [f'large{i}' for i in range(limit)])
        self.assertEqual(set(update_text.layout_manifest(self.folder)), {'first', 'fits'})
        self.assertEqual(paused, {})
        log.assert_any_call('Backfill OCR bytes reserved:', 9960, 'of', 10000,
                            'consecutive size misses:', limit, flush=True)
        log.assert_any_call('Backfilled layouts:', 2, 'of', len(queue), 'candidates,',
                            'not scheduled:', 30 - limit, 'deferred:', {'bytes': 2 * limit - 1},
                            flush=True)

    def test_no_early_cutoff_in_foreground_or_with_more_than_one_percent_left(self):
        for group, first_size in [('international', 9900), ('retry', 9800)]:
            rows = [(group, str(i), 1) for i in range(update_text.LAYOUT_TAIL_MISSES + 2)]

            def retrieve(key, diplomatic, *, window):
                if key == '0':
                    window.reserve(first_size)
                elif key == rows[-1][1]:
                    window.reserve(50)
                else:
                    window.reserve(300)
                return XML

            with patch('update_text.IA_WORKERS', 1), patch('update_text.download', side_effect=retrieve):
                jobs = list(update_text.pending_downloads(rows, None, group, float('inf'), 10000))
            self.assertEqual(len(jobs), len(rows))
            self.assertEqual(jobs[-1][1].result(), XML)

    def test_mixed_backlog_rotates_without_repeating_or_skipping_a_source(self):
        Path('collections.json').write_text(json.dumps({
            'paper': ['Paper', 'IN', 'newspaper'],
            'weekly': ['Weekly', 'IN', 'magazine'],
            'review': ['Review', 'NZ', 'magazine'],
        }))
        rows = [[s, f'{s}-{i}', '', '', 1]
                for s in ('book', 'bombay', 'paper', 'weekly', 'review', 'record')
                for i in range(400)]
        # An unindexed pilot item must not consume a recovery slot or be
        # downloaded twice when the same item later enters a normal text run.
        manifest = Path('public/indices/pilot/manifest.json')
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({'volumes': [
            {'id': 'missing', 'images': 1}, {'id': 'book-12', 'images': 1}]}))
        data = {'parts': [{'volumes': rows}]}
        covered = {'weekly-0': []}

        def batch(slot):
            return [key for key, _ in update_text.layout_backlog(data, data, covered, slot)]

        first = batch(0)
        self.assertEqual(len(set(first)), 384)
        self.assertFalse({'missing', 'weekly-0'}.intersection(first))
        self.assertEqual(first[:4], ['book-12', 'review-0', 'bombay-0', 'book-0'])
        self.assertIn('paper-0', first)
        self.assertIn('record-0', first)
        second = batch(1)
        self.assertNotEqual(first, second)
        self.assertIn('bombay-1', second)
        self.assertNotIn('bombay-0', second)
        self.assertIn('review-1', second)
        self.assertEqual(update_text.layout_backlog(data, data, covered, 2, limit=1),
                         [('book-12', 1)])

    def test_retry_respects_remaining_bytes_and_deadline(self):
        queue = self.folder / '.layout-queue.json'
        queue.write_text(json.dumps([['one', 1], ['two', 1], ['three', 1]]))
        meta = json.dumps({'metadata': {}, 'files': [
            {'name': 'scan_djvu.xml', 'size': str(len(XML))}]})
        def fetch_file(url, **options):
            return XML if options.get("binary") else meta
        with patch('update_text.LAYOUT_RETRY_BYTES', len(XML)+1), \
                patch('update_text.fetch', side_effect=fetch_file) as fetch:
            update_text.retry_layout(self.folder)
        # Concurrent metadata must not oversubscribe the remaining XML allowance.
        self.assertEqual(fetch.call_count, 4)
        self.assertEqual(len(update_text.layout_manifest(self.folder)), 1)
        clock = update_text.DownloadWindow(30, 1_000_000)
        with patch('update_text.time.monotonic', return_value=31), \
                patch('update_text.fetch', return_value=meta) as fetch:
            with self.assertRaises(update_text.Deferred):
                update_text.download("late", False, window=clock)
        fetch.assert_called_once()
        self.assertEqual(len(update_text.layout_manifest(self.folder)), 1)

    def test_broken_duplicates_are_tried_once_and_batch_size_is_capped(self):
        queue = [['broken', 1], ['broken', 1]] + [[f'old{i}', 1] for i in range(410)]
        (self.folder / '.layout-queue.json').write_text(json.dumps(queue))
        with patch('update_text.download', return_value=None) as fetch:
            update_text.retry_layout(self.folder)
        self.assertEqual(fetch.call_count, 384)
        self.assertEqual(len({call.args[0] for call in fetch.call_args_list}), 384)

    def test_new_postings_do_not_delete_sparse_history(self):
        def git(*args):
            return subprocess.check_output(['git', *args], text=True).strip()
        git('init', '-q')
        Path('part-0').mkdir()
        Path('part-0/0.bin').write_bytes(b'old')
        Path('text.json').write_text('{}')
        git('add', 'text.json', 'part-0/0.bin')
        git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture')
        git('sparse-checkout','set','--no-cone','/text.json','/community.bin')
        self.assertFalse(Path('part-0/0.bin').exists())
        Path('part-1').mkdir()
        Path('part-1/0.bin').write_bytes(b'new')
        Path('community.bin').write_bytes(b'news')
        Path('frus123.bin').write_bytes(b'publication')
        Path('text.json').write_text('{"parts":[]}')
        git('add', 'text.json')
        subprocess.run(['bash','-eo','pipefail','-c',
                        "find . -path ./.git -prune -o -type f -name '*.bin' -print0 | "
                        "xargs -0 -r git add --sparse --"], check=True)
        self.assertEqual(git('show',':part-0/0.bin'),'old')
        self.assertCountEqual(git('diff','--cached','--name-only').splitlines(),
                              ['part-1/0.bin','text.json','community.bin','frus123.bin'])

    def test_sparse_publication_keeps_old_blobs(self):
        def git(*args):
            return subprocess.check_output(['git', *args], text=True).strip()

        with chdir(self.folder):
            git('init', '-q')
            old = Path("positions/aa/prev.bin")
            old.parent.mkdir(parents=True)
            old.write_bytes(b"old")
            git("add", "positions.json", str(old))
            git("-c", "user.name=Tests", "-c", "user.email=test@example.invalid",
                "commit", "-qm", "Fixture")
            git("sparse-checkout", "set", "--no-cone", "/positions.json")
            self.assertFalse(old.exists())
            record = word_layout.save(Path("."), 'new', XML, 1)
            word_layout.store(Path("."), {'new': record})
            Path('.layout-queue.json').write_text('[]')
            git("add", "--sparse", "--", "positions.json")
            subprocess.run(["bash", "-eo", "pipefail", "-c",
                            "find positions -type f -name '*.bin' -print0 | "
                            "xargs -0 -r git add --sparse --"], check=True)
            self.assertEqual(git("show", ":" + str(old)), "old")
            staged = git("diff", "--cached", "--name-status").splitlines()
            self.assertCountEqual(staged, ["M\tpositions.json",
                f"A\tpositions/{record[0][:2]}/{record[0]}.bin"])


if __name__ == '__main__':
    unittest.main()
