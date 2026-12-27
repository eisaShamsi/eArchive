import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from text_summary import summary


class CoverageSummary(unittest.TestCase):
    def test_unavailable_backfill_is_not_reported_as_zero(self):
        with TemporaryDirectory() as d:
            root = Path(d)
            (root/'text.json').write_text('{"parts":[]}')
            report = summary(root, root, root)
            self.assertIn('تعذّر قياس', report)
            self.assertNotIn('| المجموع |', report)

    def test_only_new_publications_and_pages_with_positions(self):
        with TemporaryDirectory() as d:
            old = Path(d)
            new = old/'new'
            new.mkdir()
            parts = [dict(volumes=[['a', 'missing', '', '', 8], ['a', 'prior', '', '', 3]])]
            (old/'text.json').write_text(json.dumps(dict(parts=parts)))
            parts.append(dict(volumes=[['b', 'new', '', '', 4], ['b', 'text', '', '', 6],
                                       ['frUS', 'treaty', '', '', 12]]))
            (new/'text.json').write_text(json.dumps(dict(parts=parts)))
            rows = {'prior': ['id', 20, 3, 25, [[0, 3]]]}
            (old/'positions.json').write_text(json.dumps(dict(volumes=rows)))
            rows['missing'] = ['id2', 80, 8, 17, [[1, 4], [6, 8]]]
            rows['new'] = ['id3', 50, 4, 13, [[1, 3]]]
            (new/'positions.json').write_text(json.dumps(dict(volumes=rows)))
            report = summary(old, new, new)
            self.assertIn('| 3 | 2 | 10 | 12 |', report)
            self.assertIn('مع النصوص الجديدة | 1 | 2 | 13', report)
            self.assertIn('استكمال مواد سابقة | 1 | 5 | 17', report)
            self.assertIn('المجموع | 2 | 7 | 30', report)
