// 바깥 주소 링크 — 웹은 새 탭, 데스크톱은 메인 프로세스가 기본 브라우저로 연다. 앱은 앱 안 브라우저로 연다.
import { isNativeApp, SITE_ORIGIN } from './platform'

export const PRIVACY_URL = `${SITE_ORIGIN}/privacy.html`

/** <a target="_blank">의 onClick에 붙인다. 앱에서만 기본 동작을 막고 앱 안 브라우저로 연다 */
export function openLinkInApp(e: { preventDefault(): void }, url: string): void {
  if (!isNativeApp()) return
  e.preventDefault()
  void import('@capacitor/browser').then(({ Browser }) => Browser.open({ url })).catch(() => { /* 열지 못함 — 다시 누르면 됨 */ })
}
