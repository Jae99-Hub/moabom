import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Item, Quote } from '../types'

vi.mock('../store/dialogs', () => ({ showToast: vi.fn() }))
import { showToast } from '../store/dialogs'
import { formatShareText, shareText } from './share'

const base = { title: '채식주의자', item_type: 'book', rating: 4.5, review: '가'.repeat(250) } as unknown as Item

describe('formatShareText', () => {
  it('작품: 제목 (도서) ★별점 + 감상 앞 200자', () => {
    const [l1, l2] = formatShareText(base).split('\n')
    expect(l1).toBe('채식주의자 (도서) ★4.5')
    expect(l2).toBe('가'.repeat(200))
  })
  it('별점이 없으면 별을 뺀다', () => {
    expect(formatShareText({ ...base, rating: null, review: null } as Item)).toBe('채식주의자 (도서)')
  })
  it('감상 200자는 이모지를 쪼개지 않는다', () => {
    const t = formatShareText({ ...base, review: '😀'.repeat(201) } as Item).split('\n')[1]
    expect([...t].length).toBe(200)
  })
  it('명대사: 쪽이 있으면 붙인다', () => {
    const q = { text: '문장', page_number: 12 } as Quote
    expect(formatShareText(base, q)).toBe('“문장”\n— 채식주의자, p.12')
    expect(formatShareText(base, { ...q, page_number: null })).toBe('“문장”\n— 채식주의자')
  })
})

describe('shareText', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

  it('share가 없으면 복사하고 copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await shareText({ title: 't', text: 'x' })).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('x')
    expect(showToast).toHaveBeenCalledWith('복사했어요')
  })
  it('AbortError면 cancelled, 토스트 없음', async () => {
    const err = Object.assign(new Error('x'), { name: 'AbortError' })
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(err) })
    expect(await shareText({ title: 't', text: 'x' })).toBe('cancelled')
    expect(showToast).not.toHaveBeenCalled()
  })
  it('share 성공이면 shared', async () => {
    vi.stubGlobal('navigator', { share: vi.fn().mockResolvedValue(undefined) })
    expect(await shareText({ title: 't', text: 'x' })).toBe('shared')
  })
  it('share도 복사도 실패하면 실패 토스트 + cancelled', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } })
    expect(await shareText({ title: 't', text: 'x' })).toBe('cancelled')
    expect(showToast).toHaveBeenCalledWith('공유하지 못했어요')
  })
})
