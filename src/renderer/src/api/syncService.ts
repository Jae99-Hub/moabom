import { supabase, isSupabaseConfigured } from './supabaseClient'
import { reportProblem } from '../utils/report'
import { anthologyOn } from '../utils/anthologySetting'
import {
  CloudRow, normalizeTitle, isExactMatch, isSimilarMatch, conflictReason, mergeItemFields, buildItemPayload, ALIVE, toIso,
} from './syncMatch'

export { mergeItemFields }
export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error'

// ── 타입 정의 ────────────────────────────────────────────────────────
export interface SyncConflict {
  localId: number   // 로컬 SQLite id
  cloudId: number   // Supabase id
  local: CloudRow
  cloud: CloudRow
  reason: string    // "같은 제목, 다른 연도" 등
}

export interface SyncResult {
  autoMerged: number
  conflicts: SyncConflict[]
  /** 이번에 올리지 못한 기록 수 (다음 동기화 때 다시 시도) */
  failed: number
}

// 올리기 실패 — 예전엔 그냥 다음 기록으로 넘어가고 화면엔 '동기화 완료'가 떠서,
// 서버가 넉 달 동안 명대사를 거절해도 아무도 몰랐음. 이제 세어서 상태를 '오류'로 하고 개발자에게 알린다.
let pushFailures = 0
function pushFailed(where: string, error: unknown): void {
  pushFailures++
  reportProblem(`sync.${where}`, error)
}

async function autoMergeExact(local: CloudRow, cloud: CloudRow, userId: string): Promise<boolean> {
  const merged = mergeItemFields(local, cloud)
  // updated_at 갱신 → 다음 pull에서 합쳐진 결과가 이 기기에도 반영됨
  const { error } = await supabase
    .from('items')
    .update({ ...merged, ...ALIVE, updated_at: new Date().toISOString() })
    .eq('id', cloud.id)
    .eq('user_id', userId)
  if (error) { pushFailed('items.merge', error); return false } // dirty 유지 → 다음 동기화에서 재시도
  await window.api.sync.markItemSynced(local.id as number, cloud.id as number, local.updated_at as string)
  return true
}

// ── 푸시: 로컬 dirty 아이템 → Supabase ──────────────────────────────
async function pushDirtyItems(
  userId: string
): Promise<{ autoMerged: number; conflicts: SyncConflict[] }> {
  const dirtyItems = await window.api.sync.getDirtyItems()
  let autoMerged = 0
  const conflicts: SyncConflict[] = []

  for (const item of dirtyItems) {
    const seen = item.updated_at as string // 올리는 사이 또 고쳐졌는지 확인용
    if (item.is_deleted) {
      // 휴지통(소프트 삭제): 클라우드에 tombstone(is_deleted=true)으로 반영 → 다른 기기도 휴지통으로 이동.
      // 15일 후 purgeExpiredTrash가 클라우드/로컬에서 영구삭제.
      if (item.server_id) {
        const { data, error } = await supabase
          .from('items')
          .update(buildItemPayload(item, userId))
          .eq('id', item.server_id)
          .eq('user_id', userId)
          .select('id')
        if (error) pushFailed('items.trash', error)
        else if (data && data.length > 0) await window.api.sync.markItemSynced(item.id as number, item.server_id as number, seen)
        else {
          // 0행 = 클라우드에서 이미 영구삭제됨. 단, 그사이 로그아웃·계정 전환이어도 0행이므로 먼저 확인
          await assertSameUser(userId)
          await window.api.sync.clearItemDirty(item.id as number, seen)
        }
      } else {
        // 클라우드에 올린 적 없는 항목 → 로컬 휴지통에만 보관, dirty 해제
        await window.api.sync.clearItemDirty(item.id as number, seen)
      }
      continue
    }

    if (item.server_id) {
      // 기존 서버 항목 업데이트 → 중복 검사 불필요
      const { data, error } = await supabase
        .from('items')
        .update(buildItemPayload(item, userId))
        .eq('id', item.server_id)
        .eq('user_id', userId)
        .select('id')
      if (error) { pushFailed('items.update', error); continue } // 다음 동기화에서 재시도
      if (data && data.length > 0) {
        await window.api.sync.markItemSynced(item.id as number, item.server_id as number, seen)
        continue
      }
      // 클라우드에 이 항목이 없음(다른 기기에서 휴지통 15일 경과로 영구삭제 등).
      // 예전엔 0행 수정을 성공으로 보고 넘어가 영영 업로드되지 않았음 → 아래에서 새 항목으로 다시 올린다.
      // (그사이 계정이 바뀌어 0행이 된 것이면 여기서 멈춤)
      await assertSameUser(userId)
    }

    // ── 새 항목: 클라우드에서 중복 검사 ──────────────────────────────
    const escapedTitle = normalizeTitle(item.title).replace(/[\\%_]/g, '\\$&')
    const { data: candidates, error: findError } = await supabase
      .from('items')
      .select('*')
      .eq('user_id', userId)
      .ilike('title', escapedTitle)
      .not('is_deleted', 'is', true) // 휴지통의 클라우드 행과 합치지 않음 (합치면 새 항목이 휴지통으로 감)
    // 중복 검사를 못 했으면 이번엔 올리지 않음 — 확인 없이 넣으면 같은 작품이 두 번 생김
    if (findError) { pushFailed('items.find', findError); continue }

    let handled = false

    if (candidates && candidates.length > 0) {
      // 1) 완전히 같은 항목 → 자동 합치기
      for (const cloud of candidates) {
        if (isExactMatch(item, cloud)) {
          if (await autoMergeExact(item, cloud, userId)) autoMerged++
          handled = true // 실패해도 새로 삽입하지 않음(중복 방지) — 다음 동기화에서 재시도
          break
        }
      }
      // 2) 비슷한 항목 → 사용자 판단 큐에 추가
      if (!handled) {
        for (const cloud of candidates) {
          if (isSimilarMatch(item, cloud)) {
            conflicts.push({
              localId: item.id as number,
              cloudId: cloud.id as number,
              local: item,
              cloud,
              reason: conflictReason(item, cloud),
            })
            handled = true
            break
          }
        }
      }
    }

    if (!handled) {
      // 중복 없음 → 정상 삽입
      const { data, error } = await supabase
        .from('items')
        .insert(buildItemPayload(item, userId))
        .select('id')
        .single()
      if (error || !data) pushFailed('items.insert', error ?? 'no-row')
      else await window.api.sync.markItemSynced(item.id as number, (data as { id: number }).id, seen)
    }
  }

  return { autoMerged, conflicts }
}

// ── 푸시: 표지만 올릴 항목 (예전 파일 표지를 DB 안으로 옮긴 동기화 항목) ──
// 표지 칸만 바꿔 올려 다른 필드(다른 기기의 최신 수정)는 건드리지 않는다.
async function pushCoverOnly(userId: string): Promise<void> {
  const rows = await window.api.sync.getCoverPushItems()
  for (const r of rows) {
    const { data, error } = await supabase
      .from('items')
      .update({ cover_path: r.cover_path, updated_at: new Date().toISOString() })
      .eq('id', r.server_id)
      .eq('user_id', userId)
      .select('id')
    if (error) { pushFailed('items.cover', error); continue }
    // 클라우드에 행이 없으면(0행) 올릴 곳이 없으니 해제 — 단, 계정이 바뀌어 0행이 된 것이면 멈춤
    if (!data || data.length === 0) await assertSameUser(userId)
    await window.api.sync.markCoverPushed(r.id)
  }
}

// ── 푸시: 로컬 dirty 명문장 → Supabase ──────────────────────────────
async function pushDirtyQuotes(userId: string): Promise<void> {
  const dirtyQuotes = await window.api.sync.getDirtyQuotes()

  for (const quote of dirtyQuotes) {
    const seen = quote.updated_at as string
    if (quote.is_deleted) {
      // 휴지통(tombstone)으로 반영 — 15일 후 purgeExpiredTrash가 영구삭제
      if (quote.server_id) {
        const { data, error } = await supabase
          .from('quotes')
          .update({ is_deleted: true, deleted_at: toIso(quote.deleted_at) ?? null, updated_at: new Date().toISOString() })
          .eq('id', quote.server_id)
          .eq('user_id', userId)
          .select('id')
        if (error) pushFailed('quotes.trash', error)
        else if (data && data.length > 0) await window.api.sync.markQuoteSynced(quote.id as number, quote.server_id as number, seen)
        else {
          await assertSameUser(userId) // 0행이 계정 전환 때문이 아닌지 확인
          await window.api.sync.clearQuoteDirty(quote.id as number, seen) // 클라우드에선 이미 영구삭제됨
        }
      } else {
        await window.api.sync.clearQuoteDirty(quote.id as number, seen)
      }
      continue
    }

    const itemServerId = quote.item_server_id as number | null
    // 부모가 아직 안 올라갔거나(충돌 대기·실패 포함) 그사이 또 고쳐졌으면 다음 동기화에서 — 옛 부모 id로 올리지 않게
    if (!itemServerId || Number(quote.item_is_dirty) === 1) continue

    const payload = {
      user_id: userId,
      item_id: itemServerId,
      text: quote.text,
      page_number: quote.page_number ?? null,
      episode_number: quote.episode_number ?? null,
      note: quote.note ?? null,
      created_at: toIso(quote.created_at),
      updated_at: new Date().toISOString(), // push 시각 기준 (증분 pull 누락 방지)
      is_deleted: false,
      deleted_at: null,
    }

    if (quote.server_id) {
      const { data, error } = await supabase
        .from('quotes')
        .update(payload)
        .eq('id', quote.server_id)
        .eq('user_id', userId)
        .select('id')
      if (error) { pushFailed('quotes.update', error); continue }
      if (data && data.length > 0) {
        await window.api.sync.markQuoteSynced(quote.id as number, quote.server_id as number, seen)
        continue
      }
      // 클라우드에서 사라진 명대사 → 아래에서 새로 올린다
      await assertSameUser(userId)
    }

    // 완전히 같은 명문장이 이미 있으면 자동 연결 (같은 문장이 여러 개여도 첫 번째에 연결)
    const { data: existing, error: findError } = await supabase
      .from('quotes')
      .select('id')
      .eq('user_id', userId)
      .eq('item_id', itemServerId)
      .eq('text', String(quote.text))
      .not('is_deleted', 'is', true) // 휴지통의 명대사에 연결하면 다른 기기에 안 보임
      .limit(1)
    if (findError) { pushFailed('quotes.find', findError); continue } // 확인 없이 넣으면 같은 문장이 두 번 생김

    if (existing && existing.length > 0) {
      await window.api.sync.markQuoteSynced(quote.id as number, (existing[0] as { id: number }).id, seen)
    } else {
      const { data, error } = await supabase
        .from('quotes')
        .insert(payload)
        .select('id')
        .single()
      if (error || !data) pushFailed('quotes.insert', error ?? 'no-row')
      else await window.api.sync.markQuoteSynced(quote.id as number, (data as { id: number }).id, seen)
    }
  }
}

// ── 풀: Supabase → 로컬 ───────────────────────────────────────────────
const PAGE_SIZE = 1000 // Supabase(PostgREST)가 한 번에 돌려주는 최대 행 수
const APPLY_CHUNK = 200 // 로컬 반영은 이만큼씩 묶어서 (한 번에 너무 오래 메인 프로세스를 붙잡지 않게)

/** since 이후 바뀐 행을 끝까지 받는다. 한 번에 받으면 1,000행을 넘는 부분이 잘려서 영영 안 내려왔음. */
async function fetchChangedRows(table: 'items' | 'quotes', userId: string, since: string): Promise<CloudRow[]> {
  const rows: CloudRow[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase.from(table).select('*').eq('user_id', userId)
    if (since) query = query.gt('updated_at', since)
    const { data, error } = await query.order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1)
    // 일부만 받은 채 기준 시각이 넘어가면 나머지를 놓치므로 이번 동기화를 실패로 처리 (다음에 다시 받음)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

async function applyInChunks(rows: CloudRow[], apply: (chunk: CloudRow[]) => Promise<void>): Promise<void> {
  for (let i = 0; i < rows.length; i += APPLY_CHUNK) await apply(rows.slice(i, i + APPLY_CHUNK))
}

async function pullCloudItems(userId: string, since: string): Promise<void> {
  const rows = await fetchChangedRows('items', userId, since)
  await applyInChunks(
    rows.map((item) => ({ ...item, year: item.year != null ? Number(item.year) : null })),
    (chunk) => window.api.sync.upsertItemsFromCloud(chunk)
  )
}

async function pullCloudQuotes(userId: string, since: string): Promise<void> {
  const rows = await fetchChangedRows('quotes', userId, since)
  await applyInChunks(rows, (chunk) => window.api.sync.upsertQuotesFromCloud(chunk))
}

// ── 작품집 (데스크톱) ─────────────────────────────────────────────────
// 작품집은 한 권이 한 행(번호는 UUID)이라 같은 작품 찾기·합치기가 없다. 이 기기에서 고친 것을 올리고, 바뀐 것을 받는다.
// 작품집을 끈 기기는 남은 변경만 올리고 받지는 않는다 → 그 기기의 동기화는 예전과 똑같다.

async function syncAnthologies(userId: string, cursor: string): Promise<void> {
  const s = window.api.sync
  if (!s.getDirtyAnthologies || !s.markAnthologySynced || !s.upsertAnthologiesFromCloud || !s.getAnthologySyncAt || !s.setAnthologySyncAt) return
  const dirty = await s.getDirtyAnthologies()
  if (!anthologyOn() && dirty.length === 0) return

  for (const a of dirty) {
    const seen = String(a.updated_at ?? '')
    // 올린 적 없이 지운 작품집 → 클라우드에 남길 것이 없다 (이 기기 휴지통에만 두었다가 15일 뒤 정리)
    if (Number(a.is_deleted) === 1 && Number(a.synced) !== 1) { await s.markAnthologySynced(String(a.id), seen); continue }
    const { error } = await supabase.from('anthologies').upsert({
      id: a.id,
      user_id: userId,
      title: String(a.title ?? ''),
      content: { v: 1, entries: Array.isArray(a.entries) ? a.entries : [] },
      created_at: toIso(a.created_at as string) ?? new Date().toISOString(),
      updated_at: new Date().toISOString(), // 올린 시각 기준 (증분 받기 누락 방지)
      is_deleted: Number(a.is_deleted) === 1,
      deleted_at: Number(a.is_deleted) === 1 ? toIso(a.deleted_at as string) ?? new Date().toISOString() : null,
    }, { onConflict: 'id' })
    if (error) { pushFailed('anthologies.push', error); continue } // dirty 유지 → 다음 동기화에서 다시
    await s.markAnthologySynced(String(a.id), seen)
  }
  if (!anthologyOn()) return // 꺼 둔 기기: 남아 있던 변경만 올리고 받지는 않는다

  await assertSameUser(userId)
  const since = await s.getAnthologySyncAt(userId)
  const rows: CloudRow[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase.from('anthologies').select('*').eq('user_id', userId)
    if (since) query = query.gt('updated_at', since)
    const { data, error } = await query.order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1)
    if (error) { pushFailed('anthologies.pull', error); return } // 기준 시각을 넘기지 않음 → 다음에 다시 받음
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) break
  }
  await applyInChunks(rows, (chunk) => s.upsertAnthologiesFromCloud!(chunk))
  await assertSameUser(userId)
  await s.setAnthologySyncAt(cursor, userId)
}

// ── 휴지통 만료 정리 (15일 경과분 영구삭제) ──────────────────────────
const TRASH_RETENTION_DAYS = 15
const PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000 // 동기화마다 하지 않고 6시간에 한 번
let lastPurgeAt = 0

async function purgeExpiredTrash(userId: string): Promise<void> {
  if (Date.now() - lastPurgeAt < PURGE_INTERVAL_MS) return
  lastPurgeAt = Date.now()
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
  // 클라우드: 만료된 휴지통 영구삭제 (명문장 먼저 → 아이템)
  await supabase.from('quotes').delete().eq('user_id', userId).eq('is_deleted', true).lt('deleted_at', cutoff)
  await supabase.from('items').delete().eq('user_id', userId).eq('is_deleted', true).lt('deleted_at', cutoff)
  // 지운 작품집 (휴지통 표시된 것만) — 작품집을 쓰는 기기만 요청한다
  if (anthologyOn()) await supabase.from('anthologies').delete().eq('user_id', userId).eq('is_deleted', true).lt('deleted_at', cutoff)
  // 로컬: 만료된 휴지통 영구삭제
  await window.api.trash.purgeExpired(TRASH_RETENTION_DAYS)
}

// ── 메인 동기화 함수 ─────────────────────────────────────────────────
// 겹친 동기화는 이중 삽입을 만들므로 한 번에 하나만 돈다.
// 도는 중에 또 요청이 오면 끝난 뒤 한 번 더 돈다 → 그 사이 바뀐 내용이 다음 수정 때까지 미뤄지지 않음.
let inFlight: Promise<SyncResult> | null = null
let rerunRequested = false

export function runSync(onStatus?: (status: SyncStatus) => void): Promise<SyncResult> {
  if (inFlight) {
    rerunRequested = true
    return inFlight
  }
  inFlight = (async () => {
    const conflicts = new Map<number, SyncConflict>() // 재실행에서 같은 충돌이 또 나와도 한 번만
    let autoMerged = 0
    let failed = 0
    try {
      do {
        rerunRequested = false
        const r = await syncOnce(onStatus)
        autoMerged += r.autoMerged
        failed = r.failed // 마지막 회차 기준 (앞 회차 실패는 다시 시도됐음)
        for (const c of r.conflicts) conflicts.set(c.localId, c)
      } while (rerunRequested)
      return { autoMerged, conflicts: [...conflicts.values()], failed }
    } finally {
      inFlight = null
      rerunRequested = false
    }
  })()
  return inFlight
}

/** 동기화 도중 계정이 바뀌었으면(로그아웃 후 다른 계정 로그인) 중단 — 다른 계정 데이터·기준 시각과 섞이지 않게 */
async function assertSameUser(userId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user.id !== userId) throw new Error('account-changed')
}

async function syncOnce(onStatus?: (status: SyncStatus) => void): Promise<SyncResult> {
  const none: SyncResult = { autoMerged: 0, conflicts: [], failed: 0 }
  if (!isSupabaseConfigured || !supabase) return none
  if (!window.api?.sync) return none

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return none
  pushFailures = 0

  // 다음 증분 pull 기준 시각 = 이번 동기화 '시작' 시점 − 여유 5분.
  // (끝난 시각을 쓰면 동기화 도중 다른 기기가 올린 변경을 영영 놓치고, 기기 간 시계 오차도 흡수)
  const nextSyncCursor = new Date(Date.now() - 5 * 60 * 1000).toISOString()
  onStatus?.('syncing')
  try {
    const { autoMerged, conflicts } = await pushDirtyItems(user.id)
    await pushCoverOnly(user.id)
    await assertSameUser(user.id)
    await pushDirtyQuotes(user.id)
    await assertSameUser(user.id)
    const since = await window.api.sync.getLastSyncAt(user.id)
    await pullCloudItems(user.id, since)
    await pullCloudQuotes(user.id, since)
    await syncAnthologies(user.id, nextSyncCursor)
    await purgeExpiredTrash(user.id)
    await assertSameUser(user.id)
    await window.api.sync.setLastSyncAt(nextSyncCursor, user.id)
    // 받기는 끝났어도 못 올린 기록이 있으면 '완료'라고 하지 않음
    onStatus?.(pushFailures > 0 ? 'error' : 'success')
    return { autoMerged, conflicts, failed: pushFailures }
  } catch (err) {
    console.error('[Sync] 오류:', err)
    // 연결 끊김은 흔하므로 보고하지 않음. 그 밖의 오류(받기 실패·로컬 저장 실패 등)는 알림
    if (!/fetch|network|account-changed/i.test(String((err as Error)?.message ?? err))) reportProblem('sync.run', err)
    onStatus?.('error')
    throw err
  }
}

// ── 충돌 해결 ─────────────────────────────────────────────────────────
export async function resolveConflict(
  conflict: SyncConflict,
  resolution: 'keep-cloud' | 'keep-local' | 'merge' | 'keep-both'
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return
  const {
    data: { user },
  } = await supabase.auth.getUser()
  // 실패는 던져서 화면이 '정리하지 못했어요'를 띄우게 (조용히 성공한 척하면 목록에서만 사라짐)
  if (!user) throw new Error('not-signed-in')

  const { localId, cloudId, local, cloud } = conflict

  switch (resolution) {
    case 'keep-cloud': {
      // 로컬 삭제 → 클라우드 항목을 로컬로 가져오기
      await window.api.items.delete(localId)
      await window.api.sync.upsertItemFromCloud({
        ...cloud,
        year: cloud.year != null ? Number(cloud.year) : null,
      })
      break
    }
    case 'keep-local': {
      // 로컬 데이터로 클라우드 덮어쓰기 → 연결
      const { error } = await supabase
        .from('items')
        .update(buildItemPayload(local, user.id))
        .eq('id', cloudId)
        .eq('user_id', user.id)
      if (error) throw error
      await window.api.sync.markItemSynced(localId, cloudId)
      break
    }
    case 'merge': {
      // 두 항목의 좋은 필드만 합치기
      const merged = mergeItemFields(local, cloud)
      const { error } = await supabase
        .from('items')
        .update({ ...merged, ...ALIVE, updated_at: new Date().toISOString() }) // 다음 pull에서 이 기기에도 반영
        .eq('id', cloudId)
        .eq('user_id', user.id)
      if (error) throw error
      await window.api.sync.markItemSynced(localId, cloudId)
      break
    }
    case 'keep-both': {
      // 로컬을 별도의 새 클라우드 항목으로 삽입
      const { data, error } = await supabase
        .from('items')
        .insert(buildItemPayload(local, user.id))
        .select('id')
        .single()
      if (error || !data) throw error ?? new Error('insert-failed')
      await window.api.sync.markItemSynced(localId, (data as { id: number }).id)
      break
    }
  }
}

// ── Electron 로그인 / 로그아웃 ───────────────────────────────────────
export async function getElectronUser(): Promise<{ email: string; name: string } | null> {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null
    return {
      email: user.email ?? '',
      name: (user.user_metadata as Record<string, string>)?.full_name ?? '',
    }
  } catch {
    return null
  }
}

