import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'

// 웹 백업 파일의 작품집 — 메모리의 가짜 클라우드로 돌린다 (실제 Supabase에 닿지 않음)
const USER = 'aaaaaaaa-0000-4000-8000-000000000001'
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002'
const A1 = '11111111-1111-4111-8111-111111111111'
const A2 = '22222222-2222-4222-8222-222222222222'
const TAKEN = '33333333-3333-4333-8333-333333333333'

const cloud = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }))

vi.mock('./supabaseClient', () => {
  const from = (table: string) => {
    if (table !== 'anthologies') throw new Error(`unexpected table ${table}`)
    let patch: Record<string, unknown> | null = null
    const filters: [string, unknown][] = []
    const mine = (r: Record<string, unknown>) => r.user_id === USER // RLS: 자기 행만
    const b = {
      update: (p: Record<string, unknown>) => { patch = p; return b },
      eq: (k: string, v: unknown) => { filters.push([k, v]); return b },
      select: async () => {
        const hit = cloud.rows.filter((r) => mine(r) && filters.every(([k, v]) => r[k] === v))
        hit.forEach((r) => Object.assign(r, patch))
        return { data: hit.map((r) => ({ id: r.id })), error: null }
      },
      insert: async (row: Record<string, unknown>) => {
        if (cloud.rows.some((r) => r.id === row.id)) return { error: { code: '23505' } }
        if (row.user_id !== USER) return { error: { code: '42501' } }
        cloud.rows.push({ ...row })
        return { error: null }
      },
    }
    return b
  }
  return { isSupabaseConfigured: true, storedUserId: () => USER, supabase: { from } }
})

const store = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
}

const entry = { id: 'e1', sourceItemId: 1, title: '데미안', item_type: 'book', review: '작품집 감상', reviewIncluded: true, quotes: [] }
const file = (extra: Record<string, unknown> = {}) => JSON.stringify({ app: 'moabom', items: [{ id: 1, title: '데미안' }], quotes: [], ...extra })

// 처음 불러오기(변환)는 오래 걸릴 수 있어 테스트 시간 제한(20초) 밖에서 한 번만 한다
let mod: typeof import('./webApi')
beforeAll(async () => { mod = await import('./webApi') }, 60_000)

beforeEach(() => { cloud.rows = []; store.clear() })

describe('웹 백업 파일의 작품집', () => {
  it('작품집이 없는 예전 백업 파일도 그대로 읽는다', async () => {
    const { readBackupFile } = mod
    const b = readBackupFile(file())
    expect(b.items).toHaveLength(1)
    expect(b.anthologies).toEqual([])
  })

  it('작품집을 읽을 때 번호가 이상한 것은 버린다', async () => {
    const { readBackupFile } = mod
    const b = readBackupFile(file({ anthologies: [
      { id: A1, title: '올해의 책', entries: [entry], created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
      { id: 'not-uuid', title: 'x', entries: [] }, null, 'oops',
    ] }))
    expect(b.anthologies.map((a) => a.id)).toEqual([A1])
    expect(b.anthologies[0].entries[0]).toMatchObject({ review: '작품집 감상' })
  })

  it('로그인: 같은 번호는 그 자리를 백업 내용으로(지운 것도 되살림), 없는 것은 새로, 남의 번호면 새 번호로 넣는다', async () => {
    const { restoreAnthologiesFromBackup } = mod
    cloud.rows = [
      { id: A1, user_id: USER, title: '지금 제목', content: { v: 1, entries: [] }, is_deleted: true, deleted_at: '2026-12-01' },
      { id: TAKEN, user_id: OTHER, title: '남의 작품집', content: {} },
    ]
    await restoreAnthologiesFromBackup(USER, [
      { id: A1, title: '백업 제목', entries: [entry] as never, created_at: '', updated_at: '' },
      { id: A2, title: '새로', entries: [], created_at: '2026-11-01T00:00:00Z', updated_at: '' },
      { id: TAKEN, title: '번호가 겹친 것', entries: [], created_at: '', updated_at: '' },
    ])
    const a1 = cloud.rows.find((r) => r.id === A1)!
    expect(a1).toMatchObject({ title: '백업 제목', is_deleted: false, deleted_at: null })
    expect((a1.content as { entries: unknown[] }).entries).toHaveLength(1)
    expect(cloud.rows.find((r) => r.id === A2)).toMatchObject({ user_id: USER, title: '새로' })
    expect(cloud.rows.find((r) => r.id === TAKEN)).toMatchObject({ user_id: OTHER, title: '남의 작품집' }) // 남의 것은 그대로
    expect(cloud.rows.filter((r) => r.title === '번호가 겹친 것' && r.user_id === USER)).toHaveLength(1)
  })

  it('로그인 안 함: 이 브라우저의 작품집에 합치고, 백업에 없던 작품집은 그대로 둔다', async () => {
    const { restoreAnthologiesFromBackup } = mod
    store.set('moabom_anthologies', JSON.stringify([
      { id: A2, title: '지금만 있는 것', entries: [], created_at: '', updated_at: '', is_deleted: false, deleted_at: null },
    ]))
    await restoreAnthologiesFromBackup(null, [{ id: A1, title: '백업', entries: [], created_at: '', updated_at: '' }])
    const list = JSON.parse(store.get('moabom_anthologies')!) as { id: string; title: string }[]
    expect(list.map((a) => a.title).sort()).toEqual(['백업', '지금만 있는 것'])
  })
})
