// 앱 겉모습 연결 — 시작 화면 닫기, 상태 표시줄 색, 안드로이드 뒤로 가기, 앱을 내릴 때 저장
import { isNativeApp } from '../utils/platform'
import { kvFlush } from '../utils/kv'

export function installNativeShell(): void {
  if (!isNativeApp()) return
  void (async () => {
    const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
      import('@capacitor/app'), import('@capacitor/status-bar'), import('@capacitor/splash-screen'),
    ])

    // 첫 그리기 뒤에 시작 화면을 닫는다 (launchAutoHide가 꺼져 있음)
    requestAnimationFrame(() => requestAnimationFrame(() => { void SplashScreen.hide().catch(() => { /* ignore */ }) }))

    const syncBar = () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark'
      void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => { /* ignore */ })
    }
    syncBar()
    new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-pal'] })

    await App.addListener('backButton', () => {
      const dialogs = document.querySelectorAll('[role="dialog"]')
      const top = dialogs[dialogs.length - 1]
      // 갈래 고르기처럼 닫을 수 없는 창은 Escape가 듣지 않으니 앱을 내린다
      if (!top || top.closest('[data-no-escape]')) { void App.minimizeApp(); return }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    await App.addListener('appStateChange', (s) => { if (!s.isActive) void kvFlush() })
  })()
}
