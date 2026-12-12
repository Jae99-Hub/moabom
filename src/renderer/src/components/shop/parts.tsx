// 시안 I(새 화면)에서 여러 곳이 함께 쓰는 작은 조각 — 아이콘, 표지, 진행 막대, 작품 설명 글
import React, { useEffect, useState } from 'react'
import type { Item, ItemType } from '../../types'
import { TYPE_LABEL } from '../../constants/itemMeta'
import { coverSrc } from '../../utils/cover'
import { genrePaths } from '../../utils/genreTree'

const PATHS: Record<string, React.ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  chev: <path d="m9 6 6 6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  pen: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />,
  chart: <path d="M5 20V11M12 20V4M19 20v-6" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 0 1-4 0v-.1A1.7 1.7 0 0 0 7.3 19.7l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.3 14H3a2 2 0 0 1 0-4h.1A1.7 1.7 0 0 0 4.3 7.3l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.3V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 20.7 10H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  all: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  book: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></>,
  movie: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  drama: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="m8 3 4 4 4-4" /></>,
  documentary: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  anthology: <><path d="M3 5h6a3 3 0 0 1 3 3v12a2.5 2.5 0 0 0-2.5-2.5H3z" /><path d="M21 5h-6a3 3 0 0 0-3 3v12a2.5 2.5 0 0 1 2.5-2.5H21z" /></>,
  check: <path d="m5 12 5 5 9-10" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  sort: <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
}

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ic${className ? ' ' + className : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

export const creatorOf = (item: Item): string => item.author || item.director || ''
export const didWord = (type: ItemType | string): string => (type === 'book' ? '읽었어요' : '봤어요')

/** 가장 작은 갈래 이름 — '한국>드라마' → '드라마'. 없으면 종류 이름 */
export function leafOf(item: Item): string {
  const p = genrePaths(item.genre)[0]
  return p ? p[p.length - 1] : TYPE_LABEL[item.item_type]
}

/** 메뉴에서 이 작품까지 오는 길 — '영화 › 한국 › 드라마' */
export function pathOf(item: Item): string {
  const p = genrePaths(item.genre)[0] ?? []
  return [TYPE_LABEL[item.item_type], ...p].join(' › ')
}

/** 책의 쪽수 진행 — 쪽수를 모르면 null (영상은 회차 칸이 없어 진행을 그리지 않는다) */
export function progressOf(item: Item): { cur: number; total: number; pct: number } | null {
  if (item.item_type !== 'book' || !item.page_count || item.page_count <= 0) return null
  const cur = Math.max(0, Math.min(item.page_count, item.current_page || 0))
  return { cur, total: item.page_count, pct: Math.round((cur / item.page_count) * 100) }
}

export function Bar({ item }: { item: Item }) {
  const p = progressOf(item)
  if (!p) return null
  return (
    <div className="shop-bar" role="img" aria-label={`전체 ${p.total}쪽 가운데 ${p.cur}쪽, ${p.pct}%`}>
      <i style={{ width: `${p.pct}%` }} />
    </div>
  )
}

/** 표지 — 그림이 없거나 못 불러오면 제목과 지은이로 표지를 짠다 */
export function Cover({ item, size = 'card' }: { item: Item; size?: 'card' | 'small' }) {
  const src = coverSrc(item.cover_path, size)
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [item.cover_path])
  if (src && !failed) {
    return <img className="shop-cover" src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
  }
  const by = creatorOf(item)
  return (
    <div className={`shop-cover typeset tone-${item.id % 4}`} aria-hidden="true">
      <b>{item.title}</b>
      {by && size === 'card' && <span>{by}</span>}
    </div>
  )
}

/** '2026-08-17' → { d: 17, w: '월' } */
export function dayOf(date: string): { y: number; m: number; d: number; w: string } {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const w = '일월화수목금토'[new Date(y, m - 1, d).getDay()]
  return { y, m, d, w }
}
