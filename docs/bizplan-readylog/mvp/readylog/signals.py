"""Deterministic Korean transcript signals and AI-output verification.

These signals never produce the final score. They (1) give raters/LLM objective
evidence, and (2) reject AI feedback whose quotes do not exist in the transcript.
"""
import re
from dataclasses import dataclass, field

FILLERS = ("어", "음", "그", "저기", "약간", "되게", "이제", "뭔가", "그러니까")
HEDGES = ("것 같습니다", "것 같아요", "잘은 모르겠지만", "아마", "어떻게 보면", "좀")
OWNERSHIP = ("저는", "제가")
STAR_MARKERS = {
    "situation": ("당시", "상황", "때"),
    "task": ("목표", "과제", "맡", "역할"),
    "action": ("했습니다", "진행", "만들", "제안"),
    "result": ("결과", "늘었", "줄었", "달성", "%", "명", "건"),
}
NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)?\s*(?:%|명|건|개|시간|일|주|개월|만원|원|배|회)?")
HANGUL_RE = re.compile(r"[가-힣]")

# @MX:NOTE: [AUTO] Comfortable Korean interview rate band in syllables/minute.
# Initial guess only; recalibrate from pilot recordings before use.
SPM_BAND = (220, 320)


@dataclass
class Signals:
    syllables: int
    syllables_per_minute: float | None
    filler_count: int
    hedge_count: int
    ownership_count: int
    number_count: int
    star_coverage: dict = field(default_factory=dict)
    pace_flag: str = "unknown"


def _count_tokens(text: str, words: tuple) -> int:
    tokens = re.findall(r"[가-힣]+", text)
    return sum(1 for t in tokens if t in words)


def _count_phrases(text: str, phrases: tuple) -> int:
    return sum(text.count(p) for p in phrases)


def extract(transcript: str, duration_sec: float | None = None) -> Signals:
    syllables = len(HANGUL_RE.findall(transcript))
    spm = round(syllables / (duration_sec / 60), 1) if duration_sec else None
    if spm is None:
        pace = "unknown"
    elif spm < SPM_BAND[0]:
        pace = "slow"
    elif spm > SPM_BAND[1]:
        pace = "fast"
    else:
        pace = "ok"
    return Signals(
        syllables=syllables,
        syllables_per_minute=spm,
        filler_count=_count_tokens(transcript, FILLERS),
        hedge_count=_count_phrases(transcript, HEDGES),
        ownership_count=_count_phrases(transcript, OWNERSHIP),
        number_count=len([m for m in NUMBER_RE.findall(transcript) if m.strip()]),
        star_coverage={k: any(m in transcript for m in v) for k, v in STAR_MARKERS.items()},
        pace_flag=pace,
    )


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def verify_quotes(transcript: str, feedback: dict) -> list[str]:
    """Return a list of problems; empty list means the AI feedback is grounded.

    Every per-dimension evidence quote plus good/fix quotes must appear verbatim
    (whitespace-insensitive) in the transcript. Ungrounded feedback is rejected
    and routed to a human rater instead of being stored as a score.
    """
    problems = []
    t = _norm(transcript)
    quotes = []
    for dim, item in feedback.get("dimensions", {}).items():
        q = item.get("evidence_quote", "")
        if not q:
            problems.append(f"{dim}: evidence quote missing")
        quotes.append((dim, q))
    quotes += [("good_sentence", feedback.get("good_sentence", "")),
               ("fix_sentence", feedback.get("fix_sentence", ""))]
    for label, q in quotes:
        if q and _norm(q) not in t:
            problems.append(f"{label}: quote not found in transcript")
    return problems
