// '표지' 보기.
// 전체를 볼 때: 진행 중 띠 + 종류별 선반(제목 옆에 갈래가 늘 보인다).
// 종류·갈래·상태를 고르거나 찾을 때: 그 작품들의 표지 + 거기서 쓴 감상 몇 편.
import React, { useMemo } from 'react'
import { useStore, useStorePick } from '../../store/useStore'
import type { Item, ItemType } from '../../types'
import { STATUS_SHORT, TYPE_LABEL } from '../../constants/itemMeta'
import { buildForest, sortedNodes } from '../../utils/genreTree'
import NowBand from './NowBand'
import { Cover, Icon, creatorOf, leafOf, pathOf } from './parts'
import { useVisibleTypes } from '../../utils/visibleTypes'


const BookTile = React.memo(function BookTile({ item }: { item: Item }) {
  const checked = useStore((s) => s.checkedItems.includes(item.id))
  const selecting = useStore((s) => s.selectionMode)
  const { selectItem, toggleCheckedItem } = useStore.getState()
  const meta = [leafOf(item), creatorOf(item)].filter(Boolean).join(' · ')
  return (
    <li>
      <button
        type="button"
        className={`shop-book${selecting && checked ? ' checked' : ''}`}
        aria-pressed={selecting ? checked : undefined}
        onClick={() => (selecting ? toggleCheckedItem(item.id) : selectItem(item.id))}
      >
        <span className="shop-book-c">
          <Cover item={item} />
          {selecting && <span className="shop-check" aria-hidden="true">{checked && <Icon name="check" size={14} />}</span>}
        </span>
        <span className="shop-book-t">{item.title}</span>
        <span className="shop-book-m">
          {item.status !== 'done' && <span className={`shop-st st-${item.status}`}>{item.status === 'reading' ? '진행 중' : STATUS_SHORT[item.status]}</span>}
          <span className="shop-book-by">{meta}</span>
          {item.rating != null && <span className="shop-star"><span aria-hidden="true">★</span><span className="sr">별점</span> {item.rating.toFixed(1)}</span>}
        </span>
      </button>
    </li>
  )
})

function Shelf({ type, items }: { type: ItemType; items: Item[] }) {
  const { setFilter } = useStorePick('setFilter')
  const genres = useMemo(() => sortedNodes(buildForest(items, type)).sort((a, b) => b[1].itemIds.size - a[1].itemIds.size).slice(0, 6), [items, type])
  const go = (genre = 'all') => { setFilter('type', type); setFilter('genre', genre) }
  return (
    <section className="shelf" aria-label={TYPE_LABEL[type]}>
      <div className="shelf-h">
        <h2>{TYPE_LABEL[type]}<small>{items.length}편</small></h2>
        {genres.length > 0 && (
          <ul className="shelf-g" aria-label={`${TYPE_LABEL[type]}의 갈래`}>
            {genres.map(([name, node]) => (
              <li key={name}><button type="button" onClick={() => go(node.path)}>{name}<small>{node.itemIds.size}</small></button></li>
            ))}
          </ul>
        )}
        <button type="button" className="shop-txb" onClick={() => go()}>모두 보기<Icon name="chev" size={14} /></button>
      </div>
      <ul className="shop-row">{items.slice(0, 6).map((i) => <BookTile key={i.id} item={i} />)}</ul>
    </section>
  )
}

export default function ShopShelves({ items, home, onDiary }: { items: Item[]; home: boolean; onDiary: () => void }) {
  const TYPES = useVisibleTypes()
  const { selectItem, resetFilters, selectionMode, enterSelectionMode, exitSelectionMode, openAddModal } =
    useStorePick('selectItem', 'resetFilters', 'selectionMode', 'enterSelectionMode', 'exitSelectionMode', 'openAddModal')

  // 처음 쓰는 사람: 아무것도 없을 때 빈 화면 대신 첫 기록 안내
  if (home && items.length === 0) {
    return (
      <div className="shop-empty">
        <p>아직 기록한 작품이 없어요.</p>
        <button type="button" className="shop-pill" onClick={() => openAddModal()}><Icon name="plus" size={16} />첫 기록 남기기</button>
      </div>
    )
  }

  if (home) {
    return (
      <div className="shop-home">
        <NowBand />
        {TYPES.map((t) => {
          const list = items.filter((i) => i.item_type === t)
          return list.length ? <Shelf key={t} type={t} items={list} /> : null
        })}
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="shop-empty">
        <p>여기에 맞는 작품이 없어요.</p>
        <button type="button" className="shop-pill ghost" onClick={resetFilters}>전체 보기로 돌아가기</button>
      </div>
    )
  }

  const wrote = items.filter((i) => i.review?.trim()).slice(0, 3)
  return (
    <div className="shop-list">
      <div className="shop-list-h">
        <button type="button" className="shop-txb" onClick={selectionMode ? exitSelectionMode : enterSelectionMode} aria-pressed={selectionMode}>
          {selectionMode ? '고르기 끝내기' : '여러 개 고르기'}
        </button>
      </div>
      <ul className="shop-row grid">{items.map((i) => <BookTile key={i.id} item={i} />)}</ul>
      {wrote.length > 0 && !selectionMode && (
        <section className="wrote" aria-label="여기서 쓴 감상">
          <div className="shelf-h">
            <h2>여기서 쓴 감상</h2>
            <button type="button" className="shop-txb" onClick={onDiary}>일기로 보기<Icon name="chev" size={14} /></button>
          </div>
          <ul>
            {wrote.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => selectItem(w.id)}>
                  <b>{w.title}</b>
                  <span className="wrote-m">{pathOf(w)}</span>
                  <span className="wrote-t">{w.review}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
