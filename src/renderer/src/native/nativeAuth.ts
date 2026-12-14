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

async function handleUrl(url: string, closeBrowser: () => Promise<void>): Promise<void> {
  const r = parseAuthCallback(url)
  if (!r) return
  if ('code' in r) {
    if (handled.has(r.code)) return
    handled.add(r.code)
  }
  try { await closeBrowser() } catch { /* 이미 닫힘 */ }
  if ('error' in r) { showToast(FAIL_TEXT); return }
  if (!isSupabaseConfigured || !supabase) return
  const { error } = await supabase.auth.exchangeCodeForSession(r.code)
  if (error) showToast(`${FAIL_TEXT} (${error.message})`)
}

export function installNativeAuthListener(): void {
  if (!isNativeApp() || installed) return
  installed = true
  void (async () => {
    try {
      const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
      const close = () => Browser.close()
      await App.addListener('appUrlOpen', ({ url }) => { void handleUrl(url, close) })
      // 안드로이드: 앱이 꺼진 채 돌아오면 알림 대신 시작 주소로 온다
      const launch = await App.getLaunchUrl()
      if (launch?.url) void handleUrl(launch.url, close)
    } catch (e) { console.error('앱 로그인 연결 실패:', e) }
  })()
}
