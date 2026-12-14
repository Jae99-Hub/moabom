import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
vi.mock('./report', () => ({ reportProblem: vi.fn() }))
vi.mock('./platform', () => ({ isNativeApp: vi.fn(() => false), apiUrl: (p: string) => p, nativePlatform: () => 'web', SITE_ORIGIN: '' }))
import { isNativeApp } from './platform'
import { __setKvBackend, kvGet } from './kv'
import { ALL_TYPES, parseVisibleTypes, hasChosenTypes, getVisibleTypes, setVisibleTypes } from './visibleTypes'
import { useStore, filterVisible } from '../store/useStore'
import type { Item } from '../types'

const mk = (id: number, t: Item['item_type']) => ({ id, item_type: t }) as unknown as Item

beforeEach(() => {
  __setKvBackend({ loadAll: async () => ({}), save: async () => {} })
  vi.mocked(isNativeApp).mockReturnValue(false)
  ;(globalThis as unknown as { window: unknown }).window = { api: { items: { getAll: vi.fn(async () => []) } } }
})
afterEach(() => { vi.mocked(isNativeApp).mockReturnValue(false); __setKvBackend(null) })

describe('parseVisibleTypes', () => {
  it('returns null for missing, empty or broken input', () => {
    expect(parseVisibleTypes(null)).toBeNull()
    expect(parseVisibleTypes('[]')).toBeNull()
    expect(parseVisibleTypes('x')).toBeNull()
    expect(parseVisibleTypes('["alien"]')).toBeNull()
  })
  it('drops unknown values and orders by ALL_TYPES', () => {
    expect(parseVisibleTypes('["drama","book","alien"]')).toEqual(['book', 'drama'])
  })
})

describe('filterVisible', () => {
  const list = [mk(1, 'book'), mk(2, 'movie'), mk(3, 'drama'), mk(4, 'documentary')]
  it('keeps only chosen types', () => {
    expect(filterVisible(list, ['book']).map((i) => i.id)).toEqual([1])
  })
  it('returns the same array when all types are visible', () => {
    expect(filterVisible(list, ALL_TYPES)).toBe(list)
  })
})

describe('settings', () => {
  it('web/desktop always sees all types', () => {
    expect(hasChosenTypes()).toBe(true)
    expect(getVisibleTypes()).toEqual([...ALL_TYPES])
  })
  it('setVisibleTypes throws on empty', () => {
    expect(() => setVisibleTypes([])).toThrow('하나 이상 골라 주세요')
  })
  it('in the app: stores choice, reports chosen, returns stable reference', () => {
    vi.mocked(isNativeApp).mockReturnValue(true)
    expect(hasChosenTypes()).toBe(false)
    setVisibleTypes(['movie', 'book'])
    expect(kvGet('visibleTypes')).toBe('["book","movie"]')
    expect(hasChosenTypes()).toBe(true)
    expect(getVisibleTypes()).toEqual(['book', 'movie'])
    expect(getVisibleTypes()).toBe(getVisibleTypes())
  })

  it('hidden type filter resets to all', async () => {
    vi.mocked(isNativeApp).mockReturnValue(true)
    useStore.setState({ filters: { ...useStore.getState().filters, type: 'drama' } })
    setVisibleTypes(['book'])
    expect(useStore.getState().filters.type).toBe('all')
  })
})
