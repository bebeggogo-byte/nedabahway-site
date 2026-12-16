# 홈페이지 검색·AI 노출 건강검진 (SEO · AEO · GEO)

사이트 이름만 넣으면 간단히 진단하고, 대표님이 **직원·제작사·서버 관리자·컨설턴트에게 그대로 복사해 보낼 문장**까지 만들어 주는 Claude 스킬입니다.

| 경로 | 뜻 | 보는 것 |
|---|---|---|
| SEO 검색엔진 최적화 | 검색 결과 목록에 나오는가 | robots.txt, 사이트맵, 제목·설명, HTTPS |
| AEO 답변 엔진 최적화 | 질문에 대한 바로 답에 뽑히는가 | FAQ·질문형 소제목, 정보표(JSON-LD) |
| GEO 생성형 AI 최적화 | ChatGPT·Gemini·Perplexity가 출처로 인용하는가 | AI 검색 로봇 허용, 방화벽 차단, 로봇이 보는 글자, llms.txt |

## 설치

**Claude Code (권장)**

```bash
git clone <이 저장소 주소>
cp -r <저장소>/skills/seo-aeo-geo-checkup ~/.claude/skills/
```

프로젝트 안에서만 쓰려면 `.claude/skills/` 아래에 복사합니다.

**claude.ai**: 이 폴더를 zip으로 묶어 설정의 스킬(Skills)에서 업로드합니다. 단, claude.ai 실행 환경은 외부 사이트 접속이 막혀 있을 수 있어 Claude Code나 내 컴퓨터에서 쓰는 것을 권합니다.

필요한 것: Python 3.9 이상(추가 설치 없음). Playwright가 있으면 로봇이 보는 글자와 화면 글자를 비교합니다.

## 사용법

Claude에게 이렇게만 말하면 됩니다.

> 우리 홈페이지 example.co.kr 진단해줘

직접 실행:

```bash
python3 scripts/checkup.py example.co.kr
python3 scripts/checkup.py example.co.kr --no-render   # 브라우저 비교 생략
```

## 결과물

`checkup-results/<도메인>-<날짜>/` 폴더에 파일 세 개가 생기고, Claude가 이를 바탕으로 마케팅 진단서를 하나 더 씁니다(Claude 안에서 실행할 때).

| 파일 | 누가 보나 | 내용 |
|---|---|---|
| `owner-summary.md` | 대표님 | 한 줄 결론, 세 경로 상태, 지금 할 일 3개, **담당자별로 복사할 문장**, 직접 확인할 것 |
| `handoff.md` | 직원·제작사·컨설턴트 | 이슈 번호(예: EXAMPLE-01), 근거, 완료 기준, 검수 명령 |
| `raw.json` | 개발자 | 측정값 전체 (마케팅 사실: 검색결과 이름표, 요금·시간·전화, 연결된 채널, 외국어) |
| `marketing-brief.md` | 마케팅 업체·SNS 담당 | 컨설턴트 관점 진단: 강점·약점, 방향성, **업체용 의뢰서와 SNS 운영 기준(복사용)**, 업체 고를 때 주의할 점, 물어볼 질문, 월간 점검표 |

예시는 `examples/`에 있습니다. 맡기는 방법은 `references/request-guide.md`, 규칙 전체는 `references/rules.md`를 보세요.

## 이 점검이 하지 않는 것

하위 페이지 전체 크롤링, 속도 실측, 글 내용의 질, 실제 순위·AI 인용 여부, 계정이 필요한 등록 상태(네이버·구글·Bing)는 보지 않습니다. 점수는 점검한 항목 안에서의 준비 정도이며 순위를 보장하지 않습니다.

## 테스트

```bash
python3 -m unittest discover -s tests
```

## 라이선스

MIT
