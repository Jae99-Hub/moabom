// 앱 겉모습 연결 — 시작 화면 닫기, 상태 표시줄 색, 안드로이드 뒤로 가기, 앱을 내릴 때 저장
import { isNativeApp } from '../utils/platform'
import { kvFlush } from '../utils/kv'
import { hasActiveEscapeHandler } from '../hooks/useEscapeKey'

let installed = false

export function installNativeShell(): void {
  if (!isNativeApp() || installed) return
  installed = true

  // 시작 화면은 다른 연결이 실패해도 닫히게 따로 처리 (launchAutoHide가 꺼져 있음)
  void (async () => {
    try {
      const { SplashScreen } = await import('@capacitor/splash-screen')
      requestAnimationFrame(() => requestAnimationFrame(() => { void SplashScreen.hide().catch(() => { /* ignore */ }) }))
    } catch (e) { console.error('시작 화면 닫기 실패:', e) }
  })()

  void (async () => {
    try {
      const { StatusBar, Style } = await import('@capacitor/status-bar')
      const syncBar = () => {
        const dark = document.documentElement.getAttribute('data-theme') === 'dark'
        void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => { /* ignore */ })
      }
      syncBar()
      new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-pal'] })
    } catch (e) { console.error('상태 표시줄 연결 실패:', e) }
  })()

  void (async () => {
    try {
      const { App } = await import('@capacitor/app')
      await App.addListener('backButton', () => {
        const dialogs = document.querySelectorAll('[role="dialog"]')
        const top = dialogs[dialogs.length - 1]
        // 갈래 고르기처럼 닫을 수 없는 창은 Escape가 듣지 않으니 앱을 내린다
        if (top?.closest('[data-no-escape]')) { void App.minimizeApp(); return }
        // 열린 창이나 Esc로 닫히는 메뉴·검색이 있으면 닫고, 아무것도 없을 때만 앱을 내린다
        if (!top && !hasActiveEscapeHandler()) { void App.minimizeApp(); return }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      await App.addListener('appStateChange', (s) => { if (!s.isActive) void kvFlush() })
    } catch (e) { console.error('뒤로 가기 연결 실패:', e) }
  })()
}
