import { describe, it, expect, vi, beforeEach } from 'vitest'

// 데스크톱 동기화에 작품집을 붙인 부분 — 실제 Supabase 대신 메모리의 가짜 클라우드로 돌린다.
// 작품집 사용은 기본 켜짐. 설정에서 끈 기기는 작품집 표에 요청을 한 번도 보내지 않고, 예전 동기화가 그대로 돈다.

type Call = { table: string; ops: [string, unknown[]][] }
const cloud = vi.hoisted(() => ({
  calls: [] as { table: string; ops: [string, unknown[]][] }[],
  anthologyRows: [] as Record<string, unknown>[],
  anthologyTableMissing: false,
}))

vi.mock('./supabaseClient', () => {
  const USER = { id: 'user-a' }
  const resolve = (c: Call): { data: unknown; error: unknown } => {
    const op = (n: string): unknown[] | undefined => c.ops.find(([k]) => k === n)?.[1]
    if (c.table === 'anthologies') {
      if (cloud.anthologyTableMissing) return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.anthologies'" } }
      if (op('upsert')) { cloud.anthologyRows.push(op('upsert')![0] as Record<string, unknown>); return { data: null, error: null } }
      if (op('select')) return { data: cloud.anthologyRows, error: null }
      return { data: [], error: null }
    }
    return { data: [], error: null } // items·quotes: 받을 것 없음
  }
  const builder = (table: string): unknown => {
    const call: Call = { table, ops: [] }
    cloud.calls.push(call)
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gt', 'lt', 'not', 'order', 'range', 'ilike', 'limit', 'update', 'insert', 'upsert', 'delete', 'single']) {
      b[m] = (...args: unknown[]) => { call.ops.push([m, args]); return b }
    }
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => Promise.resolve(resolve(call)).then(ok, fail)
    return b
  }
  return {
    isSupabaseConfigured: true,
    storedUserId: () => USER.id,
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: USER } }),
        getSession: async () => ({ data: { session: { user: USER } } }),
      },
      from: builder,
    },
  }
})
vi.mock('../utils/report', () => ({ reportProblem: vi.fn() }))

let local: { dirty: Record<string, unknown>[]; synced: string[]; received: unknown[]; cursor: string; itemCursor: string }
let enabled: boolean | null = null // null = 설정을 건드린 적 없음(기본)

function installWindow(): void {
  local = { dirty: [], synced: [], received: [], cursor: '', itemCursor: '' }
  const store = new Map<string, string>()
  if (enabled !== null) store.set('anthology_enabled', enabled ? '1' : '0')
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
  }
  ;(globalThis as Record<string, unknown>).window = {
    api: {
      sync: {
        getDirtyItems: async () => [], getDirtyQuotes: async () => [], getCoverPushItems: async () => [],
        upsertItemsFromCloud: async () => {}, upsertQuotesFromCloud: async () => {},
        getLastSyncAt: async () => '', setLastSyncAt: async (ts: string) => { local.itemCursor = ts },
        getDirtyAnthologies: async () => local.dirty,
        markAnthologySynced: async (id: string) => { local.synced.push(id) },
        upsertAnthologiesFromCloud: async (rows: unknown[]) => { local.received.push(...rows) },
        getAnthologySyncAt: async () => local.cursor,
        setAnthologySyncAt: async (ts: string) => { local.cursor = ts },
      },
      trash: { purgeExpired: async () => {} },
    },
  }
}

const A1 = '11111111-1111-4111-8111-111111111111'
const anthologyCalls = (): Call[] => cloud.calls.filter((c) => c.table === 'anthologies')

async function sync() {
  vi.resetModules()
  const { runSync } = await import('./syncService')
  return runSync()
}

beforeEach(() => {
  cloud.calls = []
  cloud.anthologyRows = []
  cloud.anthologyTableMissing = false
  enabled = null
})

describe('작품집 동기화', () => {
  it('작품집을 끈 기기: 작품집 표에 요청을 하나도 보내지 않고, 작품·명대사 동기화는 예전처럼 끝난다', async () => {
    enabled = false
    installWindow()
    const r = await sync()
    expect(r.failed).toBe(0)
    expect(anthologyCalls()).toHaveLength(0)
    expect(cloud.calls.some((c) => c.table === 'items')).toBe(true)
    expect(local.itemCursor).not.toBe('')
  })

  it('설정을 건드린 적 없는 기기(기본 켜짐): 고친 작품집을 올리고, 바뀐 작품집을 받아 오고, 기준 시각을 남긴다', async () => {
    installWindow()
    local.dirty = [{ id: A1, title: '올해의 책', entries: [{ id: 'e1' }], created_at: '2026-12-01 00:00:00.000', updated_at: '2026-12-01 00:00:00.000', is_deleted: 0, synced: 0 }]
    const r = await sync()
    expect(r.failed).toBe(0)
    const up = cloud.anthologyRows[0]
    expect(up).toMatchObject({ id: A1, user_id: 'user-a', title: '올해의 책', is_deleted: false, content: { v: 1, entries: [{ id: 'e1' }] } })
    expect(local.synced).toEqual([A1])
    expect(local.received).toHaveLength(1) // 방금 올린 것이 다시 내려옴 (이 기기에서는 같거나 더 새로워 그대로 둠)
    expect(local.cursor).not.toBe('')
  })

  it('올린 적 없이 지운 작품집은 클라우드에 보내지 않는다', async () => {
    enabled = true
    installWindow()
    local.dirty = [{ id: A1, title: 'x', entries: [], updated_at: '2026-12-01 00:00:00.000', is_deleted: 1, synced: 0 }]
    await sync()
    expect(cloud.anthologyRows).toHaveLength(0)
    expect(local.synced).toEqual([A1])
  })

  it('작품집을 꺼 둔 뒤에도 남아 있던 변경은 올리지만, 받아 오지는 않는다', async () => {
    enabled = false
    installWindow()
    local.dirty = [{ id: A1, title: 'x', entries: [], updated_at: '2026-12-01 00:00:00.000', is_deleted: 0, synced: 1 }]
    await sync()
    expect(cloud.anthologyRows).toHaveLength(1)
    expect(anthologyCalls().some((c) => c.ops.some(([m]) => m === 'select'))).toBe(false)
    expect(local.cursor).toBe('')
  })

  it('클라우드에 작품집 표가 아직 없으면: 작품집만 실패로 세고, 작품·명대사 동기화는 끝까지 한다', async () => {
    enabled = true
    installWindow()
    cloud.anthologyTableMissing = true
    local.dirty = [{ id: A1, title: 'x', entries: [], updated_at: '2026-12-01 00:00:00.000', is_deleted: 0, synced: 0 }]
    const r = await sync()
    expect(r.failed).toBeGreaterThan(0)
    expect(local.synced).toEqual([]) // 다음에 다시 올린다
    expect(local.cursor).toBe('') // 받지 못했으니 기준 시각을 넘기지 않음
    expect(local.itemCursor).not.toBe('') // 작품·명대사는 정상으로 마침
  })
})
