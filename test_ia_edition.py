"""Offline selection tests. No account, IA downloads or reader images needed."""
from email.message import Message
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request

import ia_edition as ia


KEY = 'archive-1989'
STEM = 'Apr 06 1989, أخبار الأسبوع (الأردن), #1405'
FILENAME = STEM + '_0000.jpg'


def metadata():
    return {'metadata': {'identifier': KEY, 'mediatype': 'texts'}, 'files': [
        {'name': 'other_djvu.xml', 'size': '500'},
        {'name': 'other_jp2.zip', 'filecount': '24'},
        {'name': STEM + '_djvu.xml', 'size': '432', 'format': 'Djvu XML'},
        {'name': STEM + '_jp2.zip', 'filecount': '24'},
    ]}


class DefaultIssue(unittest.TestCase):
    def setUp(self):
        patcher = patch('ia_edition.build_opener')
        self.addCleanup(patcher.stop)
        self.open = patcher.start().return_value.open
        self.response = self.open.return_value.__enter__.return_value
        self.response.status = 200
        self.image(FILENAME)

    def image(self, name):
        headers = Message()
        headers['Content-Type'] = 'image/jpeg'
        headers['Content-Disposition'] = "inline; filename*=UTF-8''" + quote(name)
        self.response.headers = headers
        return headers

    def choose(self, meta):
        return ia.select(meta, KEY, meta['files'][::2], timeout=5)

    def test_exact_default_even_when_counts_match(self):
        meta = metadata()
        selected = self.choose(meta)
        self.assertIs(selected, meta['files'][2])
        self.assertEqual(ia.page_count(meta, selected), 24)
        req, = self.open.call_args.args
        self.assertEqual(req.full_url, 'https://archive.org/download/archive-1989/page/n0_w64.jpg')
        self.assertEqual(req.get_method(), 'HEAD')
        self.assertEqual(self.open.call_args.kwargs, {'timeout': 5})
        self.response.read.assert_not_called()
        self.image('other_0000.jpg')
        self.assertIs(self.choose(meta), meta['files'][0])

    def test_reject_before_network(self):
        for change in ({'identifier': 'other'}, {'private': True}, {'is_dark': True}, {'restricted': 'yes'},
                       {'access-restricted-item': '1'}, {'collection': 'inlibrary'},
                       {'collection': ['printdisabled']}, {'mediatype': 'audio'}):
            meta = metadata()
            meta['metadata'].update(change)
            self.assertIsNone(self.choose(meta))
        for index, change in [(2, {'name': '../bad_djvu.xml'}), (2, {'private': True}),
                              (2, {'format': 'Encrypted XML'}), (3, {'restricted': True}),
                              (3, {'format': 'Restricted'})]:
            meta = metadata()
            meta['files'][index].update(change)
            self.assertIsNone(self.choose(meta))
        for i in [2, 3]:
            meta = metadata()
            meta['files'].append(dict(meta['files'][i]))
            self.assertIsNone(self.choose(meta))
        meta = metadata()
        self.assertIsNone(ia.select(meta, KEY, meta['files'][2:3]))
        self.assertIsNone(ia.select(dict(meta, files=meta['files'][2:]), KEY, meta['files'][::2]))
        self.assertIsNone(self.choose(dict(meta, private=True)))
        self.open.assert_not_called()

    def test_leading_space_distinguishes_issues(self):
        meta = metadata()
        meta['files'][0]['name'] = ' ' + STEM + '_djvu.xml'
        meta['files'][1]['name'] = ' ' + STEM + '_jp2.zip'
        self.image(' ' + FILENAME)
        self.assertIs(self.choose(meta), meta['files'][0])
        self.assertIsNone(self.choose(metadata()))
        self.image(FILENAME)
        self.assertIs(self.choose(meta), meta['files'][2])

    def test_ambiguous_and_malformed_filenames(self):
        for value in ["filename*=UTF-8''%ff", "filename*=bogus''other_0000.jpg",
                      "filename=other_0000.jpg; filename*=UTF-8''" + quote(FILENAME)]:
            self.image(FILENAME).replace_header('Content-Disposition', 'inline; ' + value)
            self.assertIsNone(self.choose(metadata()))

    @patch('ia_edition.time.sleep')
    @patch('ia_edition.time.monotonic', side_effect=[10, 11, 12])
    def test_transient_thumbnail_retries_same_reader_page(self, clock, sleep):
        self.open.side_effect = [HTTPError('url', 502, 'temporary', {}, None), self.open.return_value]
        meta = metadata()
        self.assertIs(self.choose(meta), meta['files'][2])
        sleep.assert_called_once_with(1)
        self.assertEqual(self.open.call_count, 2)
        req, = self.open.call_args.args
        self.assertEqual(req.get_method(), 'HEAD')
        self.assertEqual(req.full_url, 'https://archive.org/download/archive-1989/page/n0_w1600.jpg')
        self.assertEqual(self.open.call_args.kwargs, {'timeout': 3})
        self.response.read.assert_not_called()

    @patch('ia_edition.time.sleep')
    def test_respect_retry_after_rate_limit_and_time_budget(self, sleep):
        for status, headers, timeout in [(503, {'Retry-After': '120'}, 12),
                                         (429, {}, 12), (502, {}, 1)]:
            self.open.reset_mock()
            self.open.side_effect = HTTPError('url', status, 'wait', headers, None)
            meta = metadata()
            with self.assertRaises(HTTPError):
                ia.select(meta, KEY, meta['files'][::2], timeout=timeout)
            self.open.assert_called_once()
        sleep.assert_not_called()

    def test_no_fallback_to_another_issue_or_guess(self):
        for i, change in [(3, {'filecount': '0'}), (3, {'filecount': '24000'}),
                          (3, {'filecount': '2.4'}), (3, {'name': 'absent_jp2.zip'}),
                          (2, {'size': 90000001}), (2, {'size': '0'})]:
            meta = metadata()
            meta['files'][i].update(change)
            self.assertIsNone(self.choose(meta))
            self.assertIsNone(ia.page_count(meta, meta['files'][2]))
        meta = metadata()
        meta['metadata']['imagecount'] = '48'
        self.assertIsNone(self.choose(meta))
        for name in ('unknown_0000.jpg', STEM + '_0001.jpg', quote(FILENAME), FILENAME.lower()):
            self.image(name)
            self.assertIsNone(self.choose(metadata()))

    def test_ambiguous_headers_and_non_images(self):
        headers = self.image(FILENAME)
        headers['Content-Disposition'] = 'inline; filename=other_0000.jpg'
        self.assertIsNone(self.choose(metadata()))
        headers = self.image(FILENAME)
        headers.replace_header('Content-Type', 'text/html')
        self.assertIsNone(self.choose(metadata()))
        del headers['Content-Disposition']
        headers.replace_header('Content-Type', 'image/jpeg; name=other_0000.jpg')
        self.assertIsNone(self.choose(metadata()))

    @patch('ia_edition.time.sleep')
    def test_retry_transient_failures(self, sleep):
        for code in [408, 429, 503]:
            self.open.side_effect = HTTPError('url', code, 'temporary', {}, None)
            with self.assertRaises(HTTPError):
                self.choose(metadata())
        self.open.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.choose(metadata())
        self.open.side_effect = HTTPError('url', 404, 'not available', {}, None)
        self.assertIsNone(self.choose(metadata()))

    def test_redirect_must_remain_an_ia_head(self):
        handler = ia._ArchiveHead()
        req = Request('https://archive.org/', method='HEAD')
        for base in ('https://archive.org.example/', 'http://archive.org/',
                     'https://other.net@archive.org/'):
            self.assertIsNone(handler.redirect_request(req, None, 302, '', {}, base))
        node = 'https://ia801903.us.archive.org/BookReader/BookReaderImages.php'
        redirected = handler.redirect_request(req, None, 302, '', {}, node)
        self.assertEqual(redirected.get_method(), 'HEAD')


if __name__ == '__main__':
    unittest.main()
