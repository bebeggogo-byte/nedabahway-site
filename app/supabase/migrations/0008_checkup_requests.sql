-- ============================================================
-- 0008_checkup_requests.sql — 홈페이지 검색·AI 노출 간이 진단 신청
--
-- 공개 /checkup 페이지에서 대표님이 홈페이지 주소 + 이메일을 넣으면
-- 서버가 간이 진단을 돌려 화면에 총평을 보여 주고, 이 테이블에 1행 저장한다.
-- 강사가 나중에 정밀 진단을 돌려 보고서를 수동으로 이메일 발송한다.
--
-- PIPA: 동의 버전·시각을 함께 기록. 원문 HTML은 저장하지 않는다
-- (result 에는 200자 이하 근거 문자열만).
-- 보유기간: 발송 후 6개월 또는 신청일로부터 1년 중 이른 날 → /api/cron/checkup-purge 가 매일 파기.
-- 쓰기는 service_role(서버 API)만. anon/authenticated 정책 없음.
-- ============================================================

CREATE TABLE IF NOT EXISTS checkup_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),

  url text NOT NULL,                 -- 입력 주소(정규화)
  host text NOT NULL,                -- 요청 제한용 호스트 (소문자, www. 제거)
  cache_key text NOT NULL,           -- 결과 재사용 키: host + path (scheme·query·hash 제외)
  final_url text,                    -- 리다이렉트 후 최종 주소
  email text NOT NULL,
  company text,

  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL,
  marketing_opt_in boolean NOT NULL DEFAULT false,

  ip_hash text,                      -- sha256(salt + ip), 원 IP 미저장
  result jsonb,                      -- 간이 진단 결과 (원문 HTML 없음)
  fetched boolean NOT NULL DEFAULT false, -- 실제로 외부 사이트를 읽었으면 true (캐시 재사용은 false)

  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'sent', 'rejected')),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_checkup_requests_ip_created
  ON checkup_requests (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_checkup_requests_host_created
  ON checkup_requests (host, created_at);
CREATE INDEX IF NOT EXISTS idx_checkup_requests_created
  ON checkup_requests (created_at);
CREATE INDEX IF NOT EXISTS idx_checkup_requests_cache_key_created
  ON checkup_requests (cache_key, created_at);

-- RLS: anon/authenticated 접근 없음. 시스템 관리자만 조회·상태 변경.
ALTER TABLE checkup_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "checkup_requests_admin_select" ON checkup_requests;
CREATE POLICY "checkup_requests_admin_select" ON checkup_requests FOR SELECT
  USING (is_system_admin(auth.uid()));

DROP POLICY IF EXISTS "checkup_requests_admin_update" ON checkup_requests;
CREATE POLICY "checkup_requests_admin_update" ON checkup_requests FOR UPDATE
  USING (is_system_admin(auth.uid()))
  WITH CHECK (is_system_admin(auth.uid()));

COMMENT ON TABLE checkup_requests IS
  '홈페이지 검색·AI 노출 간이 진단 신청. 공개 /checkup 에서 service_role 로만 INSERT. '
  '정밀 보고서는 강사가 수동 이메일 발송(status=sent, sent_at 기록). '
  '보유: 발송 후 6개월 또는 신청 후 1년 중 이른 날까지, /api/cron/checkup-purge 가 매일 삭제. 원문 HTML 미저장.';
