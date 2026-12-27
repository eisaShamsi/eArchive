"""IA hOCR fallback, offline, including alignment with DjVu and EAL1."""
import gzip
import json
import unittest
from unittest.mock import patch
from xml.parsers.expat import ExpatError

import hocr_layout as hocr
import update_text
import word_layout

SAMPLE = '''<?xml version="1.0"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN"
                      "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml"><body>
<div class="ocr_page" id="page_000000" title="bbox 0 0 200 300; ppageno 0"/>
<div class="ocr_page" id="page_000001"
     title="image &quot;/tmp/vol_jp2/vol_0001.jp2&quot;; bbox 0 0 200 300; ppageno 1">
 <span class="ocr_line">
  <span class="ocrx_word" title="bbox 10 5 30 20; x_wconf 96">بَيْرُوت</span>
  <span class="ocr_word" title="bbox 11 20 80 38">A&amp;<i>B</i></span>
 </span>
 <span class="ocr_line">
  <span class="ocrx_word" title="bbox 15 40 45 80">Café</span>
  <span class="ocrx_word" title="bbox 15 40 250 80">Test</span>
  <span class="ocrx_word">١٩٣٢</span>
 </span>
</div></body></html>'''.encode()
DJVU = '''<BODY><OBJECT width="200" height="300"/>
<OBJECT width="200" height="300">
 <LINE><WORD coords="10,20,30,5">بَيْرُوت</WORD>
 <WORD coords="11,38,80,20">A&amp;B</WORD></LINE>
 <LINE><WORD coords="15,80,45,40">Café</WORD>
 <WORD>Test</WORD><WORD>١٩٣٢</WORD></LINE>
</OBJECT></BODY>'''.encode()


def item(raw=SAMPLE, name='vol_hocr.html'):
    return {'metadata': {'identifier': 'public-volume'}, 'files': [
        {'name': name, 'size': str(len(raw)), 'format': 'chOCR' if '_chocr.' in name else 'hOCR'},
        {'name': 'vol_jp2.zip', 'filecount': '2'}]}


class HocrTests(unittest.TestCase):
    def test_box_fields_are_ascii_and_bad_word_boxes_keep_the_text(self):
        valid = b'bbox 15 40 45 80'
        spaced = SAMPLE.replace(valid, b'bbox  15&#9;40  45  80 ')
        self.assertEqual(hocr.convert(spaced, item(spaced)), hocr.convert(SAMPLE, item()))
        for bad in ('15 40 45', '15 40 45 80 1', '-1 40 45 80', '١٥ 40 45 80', '000015 40 45 80'):
            raw = SAMPLE.replace(valid, ('bbox ' + bad).encode())
            self.assertIn('<WORD>Café</WORD>'.encode(), hocr.convert(raw, item(raw)))

    def test_character_spans_escape_xml_and_enforce_cumulative_length(self):
        def spans(text):
            return ('<span class="ocrx_cinfo">&lt;</span>'
                    '<span class="extra ocrx_cinfo"> </span>'
                    '<span class="ocrx_cinfo">&amp;&gt;</span>' + text).encode()
        raw = SAMPLE.replace(b'Test', spans('x' * 4092))
        self.assertIn(b'&lt; &amp;&gt;' + b'x' * 4092, hocr.convert(raw, item(raw)))
        too_long = SAMPLE.replace(b'Test', spans('x' * 4093))
        with self.assertRaisesRegex(ValueError, 'Oversized hOCR word'):
            hocr.convert(too_long, item(too_long))

    def test_download_budget_and_safe_fallback(self):
        compressed = gzip.compress(SAMPLE)
        meta = item(compressed, 'vol.hocr.gz')
        window = update_text.DownloadWindow(float('inf'), len(compressed))
        with patch('update_text.fetch', side_effect=[json.dumps(meta), compressed]) as fetch:
            xml = update_text.download('public-volume', False, window=window)
            self.assertEqual(word_layout.index(xml), word_layout.index(DJVU))
            fetch.assert_called_with('https://archive.org/download/public-volume/vol.hocr.gz',
                                     transfer_timeout=95, binary=True)
        self.assertEqual(window.remaining, 0)
        with patch('update_text.fetch', return_value=json.dumps(meta)) as fetch:
            with self.assertRaises(update_text.Deferred):
                update_text.download('public-volume', False, window=window)
            self.assertEqual(fetch.call_count, 1)
        meta['files'].append({'name': 'vol_djvu.xml', 'private': True})
        with patch('update_text.fetch', return_value=json.dumps(meta)) as fetch:
            self.assertIsNone(update_text.download('public-volume', False))
            self.assertEqual(fetch.call_count, 1)

    def test_page_postings_boxes_and_blank_pages(self):
        for name in ('vol_hocr.html', 'vol.hocr', 'vol.hocr.gz', 'vol_hocr.html.gz'):
            raw = gzip.compress(SAMPLE) if name.endswith('.gz') else SAMPLE
            meta = item(raw, name)
            self.assertEqual(hocr.select(meta)['name'], name)
            xml = hocr.convert(raw, meta)
            self.assertEqual(word_layout.index(xml), word_layout.index(DJVU))
            with self.assertRaises(ValueError):
                word_layout.extract(xml, 3)  # Existing backfill has another scan count.

    def test_character_spans_and_word_priority(self):
        chars = '\n  '.join(f'<span class="ocrx_cinfo">{c}</span>' for c in 'Café tea')
        raw = gzip.compress(SAMPLE.replace('Café'.encode(), chars.encode()))
        meta = item(raw, 'vol_chocr.html.gz')
        xml = hocr.convert(raw, meta)
        expected = DJVU.replace('Café'.encode(), 'Café tea'.encode())
        self.assertEqual(word_layout.index(xml), word_layout.index(expected))
        meta['files'].append(item()['files'][0])
        self.assertEqual(hocr.select(meta)['name'], 'vol_hocr.html')

    def test_only_one_unrestricted_edition(self):
        for extra in (
            {'name': 'vol_djvu.xml'}, {'name': 'other.pdf'}, {'name': 'other_jp2.zip'},
            {'name': 'vol.hocr.gz'}, {'name': 'other_chocr.html.gz'},
            {'name': 'vol_hocr.html', 'private': True},
            {'name': 'vol_scandata.xml', 'restricted': 'true'},
        ):
            meta = item()
            meta['files'].append(extra)
            self.assertIsNone(hocr.select(meta), extra)
        for change in ({'private': '1'}, {'is_dark': True}, {'format': 'Restricted'}, {'size': '0'},
                       {'size': '90000001'}, {'name': '../vol_hocr.html'}):
            meta = item()
            meta['files'][0].update(change)
            self.assertIsNone(hocr.select(meta), change)
        for change in ({'imagecount': 3}, {'collection': 'inlibrary'},
                       {'collection': ['printdisabled']}, {'access-restricted-item': True}):
            meta = item()
            meta['metadata'].update(change)
            self.assertIsNone(hocr.select(meta), change)
        meta = item()
        meta['files'].pop()
        self.assertIsNone(hocr.select(meta))
        meta['metadata']['imagecount'] = 2
        self.assertIsNotNone(hocr.select(meta))

    def test_malformed_or_shifted_scans_fail_closed(self):
        for bad in (b'ppageno 0', b'ppageno 2', b'', b'ppageno 1; ppageno 1'):
            raw = SAMPLE.replace(b'ppageno 1', bad)
            with self.assertRaises(ValueError):
                hocr.convert(raw, item(raw))
        for before, after in (
            (b'page_000001', b'page_000002'), (b'vol_0001.jp2', b'other_0001.jp2'),
            (b'vol_0001.jp2', b'vol_0000.jp2'), (b'bbox 0 0', b'bbox 1 0'),
            (b'200 300', b'70000 300'), (b'<body>', b'<body><span class="ocr_word"/>'),
            (b'<body>', b'<body>' + b'<div>' * 70), (b'Test', b'x' * 4097),
        ):
            raw = SAMPLE.replace(before, after)
            with self.assertRaises(ValueError):
                hocr.convert(raw, item(raw))
        meta = item()
        meta['files'][1]['filecount'] = '3'
        with self.assertRaises(ValueError):
            hocr.convert(SAMPLE, meta)

    def test_compression_and_xml_safety(self):
        with self.assertRaises(ValueError):
            hocr.convert(SAMPLE[:-1], item())
        compressed = gzip.compress(SAMPLE)
        with patch.object(hocr, 'LIMIT', len(SAMPLE) - 1), self.assertRaises(ValueError):
            hocr.convert(compressed, item(compressed, 'vol.hocr.gz'))
        raw = b'<!DOCTYPE html [<!ENTITY x SYSTEM "file:///secret">]><html>&x;</html>'
        with self.assertRaises(ValueError):
            hocr.convert(raw, item(raw))
        with self.assertRaises(ExpatError):
            hocr.convert(SAMPLE[:-8], item(SAMPLE[:-8]))


if __name__ == '__main__':
    unittest.main()
