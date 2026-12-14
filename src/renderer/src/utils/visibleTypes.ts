// 보이는 갈래 — 앱(아이폰·안드로이드)에서만 고른다. 웹·데스크톱은 늘 네 갈래 모두.
// 숨긴 갈래의 기록은 지우지 않고 목록에서만 뺀다 (동기화·휴지통은 그대로).
import { useSyncExternalStore } from 'react'
import type { ItemType } from '../types'
import { isNativeApp } from './platform'
import { kvGet, kvSet } from './kv'

export const ALL_TYPES: readonly ItemType[] = ['book', 'movie', 'drama', 'documentary']
const KEY = 'visibleTypes'
const listeners = new Set<() => void>()

/** 저장된 글에서 갈래를 읽는다. 모르는 값은 빼고 ALL_TYPES 순서로. 비었거나 깨졌으면 null */
export function parseVisibleTypes(raw: string | null): ItemType[] | null {
  if (!raw) return null
  try {
    const v: unknown = JSON.parse(raw)
    if (!Array.isArray(v)) return null
    const picked = ALL_TYPES.filter((t) => v.includes(t))
    return picked.length > 0 ? picked : null
  } catch { return null }
}

/** 앱에서 고른 적이 있는지. 웹·데스크톱은 늘 true */
export function hasChosenTypes(): boolean {
  if (!isNativeApp()) return true
  return parseVisibleTypes(kvGet(KEY)) !== null
}

// useSyncExternalStore는 값이 안 바뀌면 같은 참조를 요구하므로 저장 글이 같으면 같은 배열을 돌려준다
const ALL_COPY: ItemType[] = [...ALL_TYPES]
let cache: { raw: string | null; value: ItemType[] } | null = null

export function getVisibleTypes(): ItemType[] {
  if (!isNativeApp()) return ALL_COPY
  const raw = kvGet(KEY)
  if (cache && cache.raw === raw) return cache.value
  const value = parseVisibleTypes(raw) ?? ALL_COPY
  cache = { raw, value }
  return value
}

export function setVisibleTypes(types: ItemType[]): void {
  const picked = ALL_TYPES.filter((t) => types.includes(t))
  if (picked.length === 0) throw new Error('하나 이상 골라 주세요')
  kvSet(KEY, JSON.stringify(picked))
  listeners.forEach((fn) => fn())
}

export function subscribeVisibleTypes(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function useVisibleTypes(): ItemType[] {
  return useSyncExternalStore(subscribeVisibleTypes, getVisibleTypes, () => ALL_COPY)
}
