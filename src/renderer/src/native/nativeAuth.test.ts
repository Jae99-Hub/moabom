import { describe, it, expect } from 'vitest'
import { parseAuthCallback, shouldShowAppleHint } from './nativeAuth'

describe('parseAuthCallback', () => {
  it('code가 있으면 code를 돌려준다', () => {
    expect(parseAuthCallback('moabom://auth-callback?code=abc')).toEqual({ code: 'abc' })
  })
  it('error_description이 있으면 error를 돌려준다', () => {
    expect(parseAuthCallback('moabom://auth-callback?error=access_denied&error_description=x')).toEqual({ error: 'x' })
  })
  it('다른 주소는 null', () => {
    expect(parseAuthCallback('https://example.com')).toBeNull()
    expect(parseAuthCallback('moabom://other?code=abc')).toBeNull()
    expect(parseAuthCallback('not a url')).toBeNull()
  })
  it('code도 error도 없으면 null', () => {
    expect(parseAuthCallback('moabom://auth-callback')).toBeNull()
  })
})

describe('shouldShowAppleHint', () => {
  it('Apple로 들어온 빈 계정에서 처음 한 번만', () => {
    expect(shouldShowAppleHint({ provider: 'apple', itemCount: 0, alreadyShown: false })).toBe(true)
    expect(shouldShowAppleHint({ provider: 'apple', itemCount: 0, alreadyShown: true })).toBe(false)
    expect(shouldShowAppleHint({ provider: 'apple', itemCount: 3, alreadyShown: false })).toBe(false)
    expect(shouldShowAppleHint({ provider: 'google', itemCount: 0, alreadyShown: false })).toBe(false)
    expect(shouldShowAppleHint({ provider: undefined, itemCount: 0, alreadyShown: false })).toBe(false)
  })
})
