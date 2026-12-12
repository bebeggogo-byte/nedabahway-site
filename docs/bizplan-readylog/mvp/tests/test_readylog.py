import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from readylog import attest, rubric, signals  # noqa: E402
from readylog.ledger import Ledger  # noqa: E402
from readylog.report import cohort_report  # noqa: E402
import finance_model  # noqa: E402

ANSWER = ("저는 당시 물류센터에서 신입 교육을 맡았습니다. 목표는 이탈을 줄이는 것이었고 "
          "제가 체크리스트를 만들어 진행했습니다. 결과적으로 3개월 이탈자가 12명에서 5명으로 줄었습니다. "
          "음 어 그 부분은 좀 아쉬웠던 것 같습니다.")


def s(c, f, p, e, r):
    return {"clarity": c, "confidence": f, "pacing": p, "engagement": e, "persuasiveness": r}


class RubricTest(unittest.TestCase):
    def test_readiness(self):
        self.assertEqual(rubric.readiness(s(3, 3, 3, 3, 3)), 60.0)
        self.assertEqual(rubric.readiness(s(5, 5, 5, 5, 5)), 100.0)

    def test_readiness_rejects_bad_input(self):
        with self.assertRaises(ValueError):
            rubric.readiness({"clarity": 3})
        with self.assertRaises(ValueError):
            rubric.readiness(s(6, 3, 3, 3, 3))

    def test_hash_is_stable_and_sensitive(self):
        h = rubric.rubric_hash()
        self.assertEqual(h, rubric.RUBRIC_HASH)
        rubric.ANCHORS["pacing"][3] += "x"
        try:
            self.assertNotEqual(h, rubric.rubric_hash())
        finally:
            rubric.ANCHORS["pacing"][3] = rubric.ANCHORS["pacing"][3][:-1]


class SignalsTest(unittest.TestCase):
    def test_extract(self):
        sig = signals.extract(ANSWER, duration_sec=30)
        self.assertGreaterEqual(sig.filler_count, 3)
        self.assertGreaterEqual(sig.hedge_count, 2)
        self.assertGreaterEqual(sig.ownership_count, 2)
        self.assertGreaterEqual(sig.number_count, 3)
        self.assertTrue(all(sig.star_coverage.values()))
        self.assertIn(sig.pace_flag, {"slow", "ok", "fast"})

    def test_pace_unknown_without_duration(self):
        self.assertEqual(signals.extract(ANSWER).pace_flag, "unknown")

    def test_verify_quotes_accepts_grounded(self):
        fb = {"dimensions": {"persuasiveness": {"score": 4, "evidence_quote": "12명에서 5명으로 줄었습니다"}},
              "good_sentence": "제가 체크리스트를 만들어 진행했습니다", "fix_sentence": "좀 아쉬웠던 것 같습니다"}
        self.assertEqual(signals.verify_quotes(ANSWER, fb), [])

    def test_verify_quotes_rejects_hallucination(self):
        fb = {"dimensions": {"clarity": {"score": 5, "evidence_quote": "매출을 200% 올렸습니다"},
                             "pacing": {"score": 3, "evidence_quote": ""}}}
        probs = signals.verify_quotes(ANSWER, fb)
        self.assertEqual(len(probs), 2)


class LedgerReportTest(unittest.TestCase):
    def build(self):
        lg = Ledger()
        lg.append("session", "p1", "c1", {"phase": "baseline", "scores": s(2, 2, 2, 2, 2)})
        lg.append("session", "p1", "c1", {"phase": "practice", "scores": s(3, 3, 2, 3, 3)})
        lg.append("session", "p1", "c1", {"phase": "exit", "scores": s(4, 4, 3, 3, 4)})
        lg.append("session", "p2", "c1", {"phase": "baseline", "scores": s(3, 3, 3, 3, 3)})
        lg.append("session", "p2", "c1", {"phase": "exit", "scores": s(3, 3, 3, 3, 3)})
        lg.append("attestation", "p1", "c1", {"purpose": "checkin-30", "employed": True,
                                               "employer_confirmed": True})
        lg.append("attestation", "p1", "c1", {"purpose": "checkin-90", "employed": True})
        return lg

    def test_chain_and_tamper(self):
        lg = self.build()
        self.assertTrue(lg.verify())
        lg.records[1]["payload"]["scores"]["clarity"] = 5
        self.assertFalse(lg.verify())

    def test_unknown_kind(self):
        with self.assertRaises(ValueError):
            Ledger().append("note", "p", "c", {})

    def test_report(self):
        rep = cohort_report(self.build(), "c1", ["p1", "p2", "p3"])
        self.assertEqual(rep["participation"], {"num": 2, "den": 3, "rate": 0.667})
        self.assertEqual(rep["completion"]["num"], 2)
        self.assertEqual(rep["improvers_10pct"], {"num": 1, "den": 2, "rate": 0.5})
        self.assertEqual(rep["dimensions"]["clarity"]["delta"], 1.0)
        self.assertEqual(rep["employment_confirmed"]["rate"], 1.0)
        self.assertEqual(rep["retention_90d"]["rate"], 1.0)
        self.assertTrue(rep["ledger_intact"])

    def test_report_empty_cohort(self):
        rep = cohort_report(Ledger(), "none", [])
        self.assertIsNone(rep["participation"]["rate"])
        self.assertEqual(rep["dimensions"], {})


class AttestTest(unittest.TestCase):
    KEY = b"test-only-secret"

    def test_roundtrip(self):
        tok = attest.issue(self.KEY, "p1", "checkin-30", now=1000)
        self.assertEqual(attest.verify(self.KEY, tok, now=2000)["p"], "p1")

    def test_tamper_expiry_and_purpose(self):
        tok = attest.issue(self.KEY, "p1", "checkin-30", ttl_days=1, now=0)
        with self.assertRaises(ValueError):
            attest.verify(b"other", tok, now=10)
        with self.assertRaises(ValueError):
            attest.verify(self.KEY, tok, now=2 * 86400)
        with self.assertRaises(ValueError):
            attest.verify(self.KEY, "garbage", now=0)
        with self.assertRaises(ValueError):
            attest.issue(self.KEY, "p1", "marketing")

    def test_schedule(self):
        self.assertEqual([p for p, _ in attest.schedule(0)], ["checkin-30", "checkin-60", "checkin-90"])


class FinanceTest(unittest.TestCase):
    def test_interp(self):
        self.assertEqual(finance_model.interp({1: 0, 3: 10}, 2), 5)
        self.assertEqual(finance_model.interp({5: 4}, 2), 0.0)
        self.assertEqual(finance_model.interp({1: 1, 3: 3}, 99), 3)

    def test_model_runs_and_scales(self):
        base, low = finance_model.run(1.0), finance_model.run(0.6)
        self.assertEqual(len(base), 50)
        self.assertGreater(base[-1]["cum_revenue"], low[-1]["cum_revenue"])
        self.assertIsNotNone(finance_model.breakeven(base))


if __name__ == "__main__":
    unittest.main()
