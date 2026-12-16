"""Korean 5-dimension communication rubric (versioned).

Every score stored in the ledger references RUBRIC_VERSION and RUBRIC_HASH so an
auditor can prove which anchor text was used for a given number.
"""
import hashlib
import json

RUBRIC_VERSION = "ko-5d-v0.1"

LEVELS = {1: "Emerging", 2: "Developing", 3: "Competent", 4: "Proficient", 5: "Master"}

# Anchor text per dimension and level (Korean draft, must be calibrated with
# at least 2 human raters on 10+ real recordings before production use).
ANCHORS = {
    "clarity": {
        1: "요지를 알 수 없음. 듣는 사람이 되물어야 함",
        2: "요지는 있으나 부연에 파묻혀 한 번에 안 잡힘",
        3: "한 번 듣고 요지를 다시 말할 수 있음. 구조가 보임",
        4: "첫 문장에서 결론이 잡히고, 근거가 순서대로 붙음",
        5: "어떤 질문에도 즉시 구조화. 꼬리질문에서도 요지가 흔들리지 않음",
    },
    "confidence": {
        1: "말끝 흐림·중간에 다시 시작·자기축소 표현 반복",
        2: "확신 표현이 있으나 변명조가 섞임",
        3: "안정된 음량, 끝맺음이 깔끔함",
        4: "자기 경험을 소유하는 표현('제가 했습니다')이 일관됨",
        5: "압박·모르는 질문에서도 정직하게 인정 후 전환",
    },
    "pacing": {
        1: "너무 빨라 내용을 놓치거나, 정체되어 지루함",
        2: "부분적으로 따라오나 핵심에서 빨라짐",
        3: "애쓰지 않고 따라올 수 있는 안정적 속도",
        4: "핵심에서 느려지고 짧은 멈춤으로 세팅",
        5: "처음부터 끝까지 속도·멈춤이 내용을 받침. 꼬리질문에도 유지",
    },
    "engagement": {
        1: "준비한 문장 암송. 질문과 무관한 답",
        2: "질문에는 맞으나 단조롭고 반응이 없음",
        3: "질문에 맞게 반응하고 대화로 진행",
        4: "상대 반응을 읽고 표현을 조정",
        5: "상황·상대에 따라 즉흥적으로 조율",
    },
    "persuasiveness": {
        1: "형용사만('성실합니다') 또는 근거 없음",
        2: "사례는 있으나 결과·수치가 없어 약함",
        3: "구체적 사례 1개와 결과를 제시",
        4: "결과를 수치로 제시하고 직무 가치와 연결",
        5: "예상 반론까지 선제적으로 다루며 가치를 논증",
    },
}

DIMENSIONS = tuple(ANCHORS.keys())


def rubric_hash() -> str:
    """Stable SHA-256 of the anchor text; changes whenever any anchor changes."""
    payload = json.dumps({"v": RUBRIC_VERSION, "a": ANCHORS}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


RUBRIC_HASH = rubric_hash()


def readiness(scores: dict) -> float:
    """Internal-only readiness index: mean of 5 dimensions x 20 (0-100).

    Not for external reporting; external reports use per-dimension deltas.
    """
    missing = [d for d in DIMENSIONS if d not in scores]
    if missing:
        raise ValueError(f"missing dimensions: {missing}")
    for d in DIMENSIONS:
        if scores[d] not in LEVELS:
            raise ValueError(f"{d} must be an integer 1-5, got {scores[d]!r}")
    return round(sum(scores[d] for d in DIMENSIONS) / len(DIMENSIONS) * 20, 1)
