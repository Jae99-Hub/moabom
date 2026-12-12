// 화면 모양 — 새 화면(시안 I, 기본) / 예전 화면.
// <html data-look="bookshop">이면 새 화면의 색·글꼴·틀(components/shop)을 쓴다. 예전 화면은 이 값을 지운다.
// 설정 > 화면에서 바꾸면 그 자리에서 바로 바뀐다 (이 기기에만 저장).
import { useSyncExternalStore } from 'react'

export type Look = 'current' | 'bookshop'
const KEY = 'look'
const listeners = new Set<() => void>()

function savedLook(): Look {
  try { return localStorage.getItem(KEY) === 'classic' ? 'current' : 'bookshop' } catch { return 'bookshop' }
}

function apply(look: Look): void {
  if (typeof document === 'undefined') return
  if (look === 'bookshop') document.documentElement.dataset.look = 'bookshop'
  else delete document.documentElement.dataset.look
}

/** 화면을 그리기 전에 한 번 — 저장해 둔 모양을 <html>에 붙인다 */
export function applySavedLook(): void { apply(savedLook()) }

export const getLook = (): Look =>
  typeof document !== 'undefined' && document.documentElement.dataset.look === 'bookshop' ? 'bookshop' : 'current'

/** 새 화면인지 — 작품집 읽기 화면처럼 새 화면에서만 조작을 줄이는 곳에서 쓴다 */
export const isNewLook = (): boolean => getLook() === 'bookshop'

export function setLook(look: Look): void {
  try { localStorage.setItem(KEY, look === 'bookshop' ? 'new' : 'classic') } catch { /* ignore */ }
  apply(look)
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function useLook(): Look {
  return useSyncExternalStore(subscribe, getLook, () => 'current')
}
