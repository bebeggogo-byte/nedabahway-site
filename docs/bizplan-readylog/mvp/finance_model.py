"""Month-by-month revenue/cost model for ReadyLog (months 1-50).

All drivers are assumptions written as milestone targets; values between
milestones are linearly interpolated. Run:  python3 finance_model.py [scale]
scale multiplies customer-count drivers (e.g. 0.6 pessimistic, 1.3 optimistic).
Units: KRW 10,000 (만원).
"""
import sys

MONTHS = range(1, 51)
MILESTONES = (1, 3, 6, 9, 12, 15, 20, 30, 40, 50)


def interp(points: dict[int, float], m: int) -> float:
    keys = sorted(points)
    if m <= keys[0]:
        return points[keys[0]] if m >= keys[0] else 0.0
    for a, b in zip(keys, keys[1:]):
        if a <= m <= b:
            return points[a] + (points[b] - points[a]) * (m - a) / (b - a)
    return points[keys[-1]]


# ---- price assumptions (만원) ----
PRICE = {
    "program_session": 50,      # facilitated workshop fee per session
    "cohort_pack": 300,         # one cohort (<=30 people, 12 weeks), one-off
    "org_sub_month": 50,        # avg institutional annual sub 600만/yr -> monthly
    "regional_month": 5000 / 12,  # regional / metro contract 5,000만/yr
    "b2c_month": 0.99,          # 9,900 KRW / month
    "rater_cert": 30,           # certified rater/instructor course per person
    "report_service": 200,      # outcome report / data service per engagement
}

# ---- volume drivers (milestone targets) ----
DRIVERS = {
    "program_sessions": {1: 2, 3: 4, 6: 6, 12: 8, 20: 10, 30: 12, 50: 12},
    "cohort_packs": {6: 0, 7: 0.5, 9: 1, 12: 1.5, 15: 2, 20: 2, 50: 2},
    "org_subs": {9: 0, 10: 1, 12: 3, 15: 6, 20: 12, 30: 30, 40: 55, 50: 80},
    "regional": {29: 0, 30: 1, 40: 3, 50: 5},
    "b2c_subs": {14: 0, 15: 50, 20: 200, 30: 800, 40: 1500, 50: 2500},
    "report_services": {8: 0, 9: 0.5, 13: 1, 21: 2, 50: 2},
}
CERT_MONTHS = {m: (15 if m < 25 else 25) for m in range(13, 51, 3)}  # quarterly cohorts

# ---- cost assumptions (만원/월) ----
HEADCOUNT = [  # (start month, role, monthly fully-loaded cost)
    (1, "대표(최저 보수)", 250),
    (7, "풀스택 개발자", 450),
    (13, "대표 보수 정상화(+150)", 150),
    (13, "운영·CS 매니저", 350),
    (16, "교육콘텐츠·강사관리", 380),
    (21, "기관영업·파트너십", 400),
    (25, "풀스택 개발자 2", 500),
    (31, "AI/데이터 엔지니어", 600),
    (36, "기관영업 2", 400),
    (41, "고객성공(CS) 2", 350),
    (46, "CS 3·품질(채점 캘리브레이션)", 350),
]
OVERHEAD = {1: 80, 12: 150, 30: 400, 50: 700}     # office, accounting, insurance, legal, travel
OUTSOURCE_DEV = {1: 300, 6: 300, 7: 0}           # MVP outsourcing in months 1-6
INFRA = {1: 20, 12: 80, 30: 300, 50: 600}  # incl. security audit, backup, Korean cloud
MARKETING = {1: 30, 12: 150, 30: 500, 50: 900}
VAR_COST_PER_ACTIVE_LEARNER = 0.05               # STT+LLM ≈ 500 KRW / learner / month
LEARNERS_PER_SUB, LEARNERS_PER_PACK, LEARNERS_PER_REGIONAL = 100, 30, 800
PARTNER_SHARE_FROM = 13                          # from m13 half of sessions by partner instructors
PARTNER_FEE = 35


def month_row(m: int, scale: float) -> dict:
    d = {k: interp(v, m) * (scale if k != "program_sessions" else 1) for k, v in DRIVERS.items()}
    rev = {
        "program": d["program_sessions"] * PRICE["program_session"],
        "cohort": d["cohort_packs"] * PRICE["cohort_pack"],
        "subscription": d["org_subs"] * PRICE["org_sub_month"],
        "regional": d["regional"] * PRICE["regional_month"],
        "b2c": d["b2c_subs"] * PRICE["b2c_month"],
        "cert": CERT_MONTHS.get(m, 0) * scale * PRICE["rater_cert"],
        "report": d["report_services"] * PRICE["report_service"],
    }
    learners = (d["org_subs"] * LEARNERS_PER_SUB + d["cohort_packs"] * LEARNERS_PER_PACK
                + d["regional"] * LEARNERS_PER_REGIONAL + d["b2c_subs"])
    people = sum(c for s, _, c in HEADCOUNT if m >= s)
    partner = (d["program_sessions"] / 2 * PARTNER_FEE) if m >= PARTNER_SHARE_FROM else 0
    cost = {
        "people": people,
        "outsource": interp(OUTSOURCE_DEV, m) if m <= 6 else 0,
        "infra": interp(INFRA, m),
        "marketing": interp(MARKETING, m),
        "overhead": interp(OVERHEAD, m),
        "variable": learners * VAR_COST_PER_ACTIVE_LEARNER,
        "partner": partner,
    }
    r, c = sum(rev.values()), sum(cost.values())
    recurring = rev["subscription"] + rev["regional"] + rev["b2c"]
    return {"m": m, "rev": rev, "cost": cost, "revenue": r, "costs": c, "op": r - c,
            "recurring": recurring, "learners": learners, "orgs": d["org_subs"] + d["regional"]}


def run(scale: float = 1.0) -> list[dict]:
    rows, cum_rev, cum_op = [], 0.0, 0.0
    for m in MONTHS:
        row = month_row(m, scale)
        cum_rev += row["revenue"]
        cum_op += row["op"]
        row["cum_revenue"], row["cum_op"] = cum_rev, cum_op
        rows.append(row)
    return rows


def breakeven(rows: list[dict]) -> int | None:
    """First month from which monthly operating profit stays >= 0 for 3 months."""
    for i, r in enumerate(rows[:-2]):
        if all(x["op"] >= 0 for x in rows[i:i + 3]):
            return r["m"]
    return None


def fmt(v: float) -> str:
    return f"{v:,.0f}"


def print_report(scale: float) -> None:
    rows = run(scale)
    print(f"## scale={scale}  (단위: 만원)\n")
    print("| 개월 | 월매출 | 반복매출(MRR) | 월비용 | 월영업손익 | 누적매출 | 누적영업손익 | 활성학습자 | 유료기관 |")
    print("|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for r in rows:
        if r["m"] in MILESTONES:
            print(f"| {r['m']} | {fmt(r['revenue'])} | {fmt(r['recurring'])} | {fmt(r['costs'])} | "
                  f"{fmt(r['op'])} | {fmt(r['cum_revenue'])} | {fmt(r['cum_op'])} | "
                  f"{fmt(r['learners'])} | {r['orgs']:.0f} |")
    print()
    for y in range(1, 5):
        seg = [r for r in rows if (y - 1) * 12 < r["m"] <= y * 12]
        print(f"- {y}차년도(M{(y-1)*12+1}-{y*12}) 매출 {fmt(sum(r['revenue'] for r in seg))}, "
              f"영업손익 {fmt(sum(r['op'] for r in seg))}")
    trough = min(rows, key=lambda r: r["cum_op"])
    print(f"- 최대 누적적자(필요자금) {fmt(trough['cum_op'])} @M{trough['m']}")
    print(f"- 월 손익분기 진입 M{breakeven(rows)}")
    m50 = rows[-1]
    mix = {k: round(v / m50['revenue'] * 100) for k, v in m50["rev"].items()}
    print(f"- M50 매출 구성(%) {mix}  · ARR(반복매출×12) {fmt(m50['recurring'] * 12)}\n")


if __name__ == "__main__":
    for s in ([float(sys.argv[1])] if len(sys.argv) > 1 else [0.6, 1.0, 1.3]):
        print_report(s)
