// 새 화면(시안 I)의 틀 — 기본 화면. 설정에서 '예전 화면'을 고르면 App이 예전 틀(Header·Sidebar)을 쓴다.
// 왼쪽: 이름, '기록 남기기', 종류 › 갈래 나무, 통계·휴지통·설정
// 위: 지금 보는 곳과 편수, 상태·정렬, 찾기, '표지 | 일기'
// 휴대폰: 왼쪽 메뉴 대신 제목을 누르면 아래에서 나무가 올라오고, 맨 아래에 단추 줄.
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useStorePick, useFilteredItems } from '../../store/useStore'
import { useAnthology } from '../../store/useAnthology'
import type { ItemStatus, SortOption } from '../../types'
import { TYPE_LABEL, statusLabels } from '../../constants/itemMeta'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import SelectionBar from '../SelectionBar'
import ShopTree from './ShopTree'
import ShopShelves from './ShopShelves'
import ShopDiary from './ShopDiary'
import { Icon } from './parts'
import '../../styles/fonts.css'
import '../../styles/shop.css'

const AnthologyScreen = lazy(() => import('../anthology/AnthologyScreen'))

type Mode = 'cover' | 'journal'
const STATUSES: ItemStatus[] = ['reading', 'want', 'done', 'dropped']
const SORTS: [SortOption, string][] = [
  ['date_desc', '최근 추가순'], ['date_asc', '오래된순'], ['rating_desc', '별점 높은순'], ['rating_asc', '별점 낮은순'], ['title_asc', '제목순'],
]

function startMode(): Mode {
  const q = new URLSearchParams(window.location.search).get('m')
  if (q === 'journal' || q === 'cover') return q
  try { return localStorage.getItem('shop_mode') === 'journal' ? 'journal' : 'cover' } catch { return 'cover' }
}

function StatusSort({ className, tour }: { className?: string; tour?: string }) {
  const { filters, setFilter } = useStorePick('filters', 'setFilter')
  const names = statusLabels(filters.type)
  return (
    <div className={`shop-picks${className ? ' ' + className : ''}`} data-tour={tour}>
      <label className={`shop-sel${filters.status !== 'all' ? ' on' : ''}`}>
        <span className="sr">상태</span>
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="all">모든 상태</option>
          {STATUSES.map((s) => <option key={s} value={s}>{names[s]}</option>)}
        </select>
        <Icon name="down" size={15} />
      </label>
      <label className={`shop-sel${filters.sort !== 'date_desc' ? ' on' : ''}`}>
        <span className="sr">정렬</span>
        <select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Icon name="down" size={15} />
      </label>
    </div>
  )
}

/** 휴대폰: 제목을 누르면 아래에서 올라오는 고르기 판 */
function Sheet() {
  const { closeSidebar, isSidebarOpen } = useStorePick('closeSidebar', 'isSidebarOpen')
  const anthologyOn = useAnthology((s) => s.enabled)
  const ref = useRef<HTMLDivElement>(null)
  useEscapeKey(closeSidebar, isSidebarOpen)
  useFocusTrap(ref, isSidebarOpen)
  return (
    <div className="shop-sheet-wrap" onClick={closeSidebar}>
      <div className="shop-sheet" ref={ref} role="dialog" aria-modal="true" aria-label="볼 곳 고르기" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h">
          <h2>어디를 볼까요</h2>
          <button type="button" className="shop-icon-btn" onClick={closeSidebar} aria-label="닫기"><Icon name="close" /></button>
        </div>
        <ShopTree openAll onPicked={closeSidebar} />
        <StatusSort className="in-sheet" />
        {anthologyOn && (
          <button type="button" className="sheet-link" onClick={() => { useAnthology.getState().openList(); closeSidebar() }}>
            <Icon name="anthology" />작품집
          </button>
        )}
      </div>
    </div>
  )
}

export default function ShopShell() {
  const {
    filters, setFilter, openAddModal, openSettings, openStats, openTrash, isSidebarOpen, toggleSidebar,
    searchQuotes, clearQuoteSearch, syncStatus, resetFilters, selectionMode, exitSelectionMode,
  } = useStorePick(
    'filters', 'setFilter', 'openAddModal', 'openSettings', 'openStats', 'openTrash', 'isSidebarOpen', 'toggleSidebar',
    'searchQuotes', 'clearQuoteSearch', 'syncStatus', 'resetFilters', 'selectionMode', 'exitSelectionMode',
  )
  const items = useFilteredItems()
  const anthologyOn = useAnthology((s) => s.enabled)
  const inAnthology = useAnthology((s) => s.enabled && s.view !== 'library')
  const [mode, setModeState] = useState<Mode>(startMode)
  const [finding, setFinding] = useState(false)
  const main = useRef<HTMLElement>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => { if (finding) findRef.current?.focus() }, [finding])
  // 예전 화면의 '명문장 찾기'를 켠 채 넘어오면 새 화면의 찾기 칸이 아무것도 거르지 않으므로 제목 찾기로 되돌린다
  useEffect(() => {
    if (filters.searchMode !== 'title') { setFilter('searchMode', 'title'); setFilter('search', ''); clearQuoteSearch() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setMode = (m: Mode) => {
    setModeState(m)
    try { localStorage.setItem('shop_mode', m) } catch { /* ignore */ }
    main.current?.scrollTo({ top: 0 })
  }
  // 다른 곳을 고르면 맨 위부터 (작품집 화면에서 보관함으로 돌아오는 것은 store/useAnthology가 맡는다)
  useEffect(() => {
    main.current?.scrollTo({ top: 0 })
  }, [filters.type, filters.genre, filters.status])

  const search = (v: string) => {
    setFilter('search', v)
    // 문장에 그 낱말이 들어간 작품도 찾는다 (잠깐 멈췄을 때 한 번만 조회)
    if (timer.current) clearTimeout(timer.current)
    if (v.trim()) timer.current = setTimeout(() => { void searchQuotes(v) }, 250)
    else clearQuoteSearch()
  }

  // 상태만 골랐으면 그 상태 이름을 제목으로 (휴대폰은 상태 칸이 고르기 판 안에 있어 제목으로 알려 준다)
  const where = filters.type === 'all'
    ? (filters.status !== 'all' ? statusLabels('all')[filters.status] : '전체')
    : [TYPE_LABEL[filters.type], ...(filters.genre !== 'all' ? filters.genre.split('>') : [])].join(' › ')
  const home = filters.type === 'all' && filters.genre === 'all' && filters.status === 'all' && !filters.search.trim()
  // 여러 개 고르기는 '표지'의 목록 화면에서만. 보는 곳을 바꾸면 고른 것을 모두 풀어,
  // 화면에 없는 작품이 '전체 선택'·'삭제'에 섞이지 않게 한다.
  const canSelect = !inAnthology && mode === 'cover' && !home
  const firstFilters = useRef(true)
  useEffect(() => {
    if (firstFilters.current) { firstFilters.current = false; return }
    if (selectionMode) exitSelectionMode()
  }, [filters]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!canSelect && selectionMode) exitSelectionMode() }, [canSelect, selectionMode, exitSelectionMode])
  const sync = syncStatus === 'syncing' ? '기록을 맞추는 중이에요' : syncStatus === 'error' ? '아직 맞추지 못한 기록이 있어요' : '기록이 모두 저장됐어요'

  return (
    <div className="shop">
      <aside className="shop-side" aria-label="메뉴">
        <div className="shop-logo"><b>모아봄</b><span>책과 영화를 모아 두는 곳</span></div>
        <button type="button" className="shop-new" data-tour="add" onClick={() => openAddModal()}><Icon name="plus" />기록 남기기</button>
        <nav aria-label="보관함" data-tour="sidebar"><ShopTree /></nav>
        <div className="shop-side-b">
          {anthologyOn && (
            <button type="button" aria-current={inAnthology ? 'page' : undefined} onClick={() => useAnthology.getState().openList()}>
              <Icon name="anthology" />작품집
            </button>
          )}
          <button type="button" onClick={openStats}><Icon name="chart" />통계</button>
          <button type="button" data-tour="trash" onClick={openTrash}><Icon name="trash" />휴지통</button>
          <button type="button" data-tour="settings" onClick={openSettings}><Icon name="gear" />설정</button>
          <p className={`shop-sync${syncStatus === 'error' ? ' warn' : ''}`}>{sync}</p>
        </div>
      </aside>

      <main className={`shop-main${inAnthology ? ' in-ab' : ''}`} ref={main}>
        {!inAnthology && (
          <header className={`shop-head${finding ? ' finding' : ''}`}>
            <h1>
              <button type="button" className="shop-ttl" onClick={toggleSidebar} aria-haspopup="dialog" aria-expanded={isSidebarOpen}>
                <span>{where}</span><Icon name="down" size={20} />
              </button>
              <span className="shop-ttl-d">{where}</span>
              <small>{items.length}편</small>
            </h1>
            <StatusSort className="in-head" tour="filter" />
            <label className="shop-find" data-tour="search">
              <Icon name="search" size={17} />
              <input ref={findRef} type="search" value={filters.search} onChange={(e) => search(e.target.value)}
                placeholder="제목, 지은이, 적어 둔 문장으로 찾기" aria-label="찾기"
                onKeyDown={(e) => { if (e.key === 'Escape') { search(''); setFinding(false) } }} />
            </label>
            <button type="button" className="shop-icon-btn find-m" onClick={() => { if (finding) search(''); setFinding(!finding) }} aria-label={finding ? '찾기 닫기' : '찾기'}>
              <Icon name={finding ? 'close' : 'search'} size={20} />
            </button>
            <div className="shop-mode" role="group" aria-label="보는 방법">
              <button type="button" aria-pressed={mode === 'cover'} onClick={() => setMode('cover')}>표지</button>
              <button type="button" aria-pressed={mode === 'journal'} onClick={() => setMode('journal')}>일기</button>
            </div>
          </header>
        )}

        <div className="shop-body">
          {inAnthology ? (
            <Suspense fallback={null}><AnthologyScreen /></Suspense>
          ) : mode === 'journal' ? (
            <ShopDiary items={items} scroller={main} />
          ) : (
            <ShopShelves items={items} home={home} onDiary={() => setMode('journal')} />
          )}
          {!home && !inAnthology && filters.status !== 'all' && items.length > 0 && (
            <p className="shop-foot"><button type="button" className="shop-txb" onClick={resetFilters}>전체 보기로 돌아가기</button></p>
          )}
        </div>
        {canSelect && <SelectionBar />}
      </main>

      <nav className="shop-tabbar" aria-label="아래 메뉴">
        <button type="button" aria-current="page" onClick={() => { resetFilters(); main.current?.scrollTo({ top: 0 }) }}><Icon name="book" size={22} /><span>기록</span></button>
        <button type="button" onClick={openStats}><Icon name="chart" size={22} /><span>통계</span></button>
        <button type="button" className="tab-add" onClick={() => openAddModal()} aria-label="기록 남기기"><Icon name="plus" size={26} /></button>
        <button type="button" onClick={openTrash}><Icon name="trash" size={22} /><span>휴지통</span></button>
        <button type="button" onClick={openSettings}><Icon name="gear" size={22} /><span>설정</span></button>
      </nav>

      {isSidebarOpen && <Sheet />}
    </div>
  )
}
