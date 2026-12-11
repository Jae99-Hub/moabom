import { describe, it, expect } from 'vitest'
import type { Item, Quote } from '../types'
import {
  addToAnthology, emptyAnthology, moveEntry, snapshotEntry, periodLabel, typeSummary, paragraphs, hasContent, quoteSource,
  newId, isSameWork, findSourceItem, cloudIdOf,
} from './anthology'

const item = (over: Partial<Item> = {}): Item => ({
  id: 1, title: '여름의 끝, 바다 식당', original_title: null, item_type: 'movie', cover_path: null, backdrop_path: null,
  author: null, publisher: null, isbn: null, page_count: null, current_page: 0, director: '한서윤', platform: null,
  tmdb_id: null, google_books_id: null, genre: null, year: 2019, overview: null, rating: 4.5, status: 'done',
  review: '엔딩이 끝나고도 한참 앉아 있었다.', read_date: '2026-08-17', created_at: '2026-08-17 10:00:00', updated_at: '2026-08-17 10:00:00',
  ...over,
})
const quote = (id: number, text: string, over: Partial<Quote> = {}): Quote => ({
  id, item_id: 1, text, page_number: null, episode_number: null, note: null, created_at: '2026-08-17 10:00:00', ...over,
})

describe('작품집에 담기', () => {
  it('감상만 고르면 감상만 싣고, 고른 문장만 사본으로 가져온다', () => {
    const quotes = [quote(1, '첫 문장'), quote(2, '둘째 문장')]
    const e = snapshotEntry(item(), quotes, { review: true, quoteIds: [2] })
    expect(e.reviewIncluded).toBe(true)
    expect(e.review).toBe('엔딩이 끝나고도 한참 앉아 있었다.')
    expect(e.quotes.map((q) => q.text)).toEqual(['둘째 문장'])
    expect(e.creator).toBe('한서윤')
  })

  it('감상을 고르지 않아도 사본은 가져와 두고 싣지는 않는다', () => {
    const e = snapshotEntry(item(), [quote(1, '첫 문장')], { review: false, quoteIds: [1] })
    expect(e.reviewIncluded).toBe(false)
    expect(e.review).not.toBe('')
    expect(hasContent(e)).toBe(true)
  })

  it('감상이 없는 작품은 감상을 골라도 싣지 않는다', () => {
    const e = snapshotEntry(item({ review: '  ' }), [], { review: true, quoteIds: [] })
    expect(e.reviewIncluded).toBe(false)
    expect(hasContent(e)).toBe(false)
  })

  it('같은 작품을 다시 담으면 새로 고른 문장만 더하고, 다듬은 감상은 덮어쓰지 않는다', () => {
    const quotes = [quote(1, '첫 문장'), quote(2, '둘째 문장')]
    const first = addToAnthology(emptyAnthology('엄마와 함께 본 영화'), item(), quotes, { review: true, quoteIds: [1] })
    expect(first.merged).toBe(false)
    const edited = {
      ...first.anthology,
      entries: first.anthology.entries.map((e) => ({ ...e, review: '작품집에서 다듬은 글' })),
    }
    const again = addToAnthology(edited, item({ review: '보관함에서 새로 쓴 감상' }), quotes, { review: true, quoteIds: [1, 2] })
    expect(again.merged).toBe(true)
    expect(again.entryId).toBe(first.entryId)
    expect(again.anthology.entries).toHaveLength(1)
    expect(again.anthology.entries[0].review).toBe('작품집에서 다듬은 글')
    expect(again.anthology.entries[0].quotes.map((q) => q.text)).toEqual(['첫 문장', '둘째 문장'])
  })

  it('뺐던 문장을 다시 고르면 다시 싣는다 (두 번 들어가지 않음)', () => {
    const quotes = [quote(1, '첫 문장')]
    const first = addToAnthology(emptyAnthology('한 권'), item(), quotes, { review: false, quoteIds: [1] })
    const removed = {
      ...first.anthology,
      entries: first.anthology.entries.map((e) => ({ ...e, quotes: e.quotes.map((q) => ({ ...q, included: false })) })),
    }
    const again = addToAnthology(removed, item(), quotes, { review: false, quoteIds: [1] })
    expect(again.anthology.entries[0].quotes).toHaveLength(1)
    expect(again.anthology.entries[0].quotes[0].included).toBe(true)
  })
})

describe('원본은 그대로', () => {
  it('담고, 고치고, 빼고, 순서를 바꿔도 받은 작품·명대사 객체는 바뀌지 않는다', () => {
    const source = item()
    const quotes = [quote(1, '첫 문장', { page_number: 12 }), quote(2, '둘째 문장')]
    const before = JSON.stringify({ source, quotes })
    Object.freeze(source)
    quotes.forEach((q) => Object.freeze(q))
    Object.freeze(quotes)

    const a = addToAnthology(emptyAnthology('엄마와 함께 본 영화'), source, quotes, { review: true, quoteIds: [1, 2] }).anthology
    const b = addToAnthology(a, item({ id: 2, title: '우리가 걷던 골목' }), [], { review: true, quoteIds: [] }).anthology
    // 작품집 안에서 감상을 고치고, 문장을 빼고, 순서를 바꾸고, 작품을 뺀다
    const entry = b.entries[0]
    entry.review = '완전히 다른 글'
    entry.reviewIncluded = false
    entry.quotes[0].text = '바꾼 문장'
    entry.quotes[1].included = false
    const moved = moveEntry(b.entries, entry.id, 1)
    expect(moved.map((e) => e.title)).toEqual(['우리가 걷던 골목', '여름의 끝, 바다 식당'])
    moved.pop()

    expect(JSON.stringify({ source, quotes })).toBe(before)
    expect(source.review).toBe('엔딩이 끝나고도 한참 앉아 있었다.')
    expect(source.rating).toBe(4.5)
  })
})

describe('순서·문구', () => {
  it('끝에서는 더 움직이지 않는다', () => {
    const a = addToAnthology(emptyAnthology('한 권'), item(), [], { review: true, quoteIds: [] }).anthology
    expect(moveEntry(a.entries, a.entries[0].id, -1)).toBe(a.entries)
    expect(moveEntry(a.entries, a.entries[0].id, 1)).toBe(a.entries)
  })

  it('기간과 종류별 개수', () => {
    let a = emptyAnthology('한 권')
    a = addToAnthology(a, item({ id: 1, read_date: '2026-08-17' }), [], { review: true, quoteIds: [] }).anthology
    a = addToAnthology(a, item({ id: 2, read_date: '2026-05-05' }), [], { review: true, quoteIds: [] }).anthology
    a = addToAnthology(a, item({ id: 3, item_type: 'book', read_date: null }), [], { review: true, quoteIds: [] }).anthology
    expect(periodLabel(a.entries)).toBe('2026년 5월 – 8월')
    expect(typeSummary(a.entries)).toBe('책 1권 · 영화 2편')
    expect(typeSummary(a.entries, { spelled: true })).toBe('책 한 권 · 영화 두 편')
    expect(periodLabel([])).toBe('')
    const b = addToAnthology(a, item({ id: 4, read_date: '2025-12-30' }), [], { review: true, quoteIds: [] }).anthology
    expect(periodLabel(b.entries)).toBe('2025년 12월 – 2026년 8월')
  })

  it('문단 나누기와 출처', () => {
    expect(paragraphs('첫 줄\n\n\n둘째 줄\n셋째 줄\n')).toEqual(['첫 줄', '', '둘째 줄', '셋째 줄'])
    expect(quoteSource({ page_number: 132, episode_number: null })).toBe('p.132')
    expect(quoteSource({ page_number: null, episode_number: 3 })).toBe('3화')
    expect(quoteSource({ page_number: null, episode_number: null })).toBe('')
  })
})

describe('기기가 달라도 같은 작품 알아보기', () => {
  const desk = (over: Partial<Item> & { server_id?: number | null } = {}): Item => ({ ...item(), ...over } as Item)
  const web = (over: Partial<Item> = {}): Item => ({ ...item(), user_id: 'u', ...over } as unknown as Item)

  it('작품집 번호는 늘 UUID 모양이다 (클라우드 표의 열쇠)', () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('클라우드 번호: 데스크톱은 server_id, 웹(로그인)은 id, 그 밖에는 없음', () => {
    expect(cloudIdOf(desk({ id: 5, server_id: 77 }))).toBe(77)
    expect(cloudIdOf(desk({ id: 5, server_id: null }))).toBe(null)
    expect(cloudIdOf(web({ id: 77 }))).toBe(77)
    expect(cloudIdOf(item({ id: 5 }))).toBe(null)
  })

  it('데스크톱에서 담은 작품을 웹에서 다시 담으면 같은 자리에 합친다 (기기 번호가 겹쳐도 헷갈리지 않음)', () => {
    const a = addToAnthology(emptyAnthology('x'), desk({ id: 5, server_id: 77 }), [quote(1, '첫 문장')], { review: true, quoteIds: [1] }).anthology
    // 웹: 같은 작품의 클라우드 번호는 77. 웹의 5번은 전혀 다른 작품
    const other = web({ id: 5, title: '전혀 다른 작품' })
    expect(isSameWork(a.entries[0], other)).toBe(false)
    const again = addToAnthology(a, web({ id: 77 }), [quote(9, '첫 문장'), quote(10, '둘째 문장')], { review: false, quoteIds: [9, 10] })
    expect(again.merged).toBe(true)
    expect(again.anthology.entries[0].quotes.map((q) => q.text)).toEqual(['첫 문장', '둘째 문장']) // 같은 문장은 한 번만
  })

  it('같은 기기에서는 제목을 바꿔도 같은 작품이다', () => {
    const a = addToAnthology(emptyAnthology('x'), item({ id: 3 }), [], { review: true, quoteIds: [] }).anthology
    expect(findSourceItem(a.entries[0], [item({ id: 3, title: '바꾼 제목' })])?.id).toBe(3)
  })

  it('번호로 알 수 없으면 종류·제목·연도로 알아본다', () => {
    const e = { ...snapshotEntry(item(), [], { review: true, quoteIds: [] }), sourceDevice: 'other-device', sourceCloudId: null }
    expect(isSameWork(e, item({ id: 99, title: '  여름의 끝,  바다 식당 ' }))).toBe(true)
    expect(isSameWork(e, item({ id: 99, year: 2020 }))).toBe(false)
    expect(isSameWork(e, item({ id: 99, item_type: 'book' }))).toBe(false)
  })
})
