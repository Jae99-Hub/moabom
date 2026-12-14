import { describe, it, expect } from 'vitest'
// @ts-expect-error — Vercel 함수는 JS라 타입 선언이 없음
import { canonicalRedirect, normalizeQuery, withCors, APP_ORIGINS } from '../../api/_shared.js'

const follow = (url: string): string | null => {
  const res = canonicalRedirect(new Request(url)) as Response | null
  return res ? res.headers.get('location') : null
}

describe('검색 서버 주소 정리', () => {
  it('정리된 검색어 하나만 있으면 그대로 처리', () => {
    expect(follow('https://x.app/api/books?q=%EB%8D%B0%EB%AF%B8%EC%95%88')).toBeNull()
  })

  it("'가 든 검색어도 되돌림이 반복되지 않음", () => {
    const first = follow("https://x.app/api/tmdb?q=schindler's list")
    expect(first === null || follow(first) === null).toBe(true)
    expect(follow('https://x.app/api/tmdb?q=schindler%27s%20list')).toBeNull()
  })

  it('다른 값을 덧붙이거나 대소문자·공백이 다르면 정리된 주소로 한 번만 보냄', () => {
    const to = follow('https://x.app/api/books?q=Dune%20%20&cb=1')
    expect(to).not.toBeNull()
    expect(new URL(to!).searchParams.get('q')).toBe('dune')
    expect([...new URL(to!).searchParams.keys()]).toEqual(['q'])
    expect(follow(to!)).toBeNull()
  })

  it('이모지를 반으로 자르지 않고, 자른 뒤 끝 공백도 정리', () => {
    expect(Array.from(normalizeQuery('a'.repeat(99) + '😀😀'))).toHaveLength(100)
    expect(normalizeQuery('a'.repeat(99) + ' b')).toBe('a'.repeat(99))
  })
})

describe('앱 출처 CORS', () => {
  const run = (origin: string | null, res: Response = new Response('[]')) =>
    withCors(new Request('https://x.app/api/books?q=a', origin ? { headers: { origin } } : {}), res) as Response

  it('앱 출처 목록', () => {
    expect(APP_ORIGINS).toEqual(['capacitor://localhost', 'https://localhost'])
  })

  it('capacitor origin gets ACAO', () => {
    const res = run('capacitor://localhost')
    expect(res.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect(res.headers.get('vary')).toContain('Origin')
  })

  it('https://localhost (Android)도 허용', () => {
    expect(run('https://localhost').headers.get('access-control-allow-origin')).toBe('https://localhost')
  })

  it('other origin gets no ACAO', () => {
    const res = run('https://evil.example')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
    expect(res.headers.get('vary')).toContain('Origin')
  })

  it('same-origin web request keeps Vary', () => {
    const res = run(null)
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
    expect(res.headers.get('vary')).toContain('Origin')
  })

  it('308 리다이렉트(헤더 수정 불가)도 감싸고 status·location·본문 유지', async () => {
    const redirect = canonicalRedirect(new Request('https://x.app/api/books?q=Dune')) as Response
    const res = run('capacitor://localhost', redirect)
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe('https://x.app/api/books?q=dune')
    expect(res.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
  })

  it('원래 Vary가 있으면 합치고, 본문·상태·캐시 헤더 유지', async () => {
    const orig = new Response('{"a":1}', { status: 502, headers: { Vary: 'Accept-Encoding', 'Cache-Control': 'no-store' } })
    const res = run('https://localhost', orig)
    expect(res.status).toBe(502)
    expect(res.headers.get('vary')).toBe('Accept-Encoding, Origin')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe('{"a":1}')
  })
})
