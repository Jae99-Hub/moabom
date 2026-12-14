// 로그인·로그아웃 — 로그인 화면과 설정 창이 같은 코드를 쓰도록 한 곳에
import { supabase, isSupabaseConfigured, clearStoredSession } from './supabaseClient'
import { reportProblem } from '../utils/report'
import { isAppleCancel } from '../native/nativeAuth'
import { isNativeApp, nativePlatform, SITE_ORIGIN } from '../utils/platform'

export type InAppBrowser = 'kakao' | 'android' | 'ios'

/** 앱 안 브라우저(카카오톡·네이버·인스타그램·페이스북·라인 등) — Google이 이런 곳의 로그인을 막아 둠(403 disallowed_useragent) */
export function detectInAppBrowser(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): InAppBrowser | null {
  if (!/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|Whale\/[\d.]+.*inapp|; wv\)/i.test(ua)) return null
  if (/KAKAOTALK/i.test(ua)) return 'kakao'
  return /Android/i.test(ua) ? 'android' : 'ios'
}

/** 이 페이지를 바깥 브라우저로 여는 주소. 아이폰 앱들은 이런 주소가 없어 메뉴에서 직접 열어야 함(null) */
export function externalBrowserUrl(kind: InAppBrowser, href: string): string | null {
  if (kind === 'kakao') return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`
  if (kind === 'android') {
    const u = new URL(href)
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
  }
  return null
}

/** Google 로그인 시작. 실패하면 사용자에게 보여 줄 문구, 성공하면 null.
 *  데스크톱: 기본 브라우저에서 로그인 → localhost:3000이 받아 moabom://로 앱에 일회용 코드 전달(PKCE)
 *  웹: 이 창이 Google 로그인으로 이동했다가 돌아옴 */
export async function startGoogleSignIn(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return '로그인을 쓸 수 없는 환경이에요.'
  const desktop = !!window.authBridge
  const app = isNativeApp()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: app ? 'moabom://auth-callback' : desktop ? 'http://localhost:3000' : window.location.origin,
      skipBrowserRedirect: desktop || app,
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) return `잠시 뒤 다시 시도해 주세요. (${error.message})`
  if (app) {
    // 앱: 앱 안 브라우저로 열고, 끝나면 moabom://auth-callback으로 돌아온다 (native/nativeAuth.ts가 받음)
    if (!data.url) return '로그인 주소를 받지 못했어요. 잠시 뒤 다시 시도해 주세요.'
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url: data.url })
    } catch { return '브라우저를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.' }
  } else if (desktop) {
    if (!data.url) return '로그인 주소를 받지 못했어요. 잠시 뒤 다시 시도해 주세요.'
    try { await window.authBridge!.openExternal(data.url) } catch { return '브라우저를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.' }
  }
  return null
}

/** 이 기기에서만 로그아웃 — 기본값(global)은 다른 기기·데스크톱 앱의 로그인까지 모두 끊었음.
 *  로그아웃 요청이 실패하면(인터넷 끊김 등) supabase-js는 저장된 로그인을 그대로 둔다 → 직접 지운다.
 *  (계정 삭제 뒤라면 새로고침했을 때 지운 계정으로 다시 열리던 것) */
export async function signOutHere(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return
  let failed: unknown = null
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    failed = error
  } catch (e) { failed = e ?? new Error('signOut threw') }
  if (!failed) return
  reportProblem('auth.signOut', failed)
  try { await supabase.auth.stopAutoRefresh() } catch { /* 이미 멈춤 */ } // 지운 뒤 갱신이 다시 저장하지 않게
  clearStoredSession()
}

const APPLE_CLIENT_ID = 'com.jae99.moabom'

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** 원래 nonce(Supabase에 줌)와 그 SHA-256(Apple에 줌) */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = toHex(crypto.getRandomValues(new Uint8Array(16)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  return { raw, hashed: toHex(new Uint8Array(digest)) }
}

async function appleAuthorize(hashedNonce: string) {
  const { SignInWithApple } = await import('@capacitor-community/apple-sign-in')
  const { response } = await SignInWithApple.authorize({
    clientId: APPLE_CLIENT_ID,
    redirectURI: SITE_ORIGIN, // 아이폰 앱에서는 쓰이지 않지만 필수 칸
    scopes: 'email name',
    nonce: hashedNonce,
  })
  return response
}

/** Apple 로그인(아이폰 앱 전용). 실패하면 보여 줄 문구, 성공하면 null. 직접 취소한 것은 문구 없이 null */
export async function startAppleSignIn(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return '로그인을 쓸 수 없는 환경이에요.'
  if (nativePlatform() !== 'ios') return '아이폰 앱에서만 쓸 수 있어요.'
  try {
    const { raw, hashed } = await makeNonce()
    const r = await appleAuthorize(hashed)
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: r.identityToken, nonce: raw })
    if (error) return `잠시 뒤 다시 시도해 주세요. (${error.message})`
    return null
  } catch (e) {
    if (isAppleCancel(e)) return null // 사용자가 닫음
    const msg = e instanceof Error ? e.message : String(e)
    return `잠시 뒤 다시 시도해 주세요. (${msg})`
  }
}

/** Apple 로그인 때 받은 일회용 코드를 새로 받아 온다 (계정 삭제 때 Apple 연결을 끊는 데 씀) */
export async function getAppleAuthorizationCode(): Promise<string> {
  if (nativePlatform() !== 'ios') throw new Error('아이폰 앱에서만 쓸 수 있어요')
  const { hashed } = await makeNonce()
  const r = await appleAuthorize(hashed)
  return r.authorizationCode
}
