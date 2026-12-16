# ReadyLog MVP engine

Standard-library only (Python 3.11+). No install needed.

```bash
python3 -m unittest discover -s tests -v   # 16 tests
python3 finance_model.py                   # 3 scenarios (0.6 / 1.0 / 1.3)
python3 finance_model.py 0.8               # custom scale
```

| Module | Role |
|---|---|
| `readylog/rubric.py` | Korean 5-dimension rubric, version hash, readiness index |
| `readylog/signals.py` | Transcript signals + verification that AI quotes exist in the transcript |
| `readylog/ledger.py` | Append-only hash-chained evidence ledger |
| `readylog/attest.py` | HMAC-signed, expiring post-exit check-in tokens |
| `readylog/report.py` | Cohort KPIs with explicit numerator/denominator |
| `finance_model.py` | 50-month revenue/cost model used in the business plan |
