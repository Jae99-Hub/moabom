import { describe, it, expect, vi, afterEach } from 'vitest'
import { classifyOutage, checkOutage } from './outage'

const cfg = { url: 'https://x.supabase.co', anonKey: 'k' }
const ok = () => Promise.resolve(new Response('', { status: 200 }))
const down = () => Promise.reject(new TypeError('Failed to fetch'))

describe('classifyOutage', () => {
  it('supabase가 되면 ok', () => {
    expect(classifyOutage({ supabaseReachable: true, siteReachable: true })).toBe('ok')
    expect(classifyOutage({ supabaseReachable: true, siteReachable: false })).toBe('ok')
  })
  it('supabase만 안 되면 server-down', () => {
    expect(classifyOutage({ supabaseReachable: false, siteReachable: true })).toBe('server-down')
  })
  it('둘 다 안 되면 offline', () => {
    expect(classifyOutage({ supabaseReachable: false, siteReachable: false })).toBe('offline')
  })
})

describe('checkOutage', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('navigator.onLine이 false면 바로 offline (요청 없이)', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const f = vi.fn(ok) as unknown as typeof fetch
    expect(await checkOutage(f, cfg)).toBe('offline')
    expect(f).not.toHaveBeenCalled()
  })
  it('사용자 헤더 없이 no-cors로 부른다', async () => {
    const f = vi.fn(ok)
    await checkOutage(f as unknown as typeof fetch, cfg)
    for (const [, init] of f.mock.calls as unknown as [string, RequestInit][]) {
      expect(init.mode).toBe('no-cors')
      expect(init.headers).toBeUndefined()
    }
  })
  it('supabase는 reject, manifest는 200이면 server-down', async () => {
    const f = ((u: string) => (String(u).includes('/auth/v1/health') ? down() : ok())) as unknown as typeof fetch
    expect(await checkOutage(f, cfg)).toBe('server-down')
  })
  it('둘 다 reject면 offline', async () => {
    expect(await checkOutage(down as unknown as typeof fetch, cfg)).toBe('offline')
  })
  it('응답이 오면 상태와 상관없이 닿은 것 (ok)', async () => {
    const f = (() => Promise.resolve(new Response('', { status: 503 }))) as unknown as typeof fetch
    expect(await checkOutage(f, cfg)).toBe('ok')
  })
  it('supabase 주소가 비어 있으면 닿지 않는 것으로 본다', async () => {
    expect(await checkOutage(ok as unknown as typeof fetch, { url: '', anonKey: '' })).toBe('server-down')
  })
})
