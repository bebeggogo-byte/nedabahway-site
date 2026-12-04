# 검색·AI 준비 상태 기술 진단서: www.nedabah.org

- 진단일: 2026-12-04T14:34:10+00:00 · 도구: seo-aeo-geo-checkup 1.0.0
- 대상: https://www.nedabah.org/ · 종합 93 / 100 · 치명 실패: 없음
- 경로별: SEO 96 (좋음) · AEO 88 (좋음) · GEO 100 (좋음)

## 1. 범위와 방법

- 본 것: 첫 화면 HTML, 브라우저 렌더링 결과(가능할 때), robots.txt, 사이트맵(표본 12개), llms.txt, 응답 헤더, 검색 로봇 3종과 AI 검색 로봇 4종의 User-Agent로 실제 접속
- 보지 않은 것: 하위 페이지 전수, 성능 실측, 내용 품질, 웹마스터 도구 등록 상태(계정 필요), IP까지 검증하는 방화벽 규칙
- 판정 원칙: 측정 근거가 있는 것만 판정, 측정하지 못한 항목은 점수에서 제외, 치명(S1) 실패가 있으면 해당 경로 점수 상한 40
- 재현: `python3 checkup.py www.nedabah.org`

## 2. 이슈 목록

| ID | 규칙 | 심각도 | 상태 | 항목 | 담당 | 경로 |
|---|---|---|---|---|---|---|
| NEDABAH-01 | Q1 | S3 보통 | 실패 | 질문과 답 구성이 있다 | 직원(콘텐츠 담당) | AEO |
| NEDABAH-02 | C2 | S3 보통 | 부분 | meta description이 적절하다 | 직원(콘텐츠 담당) | SEO, AEO |
| NEDABAH-03 | H3 | S3 보통 | 부분 | 보안 헤더와 버전 노출 | 호스팅·서버 관리자 | 보안 |
| NEDABAH-04 | H4 | S4 낮음 | 부분 | 이미지 설명(alt) | 직원(콘텐츠 담당) | SEO |

## 3. 이슈 카드

### NEDABAH-01 질문과 답 구성이 있다

- 심각도: S3 보통 · 담당: 직원(콘텐츠 담당) · 경로: AEO
- 쉬운 설명: 손님이 자주 묻는 질문에 바로 답하는 구성이 없습니다. 답변 엔진이 뽑아 갈 문장이 부족합니다.
- 측정 근거: FAQ 구조화 데이터 없음, 질문형 소제목 0개
- 요청 조치: 자주 묻는 질문 5개와 짧은 답을 질문형 소제목으로 넣어 주세요(가격, 위치, 시간, 대상, 차별점).
- 완료 기준: 질문형 소제목 2개 이상 또는 FAQPage 구조화 데이터
- 검수 방법: `이 점검을 다시 실행해 Q1 통과 확인`

### NEDABAH-02 meta description이 적절하다

- 심각도: S3 보통 · 담당: 직원(콘텐츠 담당) · 경로: SEO, AEO
- 쉬운 설명: 검색 결과 제목 아래 설명 문구가 없거나 길이가 맞지 않습니다.
- 측정 근거: description 표시 폭 214: 제주 서귀포의 교육 비영리단체 네다바웨이(NEDABAHWAY). 청소년 진로교육, 청년 취업 컨설팅(데이터 분석 기반 면접·자…
- 요청 조치: 설명 문구(meta description)를 한글 40~80자로, 지역·서비스·강점이 앞에 오게 다시 써 주세요.
- 완료 기준: description 표시 폭 50~160
- 검수 방법: `이 점검을 다시 실행해 C2 통과 확인`

### NEDABAH-03 보안 헤더와 버전 노출

- 심각도: S3 보통 · 담당: 호스팅·서버 관리자 · 경로: 보안
- 쉬운 설명: 보안 설정(보안 헤더) 일부가 빠져 있거나 서버 정보가 드러납니다.
- 측정 근거: 빠진 헤더: strict-transport-security, content-security-policy, x-content-type-options, x-frame-options, referrer-policy; 버전 노출: 없음
- 요청 조치: 보안 헤더 5종(HSTS, CSP, nosniff, X-Frame-Options, Referrer-Policy)을 넣고 서버 버전 노출을 꺼 주세요.
- 완료 기준: 보안 헤더 5종 존재, 버전 노출 없음
- 검수 방법: `curl -sI https://www.nedabah.org/`

### NEDABAH-04 이미지 설명(alt)

- 심각도: S4 낮음 · 담당: 직원(콘텐츠 담당) · 경로: SEO
- 쉬운 설명: 사진 설명(alt)이 빠진 이미지가 있습니다.
- 측정 근거: 이미지 16개 중 alt 없음 7개
- 요청 조치: 정보를 담은 사진마다 무엇을 보여 주는지 짧은 설명(alt)을 넣어 주세요.
- 완료 기준: 정보 이미지 전부 alt 있음
- 검수 방법: `이 점검을 다시 실행해 H4 통과 확인`

## 4. 통과 항목

- R1S robots.txt가 검색 로봇을 막지 않는다: robots.txt 200; 막힌 검색 로봇: 없음
- R1A robots.txt가 AI 검색 로봇을 막지 않는다: robots.txt 200; 막힌 AI 검색 로봇: 없음
- R2S 검색 로봇이 실제로 접속된다(방화벽·CDN): Googlebot 200, Yeti 200, Bingbot 200
- R2A AI 검색 로봇이 실제로 접속된다(방화벽·CDN): OAI-SearchBot 200, ChatGPT-User 200, Claude-SearchBot 200, PerplexityBot 200
- R3 사이트맵이 있고 robots.txt에 연결돼 있다: https://www.nedabah.org/sitemap.xml → 200, 주소 57개, robots.txt 연결 예
- R5 사이트맵 주소가 열리고 막혀 있지 않다: 표본 12개 중 robots 차단 0개, 200 아닌 응답 0개
- R4 noindex·nosnippet이 없다: robots 지시어: 없음
- B1 자바스크립트 없이 본문이 읽힌다: 원본 HTML 글자 7986 / 브라우저 렌더링 4073 = 196%
- B2 대표 제목(H1)이 하나다: H1 1개: 사람들과 함께, 자립을 위한 행복한 성장 — 네다바웨이 김창환 강사
- C1 title이 있고 잘리지 않는다: title 표시 폭 60: 네다바웨이 NEDABAHWAY — 제주 진로·취업·자립 교육 비영리단체
- C3 canonical이 있다: canonical: https://www.nedabah.org/
- C4 공유 이미지(og:image)가 있다: og:image: https://www.nedabah.org/assets/og-default.jpg
- D1 기관·업체 구조화 데이터가 올바르다: JSON-LD 1개, 문법 오류 0개, 타입: AdministrativeArea, Country, EducationalOrganization, NGO, Offer, OfferCatalog, Person, PostalAddress
- E1 llms.txt가 있다: /llms.txt → 200
- H1 HTTPS와 모바일 설정: 주소 https://www.nedabah.org/, viewport 있음

## 5. 측정하지 못한 항목과 참고

- 참고: 학습 전용 로봇 차단(감점 없음, 운영자 선택): 없음
- 운영자 확인 필요: 네이버 서치어드바이저에 사이트가 등록돼 있는지 (소유 확인 태그 못 찾음, 파일 방식일 수도 있음)
- 운영자 확인 필요: Bing 웹마스터 도구에 등록돼 있는지 (ChatGPT 검색이 Bing 색인을 많이 씁니다; 확인 태그 발견)
- 운영자 확인 필요: 구글 서치 콘솔에 등록돼 있는지 (확인 태그 발견)
- 운영자 확인 필요: 네이버 플레이스·지도 정보(상호, 주소, 전화)가 홈페이지와 똑같은지

## 6. 검수와 재진단

1. 작업자는 이슈 ID마다 완료 기준을 충족한 근거(명령 결과나 화면)를 남깁니다.
2. 발주자는 같은 도구로 다시 점검해 해당 규칙이 통과인지 확인합니다.
3. 치명(S1) 이슈가 하나라도 남으면 검수 불합격입니다.
4. 배포 1주 뒤 다시 점검해 새로 나빠진 항목이 없는지 확인합니다.
5. 검색 순위와 AI 답변 노출은 외부 서비스의 판단이라 계약 대상이 아닙니다.
