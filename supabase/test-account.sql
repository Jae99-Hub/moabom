-- 로컬에서 만든 임시 DB 전용 시험 파일입니다. 운영(Supabase)에서는 절대 실행하지 마세요.
-- 실행: psql -v ON_ERROR_STOP=1 -p 54329 -U postgres -d moabom_test -f supabase/test-account.sql  (저장소 맨 위 폴더에서)
-- 가짜 Supabase(auth 스키마·역할)를 만들고, hardening.sql의 ⑤⑥ 부분만 잘라서 실행한 뒤 단언한다.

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

create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table public.items (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade);
create table public.quotes (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade);
create table public.anthologies (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade);

-- hardening.sql 에서 ⑤ 이후만 잘라 실행 (붙여넣기로 어긋나는 일을 막기 위해)
\! sed -n '/^-- ⑤/,$p' supabase/hardening.sql > supabase/.test-account-section.tmp
\i supabase/.test-account-section.tmp
\! rm -f supabase/.test-account-section.tmp

insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.items (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.quotes (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.anthologies (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

-- 권한: anon은 삭제 함수를 못 부르고, 로그인한 사용자는 부른다
do $$ begin
  assert has_function_privilege('anon', 'public.delete_my_account()', 'execute') = false, 'anon이 delete_my_account 실행 가능';
  assert has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') = true, 'authenticated가 delete_my_account 실행 불가';
  assert has_function_privilege('anon', 'public.keepalive()', 'execute') = true, 'anon이 keepalive 실행 불가';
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
  assert (select count(*) from public.items) = 3, '거부했는데 items가 지워짐';
  assert (select count(*) from auth.users) = 2, '거부했는데 users가 지워짐';
end $$;

-- 서버 깨우기: 시각을 돌려준다 (표를 읽지 않음)
do $$ begin
  assert pg_typeof(public.keepalive()) = 'timestamp with time zone'::regtype, 'keepalive가 timestamptz가 아님';
end $$;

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
end $$;

\echo 모든 단언 통과
