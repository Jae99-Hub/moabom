-- 모아봄 Supabase 점검·보강 (Supabase 대시보드 → SQL Editor에 붙여 넣고 실행)
-- 앱 코드는 이것 없이도 동작한다. 실행하면 다른 기기 간 동기화가 더 튼튼해진다.

-- ① 정책 확인 (읽기만 함)
--    결과의 qual / with_check가 모두 (auth.uid() = user_id) 이어야 한다.
--    'true'나 auth.role() = 'authenticated' 같은 넓은 조건이 있으면 남의 기록이 보일 수 있으니 알려 주세요.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd;

-- ② 앱이 쓰는 칸 — 명대사 회차. 없으면 명대사 저장이 모두 실패함 (npm run check:schema로 확인)
alter table public.quotes add column if not exists episode_number integer;

-- ③ 바뀐 시각(updated_at) 자동 기록
--    어느 기기·웹에서 고치든 서버가 시각을 남겨, 다른 기기가 '이 시각 이후 바뀐 것'으로 빠짐없이 받아 간다.
--    (예전 웹 버전이 넣은 명대사는 시각이 비어 있어 데스크톱 앱이 받아 가지 못했음)
create or replace function public.moabom_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

alter table public.quotes alter column updated_at set default now();
-- 비어 있던 명대사는 지금 시각으로 → 다음 동기화 때 데스크톱 앱이 받아 감
update public.quotes set updated_at = now() where updated_at is null;

drop trigger if exists moabom_touch_items on public.items;
create trigger moabom_touch_items
  before insert or update on public.items
  for each row execute function public.moabom_touch_updated_at();

drop trigger if exists moabom_touch_quotes on public.quotes;
create trigger moabom_touch_quotes
  before insert or update on public.quotes
  for each row execute function public.moabom_touch_updated_at();

-- ④ 작품집 표 (작품집 기능을 정식으로 내보내기 전에 한 번 실행)
--    한 권 = 한 행. 담은 글은 사본(content)이라 items·quotes와 이어져 있지 않다 → 작품집을 지워도 원래 기록은 그대로.
--    이 표가 없으면 작품집을 켠 사람의 작품집 저장·동기화만 실패한다 (작품집을 쓰지 않는 사람은 영향 없음).
create table if not exists public.anthologies (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '',
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_deleted boolean not null default false,
  deleted_at timestamptz
);
create index if not exists anthologies_user_updated on public.anthologies (user_id, updated_at);

alter table public.anthologies enable row level security;
-- 자기 작품집만 보고 쓴다 (다른 표와 같은 조건)
drop policy if exists "anthologies_select_own" on public.anthologies;
create policy "anthologies_select_own" on public.anthologies for select using (auth.uid() = user_id);
drop policy if exists "anthologies_insert_own" on public.anthologies;
create policy "anthologies_insert_own" on public.anthologies for insert with check (auth.uid() = user_id);
drop policy if exists "anthologies_update_own" on public.anthologies;
create policy "anthologies_update_own" on public.anthologies for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- 영구삭제는 휴지통 표시가 된 것만
drop policy if exists "anthologies_delete_own_trashed" on public.anthologies;
create policy "anthologies_delete_own_trashed" on public.anthologies for delete using (auth.uid() = user_id and is_deleted);

drop trigger if exists moabom_touch_anthologies on public.anthologies;
create trigger moabom_touch_anthologies
  before insert or update on public.anthologies
  for each row execute function public.moabom_touch_updated_at();

-- ⑤ 실행 전 확인 (읽기만 함 — 아래 줄들의 맨 앞 '-- '를 지우고 select 하나씩 실행해 결과만 본다)
--    기대하는 결과:
--      a) postgres 역할: rolbypassrls = true 이거나, 아래 b)에서 세 표의 owner가 postgres
--      b) 세 표 모두 owner = postgres, relforcerowsecurity = false (true면 소유자도 정책에 막혀 일부 기록이 안 지워질 수 있음)
--      c) auth.users를 가리키는 표의 confdeltype이 모두 'c'(cascade). 'a'(no action)가 있으면 계정 삭제가 막힌다
--      d) 마지막 줄이 true
-- select rolname, rolbypassrls from pg_roles where rolname = 'postgres';
-- select c.relname, pg_get_userbyid(c.relowner) as owner, c.relrowsecurity, c.relforcerowsecurity
--   from pg_class c where c.oid in ('public.items'::regclass, 'public.quotes'::regclass, 'public.anthologies'::regclass);
-- select conrelid::regclass as 표, conname, confdeltype from pg_constraint
--   where confrelid = 'auth.users'::regclass and contype = 'f';
-- select has_table_privilege('postgres', 'auth.users', 'delete');

-- ⑤ 계정 삭제 (앱 안의 '계정 삭제' 버튼이 부른다. 앱 스토어 심사에 필요)
--    로그인한 본인의 명대사·작품·작품집을 지우고 계정(auth.users)까지 지운다. 남의 기록은 건드리지 않는다.
--    · 로그인 정보(auth.uid())가 없으면 아무것도 지우지 않고 오류를 낸다.
--    · 영구삭제 정책(휴지통에 있는 것만)과 달리 이 함수는 계정 전체를 지우는 것이 목적이라 휴지통 여부를 보지 않는다.
--    · 반드시 postgres 역할로 만들어야 한다 (SQL Editor 기본값). auth.users를 지우려면 그 권한이 필요하다.
--    · auth.users를 지우면 로그인 기록 등(identities·sessions)은 Supabase가 연결해 둔 cascade로 같이 지워질 것이다
--      (위 ⑤ 실행 전 확인 c)로 확인).
--    · 운영 DB 확인(2026-12-14): items·quotes·settings는 no action이라 함수가 먼저 지운다.
--      예전 booklog_* 표들은 cascade라 계정을 지우면 그 사람의 booklog 행도 함께 지워진다.
--    · 세 표를 지운 뒤에도 기록이 남아 있으면(정책에 막힌 경우 등) 계정을 지우지 않고 전체를 되돌린다.
--    실행하지 않으면: 앱의 '계정 삭제'가 실패한다 (그 외 기능은 영향 없음).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception '로그인이 필요합니다';
  end if;
  delete from public.quotes where user_id = uid;
  delete from public.items where user_id = uid;
  delete from public.anthologies where user_id = uid;
  -- settings 표는 앱이 쓰지 않지만 auth.users를 no action으로 가리켜, 행이 있으면 계정 삭제가 막힌다 (2026-12-14 확인: 0행)
  delete from public.settings where user_id = uid;
  -- 정책 등으로 일부가 조용히 안 지워졌다면 계정만 지워 기록이 고아가 되지 않게 멈춘다 (호출 전체가 되돌려짐)
  if exists (select 1 from public.items where user_id = uid)
     or exists (select 1 from public.quotes where user_id = uid)
     or exists (select 1 from public.anthologies where user_id = uid) then
    raise exception '기록이 남아 있어 계정을 지우지 않았어요';
  end if;
  delete from auth.users where id = uid;
end $$;

-- 로그인한 사용자만 부를 수 있다 (로그인 전·익명 키로는 못 부름)
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ⑥ 서버 깨우기 함수 (선택 — 지금은 아무도 부르지 않는다)
--    무료 프로젝트는 한동안 아무도 쓰지 않으면 일시정지된다. 지금은 .github/workflows/keepalive.yml이
--    이 함수 대신 표를 가볍게 읽어서 깨운다. 나중에 그 방식을 이 함수 호출로 바꿀 때만 실행하면 된다.
--    표를 읽지 않고 지금 시각만 돌려주므로 어떤 기록도 열리지 않는다.
--    실행하지 않아도: 지금은 아무 영향 없다.
create or replace function public.keepalive()
returns timestamptz
language sql
stable
as $$ select now() $$;

grant execute on function public.keepalive() to anon, authenticated;
