/* av-config.js — AI 그림 영상 교실의 Supabase 주소와 anon(public) 키.
   anon 키는 브라우저에 공개되는 키입니다. 데이터 보호는 supabase/aivideo-schema.sql 의 RLS 와 PIN 함수가 맡습니다.
   key 가 비어 있으면 앱은 "준비 중" 안내만 보여 줍니다. 설정 방법: SETUP-AIVIDEO.md */
window.AV_CFG = {
  url: 'https://wdxzndgbowigicbjsnbi.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkeHpuZGdib3dpZ2ljYmpzbmJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5MDAzNzEsImV4cCI6MjA5MzQ3NjM3MX0.4W4_s-MNXQNO7vPyu7rhc8Pxb59_nyHzL1I2-ib5VAM'
};
