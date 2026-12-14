import React, { useState, useMemo } from 'react'
import { useStorePick } from '../store/useStore'
import { useAnthology } from '../store/useAnthology'
import { Item, ItemType } from '../types'
import { TYPE_COLOR } from '../constants/itemMeta'
import { useVisibleTypes } from '../utils/visibleTypes'
import { buildForest, sortedNodes as sorted, type GenreNode } from '../utils/genreTree'

const TYPES: { value: ItemType; label: string; color: string }[] = [
  { value: 'book',  label: '도서',   color: TYPE_COLOR.book },
  { value: 'movie', label: '영화',  color: TYPE_COLOR.movie },
  { value: 'drama', label: '드라마', color: TYPE_COLOR.drama },
  { value: 'documentary', label: '다큐', color: TYPE_COLOR.documentary }
]

// 장르 나무 — 단계마다 들여 쓰고 세로 안내선을 그어(.sidebar-genre-group / -children) 종류 아래에 있는 것이 보이게.
// 예전엔 장르 줄이 종류 줄과 같은 크기·굵기로 보여서 '드라마 > 한국 > 드라마'가 모두 같은 단계처럼 보였음
function GenreNodes({
  nodes, type, expanded, onToggle, onSelect, activeGenre, activeType
}: {
  nodes: Map<string, GenreNode>
  type: ItemType
  expanded: Set<string>
  onToggle: (path: string) => void
  onSelect: (type: ItemType, path: string) => void
  activeGenre: string
  activeType: string
}) {
  return (
    <>
      {sorted(nodes).map(([name, node]) => {
        const isActive = activeType === type && activeGenre === node.path
        const hasChildren = node.children.size > 0
        const isOpen = expanded.has(node.path)
        return (
          <div key={node.path}>
            <button
              className={`sidebar-nav-item sidebar-genre-item${isActive ? ' active' : ''}`}
              onClick={() => { onSelect(type, node.path); if (hasChildren) onToggle(node.path) }}
              aria-expanded={hasChildren ? isOpen : undefined}
            >
              <span className="sidebar-genre-chevron" aria-hidden="true">
                {hasChildren && (
                  <svg
                    width="10" height="10" viewBox="0 0 24 24"
                    fill="none" stroke="currentColor" strokeWidth="3"
                    style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                )}
              </span>
              <span className="sidebar-genre-name" title={name}>{name}</span>
              <span className="nav-count">{node.itemIds.size}</span>
            </button>
            {isOpen && hasChildren && (
              <div className="sidebar-genre-children">
                <GenreNodes
                  nodes={node.children} type={type}
                  expanded={expanded} onToggle={onToggle} onSelect={onSelect}
                  activeGenre={activeGenre} activeType={activeType}
                />
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

export default function Sidebar() {
  const visibleTypes = useVisibleTypes()
  const shownTypes = TYPES.filter((t) => visibleTypes.includes(t.value))
  const { itemList, filters, setFilter, isSidebarOpen, closeSidebar, openSettings, openStats, openTrash } =
    useStorePick('itemList', 'filters', 'setFilter', 'isSidebarOpen', 'closeSidebar', 'openSettings', 'openStats', 'openTrash')
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['book', 'movie', 'drama', 'documentary']))
  // 작품집 (설정에서 켠 사람에게만 — 꺼져 있으면 아래 값은 모두 false·0이라 화면이 지금과 같다)
  const anthologyOn = useAnthology((s) => s.enabled)
  const inAnthology = useAnthology((s) => s.enabled && s.view !== 'library')
  const anthologyCount = useAnthology((s) => s.anthologies.length)

  const forests = useMemo(() => ({
    book:  buildForest(itemList, 'book'),
    movie: buildForest(itemList, 'movie'),
    drama: buildForest(itemList, 'drama'),
    documentary: buildForest(itemList, 'documentary')
  }), [itemList])

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })

  const selectType = (type: ItemType | 'all') => {
    setFilter('type', type)
    setFilter('genre', 'all')
  }

  const selectGenre = (type: ItemType, path: string) => {
    setFilter('type', type)
    setFilter('genre', path)
    closeSidebar() // 모바일: 선택 후 사이드바 닫기
  }

  const handleSelectType = (type: ItemType | 'all') => {
    selectType(type)
    closeSidebar() // 모바일: 선택 후 사이드바 닫기
  }

  // 이미 보고 있는 종류를 한 번 더 누르면 전체로 — 위쪽 개수 칸과 아래 목록의 종류 줄이 똑같이 동작
  // (예전엔 목록의 종류 줄은 다시 눌러도 그대로라서 '전체로 안 돌아간다'고 느껴짐)
  const isTypeOnly = (type: ItemType) => !inAnthology && filters.type === type && filters.genre === 'all'
  const toggleType = (type: ItemType) => handleSelectType(isTypeOnly(type) ? 'all' : type)

  const bookCount = itemList.filter((m) => m.item_type === 'book').length
  const movieCount = itemList.filter((m) => m.item_type === 'movie').length
  const dramaCount = itemList.filter((m) => m.item_type === 'drama').length
  const docCount = itemList.filter((m) => m.item_type === 'documentary').length

  return (
    <>
      {/* 모바일: 사이드바 오버레이 */}
      {isSidebarOpen && (
        <div className="sidebar-overlay" onClick={closeSidebar} />
      )}
    <div className={`sidebar${isSidebarOpen ? ' sidebar-open' : ''}`} data-tour="sidebar">

      {/* 종류별 개수 — 누르면 그 종류만 보기, 한 번 더 누르면 전체 (예전엔 숫자만 보이고 눌러도 반응이 없었음) */}
      <div className="sidebar-stats">
        {([
          ['book', bookCount], ['movie', movieCount], ['drama', dramaCount], ['documentary', docCount],
        ] as const).filter(([type]) => visibleTypes.includes(type)).map(([type, count]) => {
          const t = TYPES.find((x) => x.value === type)!
          const active = isTypeOnly(type)
          return (
            <button
              key={type}
              className={`sidebar-stat${active ? ' active' : ''}`}
              onClick={() => toggleType(type)}
              aria-pressed={active}
              aria-label={`${t.label} ${count}개${active ? ' (전체 보기로 돌아가기)' : ' 보기'}`}
              title={active ? '전체 보기' : `${t.label}만 보기`}
            >
              <span className="sidebar-stat-dot" style={{ background: t.color }} />
              <span className="sidebar-stat-number">{count}</span>
              <span className="sidebar-stat-label">{t.label}</span>
            </button>
          )
        })}
      </div>

      <div className="sidebar-section-header">라이브러리</div>

      {/* 전체 */}
      <button
        className={`sidebar-nav-item${filters.type === 'all' && !inAnthology ? ' active' : ''}`}
        onClick={() => handleSelectType('all')}
      >
        <span className="sidebar-type-icon">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </svg>
        </span>
        전체
        <span className="nav-count">{itemList.length}</span>
      </button>

      {shownTypes.map((t) => {
        const forest = forests[t.value]
        const isOpen = expanded.has(t.value)
        const typeCount = itemList.filter((m) => m.item_type === t.value).length
        const isTypeActive = isTypeOnly(t.value)

        return (
          <div key={t.value}>
            <div className="sidebar-type-row">
              <button
                className={`sidebar-nav-item sidebar-type-item${isTypeActive ? ' active' : ''}`}
                onClick={() => { toggleType(t.value); if (!isTypeActive && forest.size > 0 && !isOpen) toggle(t.value) }}
                aria-pressed={isTypeActive}
                title={isTypeActive ? '전체 보기' : undefined}
                style={{ flex: 1 }}
              >
                <span className="sidebar-type-icon" style={{ color: t.color }}>
                  {t.value === 'book' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                  )}
                  {t.value === 'movie' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
                      <line x1="7" y1="2" x2="7" y2="22" />
                      <line x1="17" y1="2" x2="17" y2="22" />
                      <line x1="2" y1="12" x2="22" y2="12" />
                      <line x1="2" y1="7" x2="7" y2="7" />
                      <line x1="2" y1="17" x2="7" y2="17" />
                      <line x1="17" y1="17" x2="22" y2="17" />
                      <line x1="17" y1="7" x2="22" y2="7" />
                    </svg>
                  )}
                  {t.value === 'drama' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="7" width="20" height="15" rx="2" ry="2" />
                      <polyline points="17 2 12 7 7 2" />
                    </svg>
                  )}
                  {t.value === 'documentary' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="2" width="20" height="20" rx="2" />
                      <line x1="7" y1="2" x2="7" y2="22" />
                      <line x1="17" y1="2" x2="17" y2="22" />
                      <line x1="2" y1="12" x2="7" y2="12" />
                      <line x1="17" y1="12" x2="22" y2="12" />
                    </svg>
                  )}
                </span>
                {t.label}
                <span className="nav-count">{typeCount}</span>
              </button>
              {forest.size > 0 && (
                <button
                  className="sidebar-expand-btn"
                  onClick={() => toggle(t.value)}
                  title={isOpen ? '접기' : '펼치기'}
                >
                  <svg
                    width="13" height="13" viewBox="0 0 24 24"
                    fill="none" stroke="currentColor" strokeWidth="2.5"
                    style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              )}
            </div>

            {isOpen && forest.size > 0 && (
              <div className="sidebar-genre-group">
                <GenreNodes
                  nodes={forest} type={t.value}
                  expanded={expanded} onToggle={toggle} onSelect={selectGenre}
                  activeGenre={filters.genre} activeType={inAnthology ? '' : filters.type}
                />
              </div>
            )}
          </div>
        )
      })}

      {/* 통계 + 설정 버튼 (데스크탑 + 모바일 공통) */}
      <div className="sidebar-footer">
        {anthologyOn && (
          <button
            className={`sidebar-nav-item${inAnthology ? ' active' : ''}`}
            onClick={() => { useAnthology.getState().openList(); closeSidebar() }}
            aria-current={inAnthology ? 'page' : undefined}
          >
            <span className="sidebar-type-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
                <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
              </svg>
            </span>
            작품집
            {anthologyCount > 0 && <span className="nav-count">{anthologyCount}</span>}
          </button>
        )}
        <button className="sidebar-nav-item" onClick={() => { openStats(); closeSidebar() }}>
          <span className="sidebar-type-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          </span>
          통계
        </button>
        <button className="sidebar-nav-item" onClick={() => { openTrash(); closeSidebar() }} data-tour="trash">
          <span className="sidebar-type-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          </span>
          휴지통
        </button>
        <button className="sidebar-nav-item sidebar-settings-btn" onClick={() => { openSettings(); closeSidebar() }}>
          <span className="sidebar-type-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </span>
          설정
        </button>
      </div>
    </div>
    </>
  )
}
