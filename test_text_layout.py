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

    def test_reuse_public_xml_skip_restricted_and_tei(self):
        rows = [('bombay', k, 'Scan', 1905) for k in ['good', 'good', 'private', 'broken']]
        rows.append(('frUS', 'diplomacy', 'Treaty', 1906))
        scans = {'good': XML, 'private': None, 'broken': XML.replace(b'coords', b'bad'),
                 'diplomacy': TEI}
        with patch('update_text.download', side_effect=lambda k, d: scans[k]) as fetch:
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
        rows = [['book', 'old'+str(i), 'Scan', 1950, 1] for i in range(15)]
        rows += [['frUS', 'tei', 'Text', 1950, 1], ['paper', 'pdf', 'PDF', 1900, 1, "a.pdf"]]
        local = {"parts": [{"volumes": rows}]}
        Path('local-ocr.json').write_text(json.dumps(local))
        entry = word_layout.save(self.folder, 'old6', XML, 1)
        word_layout.store(self.folder, {'old6': entry})
        self.run_batch([])
        queue = json.loads((self.folder/'.layout-queue.json').read_text())
        keys = [key for key, _ in queue]
        self.assertEqual(len(set(keys)), 8)
        self.assertEqual(keys[0], 'old7')
        self.assertFalse({'old6', 'tei', 'pdf'}.intersection(keys))
        with patch('update_text.download', return_value=XML) as fetch:
            update_text.retry_layout(self.folder)
            update_text.retry_layout(self.folder)
            self.assertEqual(fetch.call_count, 8)
            self.assertTrue(all(c.args[1] is False for c in fetch.call_args_list))
        self.assertEqual(set(update_text.layout_manifest(self.folder)), set(keys) | {'old6'})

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
