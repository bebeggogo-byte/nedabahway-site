-- AI 그림 영상 교실 (특수학급용) — Supabase / Postgres 스키마
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여 넣고 Run 한 번이면 끝납니다.
-- 다시 실행해도 안전하도록 IF NOT EXISTS / CREATE OR REPLACE 로 씁니다.
--
-- 보안 설계
--  * 테이블은 RLS 를 켜고 정책을 하나도 두지 않습니다 → anon 은 테이블을 직접 읽거나 쓰지 못합니다.
--  * 학생 기기: av_submit() 으로 "올리기"만 할 수 있습니다. 다른 학생 자료를 읽을 수 없습니다.
--  * 선생님: 학급 코드 + PIN 으로 av_admin_*() 함수를 호출해 모아 보고 지웁니다. PIN 은 bcrypt 해시로만 저장합니다.
--  * 실명·계정을 받지 않습니다. 학생은 별명으로만 구분합니다.

create extension if not exists pgcrypto;

create table if not exists public.av_classes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null check (char_length(title) between 1 and 80),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.av_class_secrets (
  class_id uuid primary key references public.av_classes(id) on delete cascade,
  pin_hash text not null
);

-- 학생 자료 한 건 = 한 행. 같은 (학생, kind, key) 는 최신 행이 유효합니다.
--  kind: drawing(손그림 사진) | animated(Meta 움직이는 그림) | answer(질문 대답) | voice(목소리) | choice(고르기) | profile(동의 등)
--        character(선생님이 올린 고정 인물: key photo=기준 사진, look=고정 외모 설명) | scene(선생님이 올린 장면 이미지: key s1~s5)
create table if not exists public.av_items (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.av_classes(id) on delete cascade,
  nick text not null check (char_length(btrim(nick)) between 1 and 20),
  kind text not null check (kind in ('drawing', 'animated', 'answer', 'voice', 'choice', 'profile', 'character', 'scene')),
  key text not null default '' check (char_length(key) <= 40),
  value text not null default '' check (char_length(value) <= 1000),
  by_helper boolean not null default false,
  media text check (media is null or char_length(media) <= 6000000),
  created_at timestamptz not null default now()
);
-- 이미 만들어진 DB 에도 새 kind 가 들어가도록 제약을 다시 만듭니다 (다시 실행해도 안전)
alter table public.av_items drop constraint if exists av_items_kind_check;
alter table public.av_items add constraint av_items_kind_check
  check (kind in ('drawing', 'animated', 'answer', 'voice', 'choice', 'profile', 'character', 'scene'));
create index if not exists av_items_class_idx on public.av_items (class_id, nick, kind, key, created_at desc);

alter table public.av_classes enable row level security;
alter table public.av_class_secrets enable row level security;
alter table public.av_items enable row level security;

-- ---------- 공개 함수 ----------

-- 학급 만들기: 4글자 코드 자동 생성
create or replace function public.av_create_class(p_title text, p_pin text)
returns table (code text, title text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code text; v_id uuid; v_try int := 0;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if p_pin is null or char_length(p_pin) < 4 or char_length(p_pin) > 12 then raise exception 'pin_length'; end if;
  if p_title is null or char_length(btrim(p_title)) = 0 then raise exception 'title'; end if;
  loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * char_length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.av_classes c where c.code = v_code);
    v_try := v_try + 1;
    if v_try > 20 then raise exception 'code_exhausted'; end if;
  end loop;
  insert into public.av_classes (code, title) values (v_code, btrim(p_title)) returning id into v_id;
  insert into public.av_class_secrets (class_id, pin_hash) values (v_id, crypt(p_pin, gen_salt('bf')));
  return query select c.code, c.title from public.av_classes c where c.id = v_id;
end $$;

-- 학급 정보(학생 입장 화면용)
create or replace function public.av_class_info(p_code text)
returns table (code text, title text, is_open boolean)
language sql security definer set search_path = public stable as $$
  select c.code, c.title, c.is_open from public.av_classes c where c.code = upper(btrim(p_code));
$$;

-- 학생·보조선생님: 자료 올리기 (읽기 권한 없음)
create or replace function public.av_submit(
  p_code text, p_nick text, p_kind text, p_key text, p_value text, p_media text, p_by_helper boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_open boolean; v_id uuid; v_count int;
begin
  select c.id, c.is_open into v_class, v_open from public.av_classes c where c.code = upper(btrim(p_code));
  if v_class is null then raise exception 'class'; end if;
  if not v_open then raise exception 'closed'; end if;
  -- 고정 인물·장면 이미지는 선생님만 올립니다 (학생 기기가 기준 사진을 덮어쓰지 못하게)
  if p_kind in ('character', 'scene') then raise exception 'kind'; end if;
  -- 이미지·소리: data URL 만 받습니다(외부 링크 금지)
  if p_media is not null and p_media !~ '^data:(image|audio|video)/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,' then
    raise exception 'media_type';
  end if;
  -- 남용 방지: 학급당 3000건
  select count(*) into v_count from public.av_items i where i.class_id = v_class;
  if v_count >= 3000 then raise exception 'class_full'; end if;
  insert into public.av_items (class_id, nick, kind, key, value, media, by_helper)
  values (v_class, btrim(p_nick), p_kind, coalesce(p_key, ''), coalesce(p_value, ''), p_media, coalesce(p_by_helper, false))
  returning id into v_id;
  return v_id;
end $$;

-- ---------- 선생님 함수 (코드 + PIN) ----------

create or replace function public.av_check_pin(p_code text, p_pin text)
returns boolean
language sql security definer set search_path = public, extensions stable as $$
  select exists (
    select 1 from public.av_classes c join public.av_class_secrets s on s.class_id = c.id
    where c.code = upper(btrim(p_code)) and s.pin_hash = crypt(p_pin, s.pin_hash)
  );
$$;

-- 자료 목록(미디어 본문 제외, 유효한 최신 행만)
create or replace function public.av_admin_list(p_code text, p_pin text)
returns table (id uuid, nick text, kind text, key text, value text, by_helper boolean, has_media boolean, media_type text, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  if not public.av_check_pin(p_code, p_pin) then raise exception 'pin'; end if;
  return query
    select distinct on (i.nick, i.kind, i.key)
      i.id, i.nick, i.kind, i.key, i.value, i.by_helper, (i.media is not null),
      case when i.media is null then null else split_part(substr(i.media, 6), ';', 1) end,
      i.created_at
    from public.av_items i join public.av_classes c on c.id = i.class_id
    where c.code = upper(btrim(p_code))
    order by i.nick, i.kind, i.key, i.created_at desc;
end $$;

-- 미디어 한 건 가져오기
create or replace function public.av_admin_media(p_code text, p_pin text, p_id uuid)
returns text
language plpgsql security definer set search_path = public stable as $$
declare v text;
begin
  if not public.av_check_pin(p_code, p_pin) then raise exception 'pin'; end if;
  select i.media into v from public.av_items i join public.av_classes c on c.id = i.class_id
    where i.id = p_id and c.code = upper(btrim(p_code));
  return v;
end $$;

-- 선생님: 고정 인물(기준 사진·외모 설명)과 장면 이미지 올리기. 학급이 닫혀 있어도 됩니다.
-- 아직 입장하지 않은 학생도 별명으로 칸을 먼저 만들 수 있습니다 (학생 수 = 인물 칸 수).
create or replace function public.av_admin_submit(
  p_code text, p_pin text, p_nick text, p_kind text, p_key text, p_value text, p_media text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_id uuid; v_count int;
begin
  if not public.av_check_pin(p_code, p_pin) then raise exception 'pin'; end if;
  if p_kind not in ('character', 'scene') then raise exception 'kind'; end if;
  if p_kind = 'character' and coalesce(p_key, '') not in ('photo', 'look') then raise exception 'kind'; end if;
  if p_kind = 'scene' and coalesce(p_key, '') !~ '^s[1-5]$' then raise exception 'kind'; end if;
  if p_media is not null and p_media !~ '^data:image/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,' then
    raise exception 'media_type';
  end if;
  select c.id into v_class from public.av_classes c where c.code = upper(btrim(p_code));
  select count(*) into v_count from public.av_items i where i.class_id = v_class;
  if v_count >= 3000 then raise exception 'class_full'; end if;
  insert into public.av_items (class_id, nick, kind, key, value, media, by_helper)
  values (v_class, btrim(p_nick), p_kind, p_key, coalesce(p_value, ''), p_media, false)
  returning id into v_id;
  return v_id;
end $$;

-- 학생 한 명 또는 학급 전체 자료 삭제 (p_nick 이 null 이면 전체)
create or replace function public.av_admin_delete(p_code text, p_pin text, p_nick text)
returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.av_check_pin(p_code, p_pin) then raise exception 'pin'; end if;
  delete from public.av_items i using public.av_classes c
    where c.id = i.class_id and c.code = upper(btrim(p_code)) and (p_nick is null or i.nick = p_nick);
  get diagnostics n = row_count;
  return n;
end $$;

-- 학급 열기/닫기 (닫으면 새 자료를 받지 않음)
create or replace function public.av_set_open(p_code text, p_pin text, p_open boolean)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.av_check_pin(p_code, p_pin) then raise exception 'pin'; end if;
  update public.av_classes c set is_open = p_open where c.code = upper(btrim(p_code));
  return found;
end $$;

revoke all on function public.av_create_class(text, text) from public;
revoke all on function public.av_class_info(text) from public;
revoke all on function public.av_submit(text, text, text, text, text, text, boolean) from public;
revoke all on function public.av_check_pin(text, text) from public;
revoke all on function public.av_admin_list(text, text) from public;
revoke all on function public.av_admin_media(text, text, uuid) from public;
revoke all on function public.av_admin_submit(text, text, text, text, text, text, text) from public;
revoke all on function public.av_admin_delete(text, text, text) from public;
revoke all on function public.av_set_open(text, text, boolean) from public;

grant execute on function public.av_create_class(text, text) to anon, authenticated;
grant execute on function public.av_class_info(text) to anon, authenticated;
grant execute on function public.av_submit(text, text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.av_check_pin(text, text) to anon, authenticated;
grant execute on function public.av_admin_list(text, text) to anon, authenticated;
grant execute on function public.av_admin_media(text, text, uuid) to anon, authenticated;
grant execute on function public.av_admin_submit(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.av_admin_delete(text, text, text) to anon, authenticated;
grant execute on function public.av_set_open(text, text, boolean) to anon, authenticated;
