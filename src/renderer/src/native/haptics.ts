// 앱에서만 가벼운 진동 — 웹·데스크톱에서는 아무것도 하지 않는다
import { isNativeApp } from '../utils/platform'

export function tap(): void {
  if (!isNativeApp()) return
  void (async () => {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({ style: ImpactStyle.Light })
    } catch { /* 진동이 안 돼도 괜찮음 */ }
  })()
}
