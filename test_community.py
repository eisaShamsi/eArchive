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

    def test_atom_uses_publication_time_and_alternate_link(self):
        xml = b"""<feed xmlns="http://www.w3.org/2005/Atom">
          <entry><title>Jornada de limpieza en el barrio</title>
           <published>2021-01-03T15:00:00-04:00</published>
           <updated>2026-05-03T01:00:00Z</updated>
           <link rel="self" href="https://press.example/feed/story"/>
           <link href="https://press.example/noticias/3"/>
          </entry><entry><title>Fiestas patronales</title>
           <updated>2021-01-01</updated><link href="https://press.example/noticias/2"/>
          </entry>
        </feed>"""
        result = list(records(xml, "https://press.example/", "news", "spa", dt.date(2026, 12, 26)))
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["date"], "2021-01-03")
        self.assertEqual(result[0]["topic"], "مبادرات مجتمعية وتطوع")
        self.assertEqual(result[0]["url"], "https://press.example/noticias/3")

    def test_wordpress_article_and_international_terms(self):
        xml = """<rss><channel><item><title>学生の卒業式</title>
         <link>https://www.press.example/?p=34</link><pubDate>2020-10-02</pubDate>
         </item></channel></rss>"""
        def parse(text):
            return list(records(text.encode(), "https://press.example/", "press", "jpn", dt.date.today()))
        self.assertEqual(parse(xml)[0]["topic"], "تخرج")
        self.assertFalse(parse(xml.replace("?p=34", "?s=34")))
        self.assertFalse(parse(xml.replace("?p=34", "")))
