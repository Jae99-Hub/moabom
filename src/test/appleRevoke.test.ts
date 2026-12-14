import { describe, it, expect } from 'vitest'
// @ts-expect-error — Vercel 함수는 JS라 타입 선언이 없음
import { makeClientSecret } from '../../api/_apple.js'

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
