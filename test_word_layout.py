"""Exercise the EAL1 wire format independently of the writer's structs."""
import gzip
from hashlib import sha256
import json
from pathlib import Path
from struct import pack
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree as ET
from xml.parsers.expat import ExpatError
from unittest.mock import patch

from update_catalogues import words

import word_layout


def document(*pages):
    return ('<BODY>' + ''.join(pages) + '</BODY>').encode()


def page(words='', width=100, height=200):
    return f'<OBJECT width="{width}" height="{height}">{words}</OBJECT>'


def token_key(word):
    return sha256(word.encode()).digest()[:8]


WORD = '<WORD coords="0,200,100,0">A</WORD>'
START = 1 << 31


class WordLayoutTests(unittest.TestCase):
    def test_limit_applies_to_each_normalized_token(self):
        self.assertEqual(word_layout.tokens('A' * 70), ('a' * 70,))
        self.assertEqual(word_layout.tokens('ﬃ' * 24), ())
        self.assertEqual(word_layout.tokens('ﬃ' * 24 + '_١٩٣٢'), ('1932',))
        self.assertEqual(word_layout.tokens('North-East / دبي'), ('north', 'east', 'دبي'))

    def test_missing_edge_keeps_text_and_extra_coordinate_fields_are_ignored(self):
        body = ('<WORD coords="1,20,3">missing</WORD>'
                '<WORD coords="1,20,3,10,85,foo">valid</WORD>')
        postings, count, encoded = word_layout.index(document(page(body)))
        self.assertEqual(postings, {'missing': [0], 'valid': [0]})
        self.assertEqual(encoded, word_layout.extract(
            document(page('<WORD coords="1,20,3,10">valid</WORD>')), count))

    def test_same_blob_name_across_gzip_host_markers(self):
        xml = document(page(WORD))
        data, stats = word_layout.extract(xml, 1)
        self.assertEqual(data[9], 255)
        for os_byte in (0, 3, 255):
            other = data[:9] + bytes([os_byte]) + data[10:]
            with patch('word_layout.gzip.compress', return_value=other):
                self.assertEqual(word_layout.extract(xml, 1), (data, stats))

    def test_wire_format_line_boundaries_and_normalization(self):
        xml = document(page("""
            <LINE><WORD coords="1,45,99,15,41">Bey&#114;outh</WORD>
                  <WORD coords="2,61,90,47">Café_١٩٣٢</WORD></LINE>
            <LINE><WORD coords="3,80,91,62">بـَهْلَى</WORD>
                  <WORD coords="4,115,80,81">BEYROUTH!</WORD></LINE>"""))
        data, stats = word_layout.extract(xml, 1)
        self.assertEqual(stats, [1, 5, [[0, 1]]])
        raw = pack('<4sII', b'EAL1', 1, 4)
        raw += b''.join(map(token_key, ['beyrouth', 'cafe', '1932', 'بهلي']))
        raw += pack('<HHI', 100, 200, 5)
        raw += pack('<IHHHH', START, 1, 15, 98, 30)
        raw += pack('<IHHHH', 1, 2, 47, 88, 14)
        raw += pack('<IHHHH', 2, 2, 47, 88, 14)
        raw += pack('<IHHHH', START | 3, 3, 62, 88, 18)
        raw += pack('<IHHHH', 0, 4, 81, 76, 34)
        self.assertEqual(gzip.decompress(data), raw)

    def test_single_pass_matches_text_and_layout_with_partial_coordinates(self):
        xml = document(page("""
            <LINE><WORD coords="1,45,99,15">Café_١٩٣٢</WORD>
                  <WORD coords="2,61,90,47">Café</WORD>
                  <WORD>Árbol</WORD></LINE>
            <LINE><WORD coords="3,80,91,62">بـَهْلَى</WORD>
                  <WORD coords="4,115,80,81">BEYROUTH!</WORD></LINE>"""),
            page(), page('<WORD coords="bad">بَيْرُوت 北京</WORD>', width="unknown"),
            page('<WORD coords="1,5,7,2">Caf&#233; <i>note</i></WORD>'))
        # Independent text-only reference, including unpositioned words.
        reference = {}
        for n, obj in enumerate(ET.fromstring(xml).iter("OBJECT")):
            text = ' '.join(w.text or '' for w in obj.iter("WORD"))
            for term in words(text):
                reference.setdefault(term, []).append(n)
        with patch('word_layout.expat.ParserCreate', wraps=word_layout.expat.ParserCreate) as parse:
            postings, count, encoded = word_layout.index(xml)
            parse.assert_called_once()
        self.assertEqual(count, 4)
        self.assertEqual(postings, reference)
        self.assertEqual(postings['cafe'], [0, 3])
        self.assertEqual(encoded, word_layout.extract(xml, count))
        self.assertEqual(encoded[1], [4, 7, [[0, 1], [3, 4]]])
        with TemporaryDirectory() as folder:
            out = Path(folder)
            self.assertEqual(word_layout.save_encoded(out, 'scan', encoded),
                             word_layout.save(out, 'scan', xml, count))
            with self.assertRaises(ValueError):
                word_layout.save_encoded(out, '../scan', encoded)

    def test_missing_layout_retains_searchable_text(self):
        no_boxes = document(page(), page('<WORD>Only</WORD><WORD>ONLY</WORD>'))
        self.assertEqual(word_layout.index(no_boxes), ({'only': [1]}, 2, None))
        with patch('word_layout.gzip.compress', side_effect=AssertionError('Unexpected layout')):
            self.assertEqual(word_layout.index(document(page(WORD)), layout=False),
                             ({'a': [0]}, 1, None))

    def test_ocr_word_split_across_input_chunks(self):
        prefix = '<BODY><OBJECT width="100" height="200">'
        opening = '<WORD coords="1,5,7,2">'
        xml = (prefix + ' ' * (65536 - len(prefix + opening) - 2) +
               opening + '北京</WORD></OBJECT></BODY>').encode()
        postings, count, encoded = word_layout.index(xml)
        self.assertEqual((postings, count), ({'北京': [0]}, 1))
        self.assertEqual(encoded[1], [1, 1, [[0, 1]]])

    def test_page_numbering_survives_empty_pages_and_bad_dimensions(self):
        xml = document(page(), page(WORD), page(WORD), page(WORD, width=65536),
                       page(WORD, height=0), page(WORD))
        data, stats = word_layout.extract(xml, 6)
        self.assertEqual(stats, [6, 3, [[1, 3], [5, 6]]])
        full = pack('<HHIIHHHH', 100, 200, 1, START, 0, 0, 100, 200)
        raw = pack('<4sII', b'EAL1', 6, 1) + token_key('a')
        raw += pack('<HHI', 100, 200, 0) + full * 2 + bytes(16) + full
        self.assertEqual(gzip.decompress(data), raw)

    def test_bad_box_breaks_phrase_and_is_not_indexed(self):
        for coords in (None, '1,2', 'no,2,3,1', '-1,10,2,1', '2,10,2,1',
                       '0,8,2,10', '0,201,2,3', '0,2,101,0'):
            with self.subTest(coords=coords):
                attrs = f' coords="{coords}"' if coords else ''
                xml = document(page(WORD + f'<WORD{attrs}>skip</WORD>' + WORD))
                data, stats = word_layout.extract(xml, 1)
                self.assertEqual(stats, [1, 2, [[0, 1]]])
                self.assertEqual(gzip.decompress(data)[-24:],
                                 pack('<IHHHH', START, 0, 0, 100, 200) * 2)

    def test_rejects_mismatch_no_postings_entities_and_truncation(self):
        with self.assertRaises(ValueError):
            word_layout.extract(document(page(WORD)), 2)
        with self.assertRaises(ValueError):
            word_layout.extract(document(page()), 1)
        with self.assertRaises(ValueError):
            word_layout.extract(b'<!DOCTYPE BODY [<!ENTITY x "abc">]>' +
                                document(page(WORD.replace('>A<', '>&x;<'))), 1)
        with self.assertRaises(ExpatError):
            word_layout.extract(document(page(WORD))[:-1], 1)

    def test_bad_dimensions_keep_later_image_ordinals(self):
        _, stats = word_layout.extract(document(page(WORD, width='unknown'), page(WORD)), 2)
        self.assertEqual(stats, [2, 1, [[1, 2]]])

    def test_content_addressed_blob_and_covered_page_totals(self):
        with TemporaryDirectory() as folder:
            out = Path(folder)
            xml = document(page(WORD), page(), page(WORD + WORD))
            with self.assertRaises(ValueError):
                word_layout.save(out, '../book', xml, 3)
            self.assertEqual(list(out.iterdir()), [])
            result = word_layout.save(out, 'book-1', xml, 3)
            name, size, *_ = result
            blob = (out / 'positions' / name[:2] / (name + '.bin')).read_bytes()
            self.assertEqual(result, [sha256(blob).hexdigest()[:24], len(blob),
                                      3, 3, [[0, 1], [2, 3]]])
            second = word_layout.save(out, 'book-2', xml, 3)
            self.assertEqual(second, result)
            self.assertEqual(len(list(out.rglob('*.bin'))), 1)
            entries = {'book-1': result, 'book-2': second}
            info = word_layout.store(out, entries)
            self.assertEqual(info, {'version': 1, 'pages': 4, 'words': 6,
                                    'volumes': entries})
            self.assertEqual(json.loads((out / 'positions.json').read_text()), info)
            self.assertEqual(list(out.rglob('*.tmp')), [])


if __name__ == '__main__':
    unittest.main()
