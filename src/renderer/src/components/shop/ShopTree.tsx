// 왼쪽 메뉴의 나무 — 전체 › 종류 › 갈래 › 더 작은 갈래. 고른 줄만 칠하고, 거기까지 오는 길은 초록 글자로.
// 지금 앱의 왼쪽 메뉴와 같은 장르 나무를 쓴다 (utils/genreTree).
import React, { useEffect, useMemo, useState } from 'react'
import { useStorePick } from '../../store/useStore'
import type { ItemType } from '../../types'
import { TYPE_LABEL } from '../../constants/itemMeta'
import { buildForest, sortedNodes, type GenreNode } from '../../utils/genreTree'
import { Icon } from './parts'
import { useVisibleTypes } from '../../utils/visibleTypes'

/** 고른 갈래까지 오는 길의 열쇠 — 'movie', 'movie/한국', 'movie/한국>드라마' */
function pathKeys(type: string, genre: string): string[] {
  if (type === 'all') return []
  const keys = [type]
  if (genre !== 'all') {
    const segs = genre.split('>')
    segs.forEach((_, i) => keys.push(`${type}/${segs.slice(0, i + 1).join('>')}`))
  }
  return keys
}

export default function ShopTree({ openAll = false, onPicked }: { openAll?: boolean; onPicked?: () => void }) {
  const { itemList, filters, setFilter } = useStorePick('itemList', 'filters', 'setFilter')
  const TYPES = useVisibleTypes()
  const forests = useMemo(() => Object.fromEntries(TYPES.map((t) => [t, buildForest(itemList, t)])) as Record<ItemType, Map<string, GenreNode>>, [itemList, TYPES])
  const counts = useMemo(() => Object.fromEntries(TYPES.map((t) => [t, itemList.filter((i) => i.item_type === t).length])) as Record<ItemType, number>, [itemList, TYPES])
  const onPath = pathKeys(filters.type, filters.genre)
  const [open, setOpen] = useState<Set<string>>(() => new Set(onPath))

  // 다른 곳(선반의 갈래 글자, 표지 띠)에서 갈래를 고르면 그 길을 펼친다
  useEffect(() => {
    setOpen((prev) => {
      const missing = onPath.filter((k) => !prev.has(k))
      return missing.length ? new Set([...prev, ...missing]) : prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.type, filters.genre])

  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })
  const pick = (type: ItemType | 'all', genre = 'all') => {
    setFilter('type', type)
    setFilter('genre', genre)
    onPicked?.()
  }
  const isOpen = (key: string) => openAll || open.has(key)
  const selType = filters.type, selGenre = filters.genre

  const nodes = (type: ItemType, map: Map<string, GenreNode>, depth: number): React.ReactNode => (
    <ul className="shop-tree-sub" data-depth={depth}>
      {sortedNodes(map).map(([name, node]) => {
        const key = `${type}/${node.path}`
        const me = selType === type && selGenre === node.path
        const path = !me && onPath.includes(key)
        const kids = node.children.size > 0
        return (
          <li key={key}>
            <div className="shop-tree-row">
              <button type="button" className={`shop-tree-btn${path ? ' on-path' : ''}`} aria-pressed={me}
                onClick={() => { pick(type, node.path); if (kids && !openAll) setOpen((p) => new Set([...p, key])) }}>
                <span className="t-n">{name}</span>
                <span className="t-c">{node.itemIds.size}</span>
              </button>
              {kids && !openAll && (
                <button type="button" className="shop-tree-tw" aria-expanded={isOpen(key)} aria-label={`${name} ${isOpen(key) ? '접기' : '펼치기'}`} onClick={() => toggle(key)}>
                  <Icon name="chev" size={14} />
                </button>
              )}
            </div>
            {kids && isOpen(key) && nodes(type, node.children, depth + 1)}
          </li>
        )
      })}
    </ul>
  )

  return (
    <ul className="shop-tree" aria-label="종류와 갈래">
      <li>
        <div className="shop-tree-row">
          <button type="button" className="shop-tree-btn top" aria-pressed={selType === 'all'} onClick={() => pick('all')}>
            <Icon name="all" /><span className="t-n">전체</span><span className="t-c">{itemList.length}</span>
          </button>
        </div>
      </li>
      {TYPES.map((t) => {
        const forest = forests[t]
        const me = selType === t && selGenre === 'all'
        const path = !me && selType === t
        const kids = forest.size > 0
        return (
          <li key={t}>
            <div className="shop-tree-row">
              <button type="button" className={`shop-tree-btn top${path ? ' on-path' : ''}`} aria-pressed={me}
                onClick={() => { pick(t); if (kids && !openAll) setOpen((p) => new Set([...p, t])) }}>
                <Icon name={t} /><span className="t-n">{TYPE_LABEL[t]}</span><span className="t-c">{counts[t]}</span>
              </button>
              {kids && !openAll && (
                <button type="button" className="shop-tree-tw" aria-expanded={isOpen(t)} aria-label={`${TYPE_LABEL[t]} 갈래 ${isOpen(t) ? '접기' : '펼치기'}`} onClick={() => toggle(t)}>
                  <Icon name="chev" size={14} />
                </button>
              )}
            </div>
            {kids && isOpen(t) && nodes(t, forest, 1)}
          </li>
        )
      })}
    </ul>
  )
}
