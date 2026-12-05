"""Cohort outcome report computed only from ledger records (no manual re-entry).

KPI definitions (numerator / denominator) are explicit so a funder can audit them.
"""
from statistics import mean

from .ledger import Ledger
from .rubric import DIMENSIONS, readiness


def _first(records: list[dict], phase: str) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for r in records:
        if r["payload"].get("phase") == phase:
            if phase == "baseline":
                out.setdefault(r["participant_id"], r)
            else:  # latest exit wins
                out[r["participant_id"]] = r
    return out


def _ratio(num: int, den: int) -> dict:
    return {"num": num, "den": den, "rate": round(num / den, 3) if den else None}


def cohort_report(ledger: Ledger, cohort_id: str, enrolled: list[str]) -> dict:
    sessions = ledger.sessions(cohort_id)
    active = {r["participant_id"] for r in sessions}
    base, exit_ = _first(sessions, "baseline"), _first(sessions, "exit")
    paired = sorted(set(base) & set(exit_))

    dims = {}
    for d in DIMENSIONS:
        if paired:
            b = mean(base[p]["payload"]["scores"][d] for p in paired)
            e = mean(exit_[p]["payload"]["scores"][d] for p in paired)
            dims[d] = {"baseline": round(b, 2), "exit": round(e, 2), "delta": round(e - b, 2)}

    improvers = 0
    for p in paired:
        rb = readiness(base[p]["payload"]["scores"])
        re_ = readiness(exit_[p]["payload"]["scores"])
        if rb and (re_ - rb) / rb >= 0.10:
            improvers += 1

    att = [r for r in ledger.records if r["kind"] == "attestation" and r["cohort_id"] == cohort_id]
    employed = {r["participant_id"] for r in att if r["payload"].get("employed")}
    confirmed = {r["participant_id"] for r in att if r["payload"].get("employer_confirmed")}
    d90 = [r for r in att if r["payload"].get("purpose") == "checkin-90"]
    retained = {r["participant_id"] for r in d90 if r["payload"].get("employed")}

    return {
        "cohort_id": cohort_id,
        "participation": _ratio(len(active & set(enrolled)), len(enrolled)),
        "practice_intensity": round(len(sessions) / len(active), 2) if active else None,
        "completion": _ratio(len(set(exit_) & set(enrolled)), len(enrolled)),
        "dimensions": dims,
        "improvers_10pct": _ratio(improvers, len(paired)),
        "employment_confirmed": _ratio(len(confirmed & employed), len(employed)),
        "retention_90d": _ratio(len(retained), len({r["participant_id"] for r in d90})),
        "evidence_records": len(ledger.records),
        "ledger_intact": ledger.verify(),
    }
