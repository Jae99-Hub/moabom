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
