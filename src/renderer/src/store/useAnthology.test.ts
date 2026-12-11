import { describe, it, expect, vi, beforeEach } from 'vitest'

// 작품집 화면 상태(useAnthology)의 저장 순서 — 저장소(window.api.anthologies)는 손으로 늦추는 가짜
vi.mock('../utils/report', () => ({ reportProblem: vi.fn() }))
vi.mock('./dialogs', () => ({ showToast: vi.fn(), confirmDialog: vi.fn(), alertDialog: vi.fn() }))

type Doc = { id: string; title: string; entries: unknown[]; created_at: string; updated_at: string }
const store = new Map<string, Doc & { deleted: boolean }>()
const gates: { list?: (v: Doc[]) => void; remove?: () => void } = {}
const flush = () => new Promise((r) => setTimeout(r, 0))

function installWindow(): void {
  const ls = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => ls.set(k, v), removeItem: (k: string) => ls.delete(k),
  }
  ;(globalThis as Record<string, unknown>).window = {
    addEventListener: () => {},
    api: {
      anthologies: {
        // 목록은 손으로 풀어 줄 때까지 기다린다 (부른 순간의 저장소 상태를 돌려줌)
        list: () => { const snap = [...store.values()].filter((d) => !d.deleted); return new Promise((r) => { gates.list = () => r(snap) }) },
        save: async (d: Doc) => { const cur = store.get(d.id); if (cur?.deleted) return false; store.set(d.id, { ...d, updated_at: 'x', deleted: false }); return true },
        remove: (id: string) => new Promise((r) => { gates.remove = () => { const d = store.get(id); if (d && !d.deleted) { d.deleted = true; r(true) } else r(false) } }),
        restore: async (id: string) => { const d = store.get(id); if (d?.deleted) { d.deleted = false; return true } return false },
      },
    },
  }
  ;(globalThis as Record<string, unknown>).document = { addEventListener: () => {}, visibilityState: 'visible' }
}

async function freshStore() {
  vi.resetModules()
  installWindow()
  const { useAnthology } = await import('./useAnthology')
  return useAnthology
}

beforeEach(() => { store.clear(); gates.list = undefined; gates.remove = undefined })

describe('작품집 저장 순서', () => {
  it('불러오는 사이 만들어 저장한 작품집이 화면에서 사라지지 않는다', async () => {
    const useAnthology = await freshStore()
    const loading = useAnthology.getState().load()
    const a = useAnthology.getState().create('불러오는 중에 만든 것')
    await new Promise((r) => setTimeout(r, 20)) // 저장 끝 (지연 0)
    expect(store.has(a.id)).toBe(true)
    gates.list!([]) // 목록은 저장 전에 읽은 것
    await loading
    expect(useAnthology.getState().anthologies.map((x) => x.id)).toEqual([a.id])
  })

  it('지운 직후 되돌리기를 눌러도, 지우기가 끝난 뒤에 되살려 결국 남아 있다', async () => {
    const useAnthology = await freshStore()
    const a = useAnthology.getState().create('되돌릴 것')
    await new Promise((r) => setTimeout(r, 20))
    const removed = useAnthology.getState().remove(a.id)!
    useAnthology.getState().restore(removed.anthology, removed.index) // 지우기 응답보다 먼저
    await flush()
    expect(store.get(a.id)!.deleted).toBe(false) // 아직 지우는 중 — 되살리기는 기다린다
    gates.remove!()
    await new Promise((r) => setTimeout(r, 20))
    expect(store.get(a.id)!.deleted).toBe(false)
    expect(useAnthology.getState().anthologies.map((x) => x.id)).toEqual([a.id])
  })

  it('불러오는 사이 지운 작품집은 옛 목록에 있어도 다시 나타나지 않는다', async () => {
    const useAnthology = await freshStore()
    const a = useAnthology.getState().create('지울 것')
    await new Promise((r) => setTimeout(r, 20))
    const loading = useAnthology.getState().load()
    useAnthology.getState().remove(a.id)
    gates.list!([{ ...store.get(a.id)! }]) // 지우기 전에 읽은 목록
    await loading
    expect(useAnthology.getState().anthologies).toHaveLength(0)
    gates.remove!()
  })

  it('고르는 사이 지워진 작품집에 담으려 하면 담지 않고 알려 준다 (제목 없는 새 작품집을 만들지 않음)', async () => {
    const useAnthology = await freshStore()
    const item = { id: 1, title: '데미안', item_type: 'book', review: '감상' } as never
    const r = useAnthology.getState().addPicked({ anthologyId: '00000000-0000-4000-8000-000000000000' }, item, [], { review: true, quoteIds: [] })
    expect(r).toBeNull()
    expect(useAnthology.getState().anthologies).toHaveLength(0)
  })
})
