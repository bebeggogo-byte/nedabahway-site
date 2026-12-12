"""Append-only evidence ledger: one practice session = one evidence record.

Each record carries session id, timestamp, rubric version/hash, rater type and
the hash of the previous record. Tampering with any past record breaks verify().
"""
import hashlib
import json
import uuid
from datetime import datetime, timezone

from . import rubric

GENESIS = "0" * 64


def _digest(record: dict) -> str:
    body = {k: v for k, v in record.items() if k != "hash"}
    return hashlib.sha256(json.dumps(body, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


class Ledger:
    def __init__(self) -> None:
        self.records: list[dict] = []

    # @MX:ANCHOR: [AUTO] Single write path for all evidence records.
    # @MX:REASON: Reports, attestations and audits all depend on this chain invariant.
    def append(self, kind: str, participant_id: str, cohort_id: str, payload: dict,
               rater: str = "ai", at: str | None = None) -> dict:
        if kind not in {"session", "attestation", "rating"}:
            raise ValueError(f"unknown record kind: {kind}")
        record = {
            "id": str(uuid.uuid4()),
            "kind": kind,
            "participant_id": participant_id,
            "cohort_id": cohort_id,
            "at": at or datetime.now(timezone.utc).isoformat(),
            "rubric_version": rubric.RUBRIC_VERSION,
            "rubric_hash": rubric.RUBRIC_HASH,
            "rater": rater,
            "payload": payload,
            "prev": self.records[-1]["hash"] if self.records else GENESIS,
        }
        record["hash"] = _digest(record)
        self.records.append(record)
        return record

    def verify(self) -> bool:
        prev = GENESIS
        for r in self.records:
            if r["prev"] != prev or _digest(r) != r["hash"]:
                return False
            prev = r["hash"]
        return True

    def sessions(self, cohort_id: str | None = None) -> list[dict]:
        return [r for r in self.records
                if r["kind"] == "session" and (cohort_id is None or r["cohort_id"] == cohort_id)]

    def to_jsonl(self) -> str:
        return "\n".join(json.dumps(r, ensure_ascii=False) for r in self.records)
