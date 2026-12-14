import { describe, it, expect, vi, afterEach } from 'vitest'
// @ts-expect-error — Vercel 함수는 JS라 타입 선언이 없음
import { makeClientSecret } from '../../api/_apple.js'
// @ts-expect-error — Vercel 함수는 JS라 타입 선언이 없음
import handler from '../../api/apple-revoke.js'

const b64 = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const text = (s: string): unknown => JSON.parse(new TextDecoder().decode(b64(s)))

async function makePem(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
  let bin = ''
  for (const b of der) bin += String.fromCharCode(b)
  const body = btoa(bin).match(/.{1,64}/g)!.join('\n')
  return { pem: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`, publicKey: pair.publicKey }
}

describe('Apple client secret', () => {
  it('ES256 JWT를 만들고 공개 키로 서명이 검증된다', async () => {
    const { pem, publicKey } = await makePem()
    const jwt: string = await makeClientSecret({ teamId: 'TEAM123456', keyId: 'KEY1234567', clientId: 'com.example.app', privateKeyPem: pem, now: 1_700_000_000 })
    const [h, p, s] = jwt.split('.')
    expect(text(h)).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
    const payload = text(p) as Record<string, unknown>
    expect(payload.iss).toBe('TEAM123456')
    expect(payload.aud).toBe('https://appleid.apple.com')
    expect(payload.sub).toBe('com.example.app')
    expect((payload.exp as number) - (payload.iat as number)).toBe(300)
    expect(payload.iat).toBe(1_700_000_000)
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, b64(s), new TextEncoder().encode(`${h}.${p}`))
    expect(ok).toBe(true)
  })

  it('줄바꿈이 \\n 글자로 들어온 키(환경 변수)도 읽는다', async () => {
    const { pem } = await makePem()
    const jwt: string = await makeClientSecret({ teamId: 'T', keyId: 'K', clientId: 'c', privateKeyPem: pem.replace(/\n/g, '\\n'), now: 1 })
    expect(jwt.split('.')).toHaveLength(3)
  })
})

describe('apple-revoke 함수', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  const url = 'https://x.app/api/apple-revoke'
  const post = (headers: Record<string, string> = {}) =>
    new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ code: 'c' }) })

  function stub(userOk: boolean) {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://sb.test')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
    const fetchMock = vi.fn(async (u: string) => new Response('{}', { status: String(u).includes('/auth/v1/user') && !userOk ? 401 : 200 }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  const appleCalls = (m: ReturnType<typeof vi.fn>) => m.mock.calls.filter((c) => String(c[0]).includes('appleid.apple.com')).length

  it('Authorization 없으면 401, Apple 호출 없음', async () => {
    const m = stub(true)
    const res = (await handler(post())) as Response
    expect(res.status).toBe(401)
    expect(m).not.toHaveBeenCalled()
  })

  it('Supabase가 토큰을 거절하면 401, Apple 호출 없음', async () => {
    const m = stub(false)
    const res = (await handler(post({ authorization: 'Bearer bad' }))) as Response
    expect(res.status).toBe(401)
    expect(appleCalls(m)).toBe(0)
  })

  it('GET은 405', async () => {
    stub(true)
    expect(((await handler(new Request(url))) as Response).status).toBe(405)
  })

  it('앱 출처의 OPTIONS는 204와 허용 헤더', async () => {
    const res = (await handler(new Request(url, { method: 'OPTIONS', headers: { origin: 'capacitor://localhost' } }))) as Response
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect(res.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
    expect(res.headers.get('access-control-allow-headers')).toBe('authorization, content-type')
  })
})
