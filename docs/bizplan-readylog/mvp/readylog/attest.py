"""Signed check-in links for post-exit follow-up (30/60/90 days) and employer confirmation.

Tokens are HMAC-signed, carry no personal data, and expire. The secret must come
from the environment (never stored in code or the repo).
"""
import base64
import hashlib
import hmac
import json
import time

CHECKPOINTS = (30, 60, 90)


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def issue(secret: bytes, participant_id: str, purpose: str, ttl_days: int = 14,
          now: float | None = None) -> str:
    if purpose not in {"checkin-30", "checkin-60", "checkin-90", "employer-confirm"}:
        raise ValueError("invalid purpose")
    body = {"p": participant_id, "u": purpose, "exp": int((time.time() if now is None else now) + ttl_days * 86400)}
    raw = json.dumps(body, separators=(",", ":")).encode()
    sig = hmac.new(secret, raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(sig)}"


def verify(secret: bytes, token: str, now: float | None = None) -> dict:
    try:
        raw_s, sig_s = token.split(".")
        raw, sig = _unb64(raw_s), _unb64(sig_s)
    except ValueError as e:
        raise ValueError("malformed token") from e
    if not hmac.compare_digest(sig, hmac.new(secret, raw, hashlib.sha256).digest()):
        raise ValueError("bad signature")
    body = json.loads(raw)
    if body["exp"] < (time.time() if now is None else now):
        raise ValueError("expired")
    return body


def schedule(exit_epoch: float) -> list[tuple[str, float]]:
    """Send times for the three post-exit check-ins."""
    return [(f"checkin-{d}", exit_epoch + d * 86400) for d in CHECKPOINTS]
