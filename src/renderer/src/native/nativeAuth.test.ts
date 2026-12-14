import { describe, it, expect } from 'vitest'
import { parseAuthCallback, shouldShowAppleHint, isAppleCancel } from './nativeAuth'

describe('parseAuthCallback', () => {
  it('code가 있으면 code를 돌려준다', () => {
    expect(parseAuthCallback('moabom://auth-callback?code=abc')).toEqual({ code: 'abc' })
  })
  it('error_description이 있으면 error를 돌려준다', () => {
    expect(parseAuthCallback('moabom://auth-callback?error=access_denied&error_description=x')).toEqual({ error: 'failed' })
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

describe('parseAuthCallback — host가 빈 옛 웹뷰 모양', () => {
  it('moabom:///auth-callback, moabom:/auth-callback도 읽는다', () => {
    expect(parseAuthCallback('moabom:///auth-callback?code=abc')).toEqual({ code: 'abc' })
    expect(parseAuthCallback('moabom:/auth-callback?code=abc')).toEqual({ code: 'abc' })
  })
  it('다른 경로는 여전히 null', () => {
    expect(parseAuthCallback('moabom:///other?code=abc')).toBeNull()
  })
})

describe('isAppleCancel', () => {
  it('영어 시스템 문구', () => {
    expect(isAppleCancel(new Error("The operation couldn't be completed. (com.apple.AuthenticationServices.AuthorizationError error 1001.)"))).toBe(true)
  })
  it('한국어 시스템 문구', () => {
    expect(isAppleCancel(new Error('작업을 완료할 수 없습니다. (com.apple.AuthenticationServices.AuthorizationError 오류 1001.)'))).toBe(true)
  })
  it('문자열·code 1001·cancel 문구', () => {
    expect(isAppleCancel('error 1001.')).toBe(true)
    expect(isAppleCancel({ code: '1001' })).toBe(true)
    expect(isAppleCancel(new Error('User canceled'))).toBe(true)
  })
  it('취소가 아닌 오류', () => {
    expect(isAppleCancel(new Error('network error 1000'))).toBe(false)
    expect(isAppleCancel(new Error('error 10012'))).toBe(false)
    expect(isAppleCancel(null)).toBe(false)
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
