import type { ItemType } from './index'

// 작품집 — 감상과 명문장·명대사를 골라 한 권으로 엮은 것.
// 담는 순간의 글을 '사본'으로 갖는다. 작품집에서 고치거나 빼거나 한 권을 통째로 지워도
// 보관함의 원래 감상·별점·명대사에는 손대지 않는다 (원본을 고치는 함수가 아예 없음).

/** 작품집에 실린 명문장·명대사 한 줄 (담은 시점의 사본) */
export interface AnthologyQuote {
  id: string
  /** 원본 참조 (담은 기기의 번호). 같은 문장인지는 글자로 알아본다 — 원본이 지워져도 사본은 남는다 */
  sourceQuoteId: number | null
  text: string
  page_number: number | null
  episode_number: number | null
  /** 지면에 싣는지 (빼도 목록에는 남겨 다시 넣을 수 있게) */
  included: boolean
}

/** 작품집에 실린 작품 한 편 (담은 시점의 사본) */
export interface AnthologyEntry {
  id: string
  /** 원본 참조 — 담은 기기의 번호(웹은 클라우드 번호). 다른 기기에서는 같은 작품의 열쇠로 쓰지 않는다 */
  sourceItemId: number | null
  /** 원본의 클라우드 번호 — 기기가 달라도 같은 작품을 알아보는 열쇠. 클라우드에 올라가기 전에 담았으면 없다 */
  sourceCloudId?: number | null
  /** 담은 기기 — 같은 기기에서는 번호(sourceItemId)로 알아본다 (제목을 바꿔도 같은 작품) */
  sourceDevice?: string | null
  title: string
  item_type: ItemType
  /** 저자 또는 감독 */
  creator: string | null
  year: number | null
  /** 완독일·시청일 (없을 수 있음) */
  date: string | null
  /** 작품집에 싣는 감상 — 여기서 다듬어도 원래 감상은 그대로 */
  review: string
  reviewIncluded: boolean
  quotes: AnthologyQuote[]
}

export interface Anthology {
  id: string
  title: string
  entries: AnthologyEntry[]
  created_at: string
  updated_at: string
}

/** 담기 창에서 고른 글 */
export interface AnthologyPick {
  review: boolean
  quoteIds: number[]
}
