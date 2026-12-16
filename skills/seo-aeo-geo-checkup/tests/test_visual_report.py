import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import visual_report as v  # noqa: E402


def sample():
    return {"url": "https://x.kr", "final_url": "https://x.kr", "checked_at": "2026-12-04T00:00:00+00:00",
            "lenses": {k: {"score": 40, "state": "위험"} for k in ("SEO", "AEO", "GEO")},
            "items": [{"rule": "B1", "title": "t", "status": "fail", "evidence": "원본 0 <script>"},
                      {"rule": "R1S", "title": "t", "status": "pass", "evidence": "ok"}],
            "owner_checks": ["구글 서치 콘솔 등록"],
            "marketing": {"title": "", "text_excerpt": "<2024 중문데이> 초대 2021.07.06", "channels": {}}}


class VisualReportTest(unittest.TestCase):
    def test_stale_news_flags_old_years_only(self):
        self.assertTrue(v.stale_news("2024 중문데이 안내", 2026))
        self.assertEqual(v.stale_news("2025 겨울 축제", 2026), [])
        self.assertEqual(v.stale_news("소식 없음", 2026), [])

    def test_stale_news_ignores_copyright_and_registration(self):
        for t in ("COPYRIGHT (C) 2003- 서귀포잠수함.", "ill@x.kr © 2021 by Graphic", "바로가기 © 2024 SANRIO CO",
                  "통신판매업신고번호: 제2019-제주애월-0018"):
            self.assertEqual(v.stale_news(t, 2026), [], t)

    def test_render_escapes_and_has_no_scripts(self):
        out = v.render(sample(), "<b>상호</b>", [{"name": "A", "SEO": 80, "AEO": 70, "GEO": 90}], 2026)
        self.assertNotIn("<script", out)
        self.assertIn("&lt;b&gt;상호", out)
        self.assertIn("첫 화면 오래된 소식 바꾸기", out)
        self.assertIn("비교 업체 1곳", out)


if __name__ == "__main__":
    unittest.main()
