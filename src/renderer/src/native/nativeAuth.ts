// 앱(아이폰·안드로이드) 로그인 — Google은 앱 안 브라우저로 갔다가 moabom://auth-callback으로 돌아온다 (PKCE)
import { supabase, isSupabaseConfigured } from '../api/supabaseClient'
import { showToast } from '../store/dialogs'
import { isNativeApp } from '../utils/platform'

export const APPLE_HINT_TEXT = 'PC·웹에서 Google로 쓰셨다면 Google로 로그인하세요'
export const APPLE_HINT_KEY = 'appleHintShown'

/** 돌아온 주소에서 일회용 코드나 오류를 꺼낸다. 우리 주소가 아니면 null */
export function parseAuthCallback(url: string): { code: string } | { error: string } | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'moabom:' || u.host !== 'auth-callback') return null
  const code = u.searchParams.get('code')
  if (code) return { code }
  const error = u.searchParams.get('error_description')
  if (error) return { error }
  return null
}

/** Apple로 처음 들어온 빈 계정에 Google 안내를 한 번 보여 줄지 */
export function shouldShowAppleHint(p: { provider: string | undefined; itemCount: number; alreadyShown: boolean }): boolean {
  return p.provider === 'apple' && p.itemCount === 0 && !p.alreadyShown
}

let installed = false

export function installNativeAuthListener(): void {
  if (!isNativeApp() || installed) return
  installed = true
  void (async () => {
    const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
    await App.addListener('appUrlOpen', async ({ url }) => {
      const r = parseAuthCallback(url)
      if (!r) return
      try { await Browser.close() } catch { /* 이미 닫힘 */ }
      if ('error' in r) { showToast(`로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요. (${r.error})`); return }
      if (!isSupabaseConfigured || !supabase) return
      const { error } = await supabase.auth.exchangeCodeForSession(r.code)
      if (error) showToast(`로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요. (${error.message})`)
    })
  })()
}
