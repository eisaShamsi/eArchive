"""Offline regression tests for reading public IA scans."""
import json
import unittest
from unittest.mock import patch

from update_text import download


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
        from collections import Counter
        from update_text import press_rotation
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
