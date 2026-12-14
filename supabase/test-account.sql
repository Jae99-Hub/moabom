\set ON_ERROR_STOP on
-- 로컬에서 만든 임시 DB 전용 시험 파일입니다. 운영(Supabase)에서는 절대 실행하지 마세요.
-- 실행(저장소 맨 위 폴더에서): psql -v ON_ERROR_STOP=1 -p 54329 -U postgres -d moabom_test -f supabase/test-account.sql
-- 가짜 Supabase(auth 스키마·역할)를 만들고, hardening.sql 전체를 그대로 실행한 뒤(⑤⑥ 포함) 단언한다.

-- 안전장치: moabom_test 가 아니거나 Supabase 역할이 보이면 아래 drop schema 전에 멈춘다
do $$ begin
  if current_database() <> 'moabom_test'
     or exists (select from pg_roles where rolname in ('supabase_admin', 'authenticator')) then
    raise exception '운영 DB에서 실행 금지 — 로컬 시험용 moabom_test에서만 실행하세요';
  end if;
end $$;

drop schema if exists public cascade;
drop schema if exists auth cascade;
create schema public;
create schema auth;
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
-- Supabase 기본값 흉내: public에 새로 만든 함수는 anon·authenticated가 바로 실행할 수 있다
alter default privileges in schema public grant all on functions to anon, authenticated;

create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table public.items (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, updated_at timestamptz, is_deleted boolean not null default false);
create table public.quotes (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, updated_at timestamptz, is_deleted boolean not null default false);
-- anthologies 표는 hardening.sql ④가 만든다

-- 운영에 붙여 넣을 파일 그대로 실행 (⑤⑥ 포함)
\i supabase/hardening.sql

insert into auth.users values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002'),
  ('cccccccc-0000-0000-0000-000000000003');
insert into public.items (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002'), ('cccccccc-0000-0000-0000-000000000003');
insert into public.quotes (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.anthologies (id, user_id) values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001'), (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000002');

-- 권한: PUBLIC·anon은 삭제 함수를 못 부르고, 로그인한 사용자는 부른다
do $$ begin
  assert has_function_privilege('anon', 'public.delete_my_account()', 'execute') = false, 'anon이 delete_my_account 실행 가능';
  assert has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') = true, 'authenticated가 delete_my_account 실행 불가';
  assert has_function_privilege('anon', 'public.keepalive()', 'execute') = true, 'anon이 keepalive 실행 불가';
  assert not exists (
    select from pg_proc p, aclexplode(p.proacl) a
    where p.oid = 'public.delete_my_account()'::regprocedure and a.grantee = 0
  ), 'PUBLIC(grantee 0)에 delete_my_account 실행 권한이 직접 있음';
end $$;

-- 로그인 정보가 없으면 거부 (아무것도 지워지지 않아야 함)
set request.jwt.claim.sub = '';
do $$
declare raised boolean := false;
begin
  begin
    perform public.delete_my_account();
  exception when others then raised := true;
  end;
  assert raised, '로그인 정보가 없는데 delete_my_account가 거부하지 않음';
  assert (select count(*) from public.items) = 4, '거부했는데 items가 지워짐';
  assert (select count(*) from auth.users) = 3, '거부했는데 users가 지워짐';
end $$;

-- 서버 깨우기: 시각을 돌려준다 (표를 읽지 않음)
do $$ begin
  assert pg_typeof(public.keepalive()) = 'timestamp with time zone'::regtype, 'keepalive가 timestamptz가 아님';
end $$;

-- 일부 기록이 조용히 안 지워지는 경우(정책 등) 흉내: C의 items 삭제를 트리거가 몰래 막는다
-- → 안전장치가 오류를 내고, 계정·기록이 하나도 지워지지 않아야 한다
create function public.test_block_delete() returns trigger language plpgsql as $$ begin return null; end $$;
create trigger test_block_c before delete on public.items
  for each row when (old.user_id = 'cccccccc-0000-0000-0000-000000000003') execute function public.test_block_delete();
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$
declare raised boolean := false;
begin
  begin
    perform public.delete_my_account();
  exception when others then raised := true;
  end;
  assert raised, '기록이 남았는데 delete_my_account가 거부하지 않음';
  assert exists (select from auth.users where id = 'cccccccc-0000-0000-0000-000000000003'), '기록이 남았는데 C의 계정이 지워짐';
  assert (select count(*) from public.items where user_id = 'cccccccc-0000-0000-0000-000000000003') = 1, 'C의 items가 사라짐';
end $$;
drop trigger test_block_c on public.items;

-- A로 삭제
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select public.delete_my_account();

do $$ begin
  assert (select count(*) from public.items where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0, 'A의 items가 남음';
  assert (select count(*) from public.quotes where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0, 'A의 quotes가 남음';
  assert (select count(*) from public.anthologies where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0, 'A의 anthologies가 남음';
  assert not exists (select from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'A의 계정이 남음';
  assert (select count(*) from public.items where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 1, 'B의 items가 바뀜';
  assert (select count(*) from public.quotes where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 2, 'B의 quotes가 바뀜';
  assert (select count(*) from public.anthologies where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 1, 'B의 anthologies가 바뀜';
  assert exists (select from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002'), 'B의 계정이 사라짐';
  assert exists (select from auth.users where id = 'cccccccc-0000-0000-0000-000000000003'), 'C의 계정이 사라짐';
end $$;

\echo 모든 단언 통과
