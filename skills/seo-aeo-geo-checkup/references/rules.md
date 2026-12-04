# 점검 규칙표

`scripts/checkup.py`의 `RULES`에서 자동 생성한 표입니다. 규칙을 바꾸면 이 표도 다시 만드세요.

심각도: S1 치명(점수 상한 40) · S2 높음 · S3 보통 · S4 낮음. `unknown`(측정 불가)은 점수에서 뺍니다.

| 규칙 | 항목 | 심각도 | 경로 | 가중치 | 담당 | 완료 기준 |
|---|---|---|---|---|---|---|
| R1S | robots.txt가 검색 로봇을 막지 않는다 | S1 | SEO | 3 | 제작사·개발자 | robots.txt에서 세 검색 로봇 모두 첫 화면('/') 접근 허용 |
| R1A | robots.txt가 AI 검색 로봇을 막지 않는다 | S1 | GEO | 3 | 제작사·개발자 | robots.txt에서 AI 검색 로봇 4종 모두 '/' 허용 |
| R2S | 검색 로봇이 실제로 접속된다(방화벽·CDN) | S1 | SEO | 3 | 호스팅·서버 관리자 | 검색 로봇 User-Agent 요청이 200 응답 |
| R2A | AI 검색 로봇이 실제로 접속된다(방화벽·CDN) | S1 | GEO | 3 | 호스팅·서버 관리자 | AI 검색 로봇 User-Agent 요청이 200 응답 |
| R3 | 사이트맵이 있고 robots.txt에 연결돼 있다 | S2 | SEO | 2 | 제작사·개발자 | sitemap.xml 200 응답, robots.txt에 Sitemap 줄 존재 |
| R5 | 사이트맵 주소가 열리고 막혀 있지 않다 | S2 | SEO | 2 | 제작사·개발자 | 사이트맵 표본 주소가 모두 200이고 robots.txt에 막히지 않음 |
| R4 | noindex·nosnippet이 없다 | S1 | SEO, AEO, GEO | 3 | 제작사·개발자 | 페이지 소스와 X-Robots-Tag 헤더에 noindex·nosnippet 없음 |
| B1 | 자바스크립트 없이 본문이 읽힌다 | S1 | AEO, GEO | 3 | 제작사·개발자 | 자바스크립트를 끈 상태에서도 대표 제목과 본문 첫 단락이 보임 |
| B2 | 대표 제목(H1)이 하나다 | S3 | SEO, AEO | 1 | 직원(콘텐츠 담당) | 페이지당 H1 1개 |
| C1 | title이 있고 잘리지 않는다 | S3 | SEO | 1 | 직원(콘텐츠 담당) | title 표시 폭 60 이하(한글 30자 안팎) |
| C2 | meta description이 적절하다 | S3 | SEO, AEO | 1 | 직원(콘텐츠 담당) | description 표시 폭 50~160 |
| C3 | canonical이 있다 | S2 | SEO | 1 | 제작사·개발자 | rel=canonical이 현재 주소를 가리킴 |
| C4 | 공유 이미지(og:image)가 있다 | S3 | SEO | 1 | 직원(콘텐츠 담당) | og:image 지정 |
| D1 | 기관·업체 구조화 데이터가 올바르다 | S2 | AEO, GEO | 2 | 제작사·개발자 | JSON-LD가 오류 없이 읽히고 Organization 계열 타입 존재 |
| Q1 | 질문과 답 구성이 있다 | S3 | AEO | 1 | 직원(콘텐츠 담당) | 질문형 소제목 2개 이상 또는 FAQPage 구조화 데이터 |
| E1 | llms.txt가 있다 | S4 | GEO | 0.5 | 제작사·개발자 | /llms.txt 200 응답 |
| H1 | HTTPS와 모바일 설정 | S1 | SEO, AEO, GEO | 2 | 호스팅·서버 관리자 | HTTPS 정상, viewport 존재 |
| H3 | 보안 헤더와 버전 노출 | S3 | 보안 | 1 | 호스팅·서버 관리자 | 보안 헤더 5종 존재, 버전 노출 없음 |
| H4 | 이미지 설명(alt) | S4 | SEO | 0.5 | 직원(콘텐츠 담당) | 정보 이미지 전부 alt 있음 |
