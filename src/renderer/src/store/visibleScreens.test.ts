import { describe, it, expect } from 'vitest'
import type { Item } from '../types'
import { countDoneByType } from '../utils/stats'
import { findItem, findSourceItem, snapshotEntry } from '../utils/anthology'

const item = (over: Partial<Item> = {}): Item => ({
  id: 1, title: '작품', original_title: null, item_type: 'movie', cover_path: null, backdrop_path: null,
  author: null, publisher: null, isbn: null, page_count: null, current_page: 0, director: null, platform: null,
  tmdb_id: null, google_books_id: null, genre: null, year: 2019, overview: null, rating: null, status: 'done',
  review: null, read_date: null, created_at: '2026-08-17 10:00:00', updated_at: '2026-08-17 10:00:00',
  ...over,
} as Item)

describe('countDoneByType', () => {
  it('주어진 갈래만 키로 가진다', () => {
    const list = [item({ id: 1, item_type: 'book' }), item({ id: 2, item_type: 'movie' }), item({ id: 3, item_type: 'drama' }), item({ id: 4, item_type: 'movie', status: 'want' })]
    const r = countDoneByType(list, ['book', 'movie'])
    expect(Object.keys(r).sort()).toEqual(['book', 'movie'])
    expect(r).toEqual({ book: 1, movie: 1 })
  })
})

describe('findItem', () => {
  it('목록에 없는(숨긴 갈래) 작품 id는 null, 던지지 않는다', () => {
    const list = [item({ id: 1, item_type: 'book' })]
    expect(findItem(list, 99)).toBeNull()
    expect(findItem(list, null)).toBeNull()
    expect(findItem(list, 1)?.id).toBe(1)
  })
})

describe('anthology entry of a hidden type still renders', () => {
  it('원본이 목록에 없어도 findSourceItem은 undefined만 돌려준다', () => {
    const entry = snapshotEntry(item({ id: 5, item_type: 'drama' }), [], { review: false, quoteIds: [] } as never)
    expect(entry.item_type).toBe('drama')
    expect(findSourceItem(entry, [item({ id: 1, item_type: 'book', title: '다른' })])).toBeUndefined()
  })
})
