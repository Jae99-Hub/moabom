import { describe, it, expect, vi, beforeEach } from 'vitest'

// 로그아웃 요청이 실패해도 이 기기의 로그인 정보는 지워진다 — 가짜 Supabase로 돌린다 (실제 서버에 닿지 않음)
const KEY = 'sb-testref-auth-token'
const sb = vi.hoisted(() => ({ signOutError: null as unknown, stopAutoRefresh: 0 }))

vi.mock('../utils/report', () => ({ reportProblem: vi.fn() }))
vi.mock('./supabaseClient', () => {
  const clearStoredSession = () => {
    for (const k of ['sb-testref-auth-token', 'sb-testref-auth-token-code-verifier', 'sb-testref-auth-token-user']) localStorage.removeItem(k)
  }
  return {
    isSupabaseConfigured: true,
    storedUserId: () => null,
    clearStoredSession,
    supabase: {
      auth: {
        signOut: async () => ({ error: sb.signOutError }),
        stopAutoRefresh: async () => { sb.stopAutoRefresh++ },
      },
    },
  }
})

const store = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
}

let signOutHere: typeof import('./auth').signOutHere
beforeEach(async () => {
  ;({ signOutHere } = await import('./auth'))
  store.clear()
  store.set(KEY, '{"user":{"id":"u1"}}')
  store.set('other', 'keep')
  sb.signOutError = null
  sb.stopAutoRefresh = 0
}, 60_000)

describe('signOutHere', () => {
  it('로그아웃 요청이 실패하면 저장된 로그인 정보를 직접 지운다', async () => {
    sb.signOutError = { message: 'Failed to fetch', status: 0 }
    await expect(signOutHere()).resolves.toBeUndefined()
    expect(store.has(KEY)).toBe(false)
    expect(store.get('other')).toBe('keep')
    expect(sb.stopAutoRefresh).toBe(1)
  })

  it('성공하면 supabase-js에 맡기고 직접 지우지 않는다', async () => {
    await signOutHere()
    expect(store.has(KEY)).toBe(true) // 가짜 supabase는 지우지 않으므로 그대로 남아 있음
    expect(sb.stopAutoRefresh).toBe(0)
  })
})
