// 앱(아이폰·안드로이드) 로그인 — Google은 앱 안 브라우저로 갔다가 moabom://auth-callback으로 돌아온다 (PKCE)
import { supabase, isSupabaseConfigured } from '../api/supabaseClient'
import { showToast } from '../store/dialogs'
import { isNativeApp } from '../utils/platform'

export const APPLE_HINT_TEXT = 'PC·웹에서 Google로 쓰셨다면 Google로 로그인하세요'
export const APPLE_HINT_KEY = 'appleHintShown'

/** 돌아온 주소에서 일회용 코드나 오류를 꺼낸다. 우리 주소가 아니면 null.
 *  옛 안드로이드 웹뷰는 moabom://auth-callback의 host를 비워 두므로, 주소 종류를 https로 바꿔 같은 방식으로 읽는다 */
export function parseAuthCallback(url: string): { code: string } | { error: string } | null {
  if (!/^moabom:/i.test(url)) return null
  let u: URL
  try { u = new URL(url.replace(/^moabom:/i, 'https:')) } catch { return null }
  if (u.host !== 'auth-callback' && u.pathname.replace(/^\/+/, '') !== 'auth-callback') return null
  const code = u.searchParams.get('code')
  if (code) return { code }
  if (u.searchParams.get('error_description') || u.searchParams.get('error')) return { error: 'failed' }
  return null
}

/** Apple 로그인 창을 사용자가 직접 닫은 것인지. iOS 플러그인은 오류 번호 없이 시스템 문구(…error 1001.)만 준다 */
export function isAppleCancel(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : String((e as { message?: unknown })?.message ?? '')
  const code = (e as { code?: unknown } | null)?.code
  return /cancel/i.test(msg) || /\b1001\b/.test(msg) || String(code) === '1001'
}

/** Apple로 처음 들어온 빈 계정에 Google 안내를 한 번 보여 줄지 */
export function shouldShowAppleHint(p: { provider: string | undefined; itemCount: number; alreadyShown: boolean }): boolean {
  return p.provider === 'apple' && p.itemCount === 0 && !p.alreadyShown
}

let installed = false
const handled = new Set<string>() // 같은 코드를 두 번 바꾸지 않게 (시작 주소와 앱 열림 알림이 겹칠 수 있음)

const FAIL_TEXT = '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'

/** 이미 로그인돼 있는지 (실패해도 '아니오'로 본다) */
async function hasSession(): Promise<boolean> {
  try { return !!(await supabase.auth.getSession()).data.session } catch { return false }
}

/** 돌아온 로그인 주소를 처리한다. fromLaunch: 앱이 시작할 때 받은 주소(안드로이드 getLaunchUrl).
 *  OS가 꺼 둔 앱을 되살리면 예전에 이미 쓴 시작 주소가 다시 오는데, 그때는 이미 로그인돼 있으니 실패 알림을 띄우지 않는다 */
export async function handleAuthUrl(url: string, closeBrowser: () => Promise<void>, fromLaunch = false): Promise<void> {
  const r = parseAuthCallback(url)
  if (!r) return
  if ('code' in r) {
    if (handled.has(r.code)) return
    handled.add(r.code)
  }
  try { await closeBrowser() } catch { /* 이미 닫힘 */ }
  const ready = isSupabaseConfigured && !!supabase
  let failText: string | null = null
  if ('error' in r) failText = FAIL_TEXT
  else if (ready) {
    const { error } = await supabase.auth.exchangeCodeForSession(r.code)
    if (error) failText = `${FAIL_TEXT} (${error.message})`
  }
  if (!failText) return
  if (fromLaunch && ready && await hasSession()) return // 예전 시작 주소 — 이미 로그인돼 있음
  showToast(failText)
}

export function installNativeAuthListener(): void {
  if (!isNativeApp() || installed) return
  installed = true
  void (async () => {
    try {
      const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
      const close = () => Browser.close()
      await App.addListener('appUrlOpen', ({ url }) => { void handleAuthUrl(url, close) })
      // 안드로이드: 앱이 꺼진 채 돌아오면 알림 대신 시작 주소로 온다
      const launch = await App.getLaunchUrl()
      if (launch?.url) void handleAuthUrl(launch.url, close, true)
    } catch (e) { console.error('앱 로그인 연결 실패:', e) }
  })()
}
