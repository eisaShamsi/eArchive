import datetime as dt
import unittest
from update_community import records


class CommunityNews(unittest.TestCase):
    def test_headline_publication_and_origin(self):
        item = """<item><link>https://press.example/story?utm_source=rss</link>
            <title>حفل تخريج دفعة جديدة</title><pubDate>Wed, 02 Dec 2026 10:00:00 GMT</pubDate>
            <description>متن المقال لا يُنشر هنا</description></item>"""
        invalid = [item.replace("press.example", "other.example"),
                   item.replace("حفل تخريج دفعة جديدة", "حالة الطقس"),
                   item.replace("2026", "2027")]
        raw = ("<rss><channel>" + item + "".join(invalid) + "</channel></rss>").encode()
        rows = list(records(raw, "https://press.example/", "press", "ara", dt.date(2026, 12, 26)))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["url"], "https://press.example/story")
        self.assertEqual(rows[0]["topic"], "تخرج")
        self.assertNotIn("description", rows[0])

    def test_bad_feed(self):
        for raw in (b"<!DOCTYPE html><html/>", b"<rss><channel/></rss>"):
            with self.assertRaises(ValueError):
                list(records(raw, "https://press.example/", "press", "ara", dt.date.today()))
