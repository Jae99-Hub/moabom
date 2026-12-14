import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { __setKvBackend, kvInit, kvGet, type KvBackend } from '../utils/kv'

// 앱(아이폰·안드로이드)의 백업 — 가짜 Filesystem·Share로 돌린다 (실제 파일·Supabase에 닿지 않음)
const plug = vi.hoisted(() => ({
  writes: [] as { path: string; directory: string; data: string }[],
  shareResult: 'ok' as 'ok' | 'cancel' | 'error',
  shared: [] as { title?: string; files?: string[] }[],
  order: [] as string[],
}))

vi.mock('../utils/platform', () => ({
  isNativeApp: () => true,
  nativePlatform: () => 'ios',
  apiUrl: (p: string) => p,
  SITE_ORIGIN: 'https://example.invalid',
}))
vi.mock('../utils/report', () => ({ reportProblem: vi.fn() }))
vi.mock('./supabaseClient', () => ({ isSupabaseConfigured: false, storedUserId: () => null, supabase: null }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: async (o: { path: string; directory: string; data: string }) => {
      plug.writes.push(o); plug.order.push('write')
      return { uri: `file:///cache/${o.path}` }
    },
  },
}))
vi.mock('@capacitor/share', () => ({
  Share: {
    share: async (o: { title?: string; files?: string[] }) => {
      plug.order.push('share')
      // 공유창이 닫힐 때까지 기다렸다가 끝나는 것처럼
      await new Promise((r) => setTimeout(r, 5))
      if (plug.shareResult === 'cancel') throw new Error('Share canceled')
      if (plug.shareResult === 'error') throw new Error('boom')
      plug.shared.push(o)
      plug.order.push('share-done')
      return {}
    },
  },
}))

let mod: typeof import('./webApi')
beforeAll(async () => { mod = await import('./webApi') }, 60_000)

const files: Record<string, string> = {}
const memory: KvBackend = {
  loadAll: async () => ({ ...files }),
  save: async (k, v) => { if (v === null) delete files[k]; else files[k] = v },
}

beforeEach(async () => {
  plug.writes = []; plug.shared = []; plug.order = []; plug.shareResult = 'ok'
  for (const k of Object.keys(files)) delete files[k]
  files.moabom_items = JSON.stringify([{ id: 1, title: '지금 기록' }])
  files.moabom_quotes = '[]'
  __setKvBackend(memory)
  await kvInit()
})
afterEach(() => { __setKvBackend(null) })

describe('앱 백업 — 공유창으로 저장', () => {
  it('앱 임시 폴더에 JSON을 쓰고 공유창이 끝난 뒤에야 성공한다', async () => {
    let finished = false
    const p = mod.downloadBackup(null).then(() => { finished = true })
    await new Promise((r) => setTimeout(r, 0))
    expect(finished).toBe(false) // 공유창이 아직 열려 있음
    await p
    expect(plug.order).toEqual(['write', 'share', 'share-done'])
    expect(plug.writes[0]).toMatchObject({ directory: 'CACHE' })
    expect(plug.writes[0].path).toMatch(/^모아봄-백업-\d{4}-\d{2}-\d{2}\.json$/)
    expect(JSON.parse(plug.writes[0].data).items).toEqual([{ id: 1, title: '지금 기록' }])
    expect(plug.shared[0].files).toEqual([`file:///cache/${plug.writes[0].path}`])
  })

  it('공유창을 닫거나 실패하면 실패로 알린다', async () => {
    plug.shareResult = 'cancel'
    await expect(mod.downloadBackup(null)).rejects.toThrow('백업 파일을 저장하지 못했어요')
    plug.shareResult = 'error'
    await expect(mod.downloadBackup(null)).rejects.toThrow('백업 파일을 저장하지 못했어요')
  })
})

describe('앱 되돌리기 — 안전 백업이 먼저', () => {
  const backup = { items: [{ id: 9, title: '백업 기록' }], quotes: [], anthologies: [] }

  it('안전 백업 공유창을 닫으면 되돌리지 않고 지금 기록은 그대로', async () => {
    plug.shareResult = 'cancel'
    await expect(mod.restoreFromBackup(null, backup)).resolves.toEqual({ success: false, error: 'snapshot-failed' })
    expect(JSON.parse(kvGet('moabom_items')!)).toEqual([{ id: 1, title: '지금 기록' }])
  })

  it('안전 백업이 실패해도 되돌리지 않는다', async () => {
    plug.shareResult = 'error'
    await expect(mod.restoreFromBackup(null, backup)).resolves.toEqual({ success: false, error: 'snapshot-failed' })
    expect(JSON.parse(kvGet('moabom_items')!)).toEqual([{ id: 1, title: '지금 기록' }])
  })

  it('안전 백업을 저장한 뒤에만 되돌린다', async () => {
    await expect(mod.restoreFromBackup(null, backup)).resolves.toEqual({ success: true })
    expect(plug.writes[0].path).toMatch(/^모아봄-되돌리기-전-백업-/)
    expect(JSON.parse(plug.writes[0].data).items).toEqual([{ id: 1, title: '지금 기록' }])
    expect(JSON.parse(kvGet('moabom_items')!)).toEqual([{ id: 9, title: '백업 기록' }])
  })
})
