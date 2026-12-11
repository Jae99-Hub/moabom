// '작품집 사용' 설정 — 기본 켜짐. 설정에서 끈 사람만 '0'으로 남는다.
// 화면(useAnthology)·동기화(syncService)·웹 저장(webApi)이 모두 이것 하나를 본다.
export const ANTHOLOGY_KEY = 'anthology_enabled'

export function anthologyOn(): boolean {
  try { return localStorage.getItem(ANTHOLOGY_KEY) !== '0' } catch { return true }
}

export function setAnthologyOn(on: boolean): void {
  try { localStorage.setItem(ANTHOLOGY_KEY, on ? '1' : '0') } catch { /* ignore */ }
}
