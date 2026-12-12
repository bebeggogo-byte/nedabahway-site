"""Offline unit tests for checkup.py (no network)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import checkup as c  # noqa: E402


def result(statuses):
    items = [{"rule": r, "title": r, "status": s, "evidence": "test"} for r, s in statuses.items()]
    res = {"url": "https://www.example.co.kr/", "final_url": "https://www.example.co.kr/",
           "checked_at": "2026-12-04T00:00:00", "items": items, "info": [], "owner_checks": ["계정 확인"]}
    c.score(res)
    return res


class RobotsTest(unittest.TestCase):
    def test_longest_match_allow_wins(self):
        g = c.robots_groups("User-agent: *\nDisallow: /\nAllow: /$\nAllow: /blog/\n")
        self.assertTrue(c.robots_allowed(g, "Googlebot", "/"))
        self.assertTrue(c.robots_allowed(g, "Googlebot", "/blog/a"))
        self.assertFalse(c.robots_allowed(g, "Googlebot", "/admin"))

    def test_specific_group_overrides_star(self):
        g = c.robots_groups("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n")
        self.assertFalse(c.robots_allowed(g, "GPTBot"))
        self.assertTrue(c.robots_allowed(g, "OAI-SearchBot"))

    def test_shared_group_and_empty(self):
        g = c.robots_groups("User-agent: Yeti\nUser-agent: Bingbot\nDisallow: /\n")
        self.assertFalse(c.robots_allowed(g, "Yeti"))
        self.assertFalse(c.robots_allowed(g, "bingbot"))
        self.assertTrue(c.robots_allowed(c.robots_groups(""), "Googlebot"))


class HelperTest(unittest.TestCase):
    def test_display_width(self):
        self.assertEqual(c.display_width("abc"), 3)
        self.assertEqual(c.display_width("가나"), 4)

    def test_challenge(self):
        self.assertTrue(c.is_challenge(403, {}, ""))
        self.assertTrue(c.is_challenge(200, {"CF-Mitigated": "challenge"}, ""))
        self.assertFalse(c.is_challenge(200, {}, "<html>ok</html>"))


class ScoreTest(unittest.TestCase):
    def test_all_pass(self):
        res = result({r: "pass" for r in c.RULES})
        self.assertEqual(res["score"], 100)
        self.assertTrue(all(v["state"] == "좋음" for v in res["lenses"].values()))

    def test_s1_gate_caps_score_and_lens(self):
        s1 = next(r for r, v in c.RULES.items() if v[0] == "S1")
        st = {r: "pass" for r in c.RULES}
        st[s1] = "fail"
        res = result(st)
        self.assertLessEqual(res["score"], 40)
        self.assertIn(s1, res["gate_failures"])
        for lens in c.RULES[s1][2]:
            self.assertEqual(res["lenses"][lens]["state"], "위험")

    def test_unknown_excluded(self):
        st = {r: "pass" for r in c.RULES}
        st["Q1"] = "unknown"
        res = result(st)
        self.assertEqual(res["score"], 100)
        self.assertIn("Q1", res["unknown"])


class ReportTest(unittest.TestCase):
    def setUp(self):
        st = {r: "pass" for r in c.RULES}
        st.update(Q1="fail", H3="partial")
        self.res = result(st)

    def test_issue_ids_strip_www(self):
        ids = c._ids(self.res)
        self.assertTrue(all(v.startswith("EXAMPLE-") for v in ids.values()))
        self.assertEqual(len(ids), 2)

    def test_owner_summary_routes_to_owners(self):
        md = c.owner_summary(self.res)
        self.assertIn("한 줄 결론", md)
        self.assertIn(c.RULES["Q1"][1], md)
        self.assertIn(c.RULES["H3"][1], md)
        self.assertIn("계정 확인", md)

    def test_handoff_lists_every_issue(self):
        md = c.handoff(self.res)
        for rid in c._ids(self.res).values():
            self.assertIn(rid, md)


class MarketingTest(unittest.TestCase):
    def test_facts_from_html(self):
        html = ('<html lang="ko"><head><title>home | site01</title></head><body>'
                '<a href="https://www.instagram.com/x/">i</a><a href="https://booking.naver.com/b/1">r</a>'
                '<a href="tel:0647590088">call</a><h2>운영시간은요?</h2><p>입장료 10,000원 09:00 ~ 18:00</p>'
                '<p>제주도 서귀포시 안덕면 병악로 166</p><p>english / 中文</p></body></html>')
        p = c.Page()
        p.feed(html)
        m = c.marketing_facts(p, "https://x", p.visible_text(), None)
        self.assertIn("인스타그램", m["channels"])
        self.assertIn("네이버 예약", m["channels"])
        self.assertEqual(m["other_languages"], ["영어", "중국어"])
        self.assertTrue(m["tel_link"] and m["hours_mention"] and m["has_address_word"])
        self.assertEqual(m["price_mentions"], 1)
        self.assertEqual(m["html_lang"], "ko")

    def test_hreflang_codes_become_language_names(self):
        html = ('<html><head><link rel="alternate" hreflang="ko-KR" href="https://x/">'
                '<link rel="alternate" hreflang="x-default" href="https://x/">'
                '<link rel="alternate" hreflang="zh-Hans" href="https://x/zh/">'
                '<link rel="alternate" hreflang="en" href="https://x/en/"></head><body>안녕</body></html>')
        p = c.Page()
        p.feed(html)
        m = c.marketing_facts(p, "https://x", p.visible_text(), None)
        self.assertEqual(m["other_languages"], ["영어", "중국어"])


if __name__ == "__main__":
    unittest.main()
