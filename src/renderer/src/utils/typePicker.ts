// 갈래 고르기 — 켜고 끄는 규칙만 따로 둔다 (화면은 components/TypePicker.tsx)
import type { ItemType } from '../types'
import { ALL_TYPES } from './visibleTypes'

/** 갈래 하나를 켜거나 끈다. 마지막 하나를 끄려 하면 그대로 두고 blocked */
export function toggleType(current: ItemType[], t: ItemType): { next: ItemType[]; blocked: boolean } {
  if (current.includes(t)) {
    if (current.length <= 1) return { next: current, blocked: true }
    return { next: current.filter((x) => x !== t), blocked: false }
  }
  return { next: ALL_TYPES.filter((x) => x === t || current.includes(x)), blocked: false }
}
