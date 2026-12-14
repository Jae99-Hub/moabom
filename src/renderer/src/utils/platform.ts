// 앱(아이폰·안드로이드) 판별과 주소 — 웹·데스크톱은 그대로 두고 앱에서만 달라지게 한다
import { Capacitor } from '@capacitor/core'

export const SITE_ORIGIN = 'https://moabom-app.vercel.app'

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

export function nativePlatform(): 'ios' | 'android' | 'web' {
  const p = Capacitor.getPlatform()
  return p === 'ios' || p === 'android' ? p : 'web'
}

// 앱 안에서는 같은 사이트 주소가 없으므로 서버 주소를 붙여 부른다
export function apiUrl(path: string): string {
  if (!isNativeApp()) return path
  return SITE_ORIGIN + (path.startsWith('/') ? path : `/${path}`)
}
