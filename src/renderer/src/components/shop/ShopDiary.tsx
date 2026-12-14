// '일기' 보기 — 본 날짜(완료일)를 적은 기록을 날짜순으로.
// 위의 달 줄: 해를 고르고, 1월부터 12월까지 달력 순서. 기록이 있는 달만 눌리고, 지금 보고 있는 달은 초록으로 칠한다.
// 내려 읽는 동안 달 줄은 위에 붙어 따라온다. 오른쪽(넓은 화면)에는 진행 중·볼 예정·올해 모은 기록.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStorePick } from '../../store/useStore'
import type { Item, ItemType } from '../../types'
import { TYPE_LABEL } from '../../constants/itemMeta'
import { Bar, Cover, Icon, creatorOf, dayOf, pathOf, progressOf } from './parts'
import { lastQuote, useItemQuotes } from './useItemQuotes'
import { useVisibleTypes } from '../../utils/visibleTypes'

const byDateDesc = (a: Item, b: Item) => (a.read_date! < b.read_date! ? 1 : a.read_date! > b.read_date! ? -1 : b.id - a.id)

function Entry({ item, quote }: { item: Item; quote?: string }) {
  const { selectItem, openAddModal } = useStorePick('selectItem', 'openAddModal')
  const [more, setMore] = useState(false)
  const long = (item.review?.length ?? 0) > 260
  const when = item.read_date ? dayOf(item.read_date) : null
  return (
    <article className="shop-e">
      <div className="when">{when ? <><b>{when.d}</b><span>{when.w}요일</span></> : <span>날짜 없음</span>}</div>
      <div className="e-b">
        <div className="e-h">
          <button type="button" className="e-thumb" onClick={() => selectItem(item.id)} aria-label={`${item.title} 자세히 보기`}><Cover item={item} size="small" /></button>
          <div>
            <h3><button type="button" onClick={() => selectItem(item.id)}>{item.title}</button></h3>
            <p className="e-m">
              {[pathOf(item), creatorOf(item)].filter(Boolean).join(' · ')}
              {item.rating != null && <span className="shop-star"> · <span aria-hidden="true">★</span><span className="sr">별점</span> {item.rating.toFixed(1)}</span>}
            </p>
          </div>
        </div>
        {item.review?.trim() ? (
          <>
            <p className={`e-txt${long && !more ? ' clip' : ''}`}>{item.review}</p>
            {long && <button type="button" className="shop-txb" onClick={() => setMore(!more)} aria-expanded={more}>{more ? '접기' : '이어서 읽기'}</button>}
          </>
        ) : (
          <p className="e-yet">아직 감상을 쓰지 않았어요
            <button type="button" className="shop-pill ghost sm" onClick={() => openAddModal(item)}><Icon name="pen" size={15} />감상 쓰기</button>
          </p>
        )}
        {quote && <blockquote className="e-q">“{quote}”</blockquote>}
      </div>
    </article>
  )
}

export default function ShopDiary({ items, scroller }: { items: Item[]; scroller: React.RefObject<HTMLElement> }) {
  const TYPES = useVisibleTypes()
  const { itemList, selectItem } = useStorePick('itemList', 'selectItem')
  const dated = useMemo(() => items.filter((i) => i.read_date && /^\d{4}-\d{2}/.test(i.read_date)).sort(byDateDesc), [items])
  const undated = useMemo(() => items.filter((i) => !i.read_date && (i.status === 'done' || i.status === 'dropped') && i.review?.trim()), [items])
  const years = useMemo(() => [...new Set(dated.map((i) => Number(i.read_date!.slice(0, 4))))].sort((a, b) => b - a), [dated])
  const [year, setYear] = useState<number | null>(null)
  const y = year != null && years.includes(year) ? year : years[0]
  const ofYear = useMemo(() => dated.filter((i) => Number(i.read_date!.slice(0, 4)) === y), [dated, y])
  const months = useMemo(() => {
    const groups = new Map<number, Item[]>()
    ofYear.forEach((i) => { const m = Number(i.read_date!.slice(5, 7)); groups.set(m, [...(groups.get(m) ?? []), i]) })
    return groups
  }, [ofYear])
  const quotes = useItemQuotes(ofYear.map((i) => i.id).concat(undated.map((i) => i.id)))

  // ── 달 줄: 지금 보고 있는 달 ──
  const bar = useRef<HTMLDivElement>(null)
  const [cur, setCur] = useState<number | null>(null)
  const pin = useRef<number | null>(null) // 방금 누른 달 — 맨 아래라 그 달이 위까지 못 올라와도 누른 달을 칠해 둔다
  const sync = useCallback(() => {
    const sc = scroller.current, cal = bar.current
    if (!sc || !cal) return
    const heads = [...sc.querySelectorAll<HTMLElement>('.shop-mo[data-m]')]
    if (!heads.length) { setCur(null); return }
    const line = cal.getBoundingClientRect().bottom + 28
    let at = heads[0]
    heads.forEach((h) => { if (h.getBoundingClientRect().top <= line) at = h })
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) {
      at = heads.find((h) => Number(h.dataset.m) === pin.current && h.getBoundingClientRect().top > line) ?? heads[heads.length - 1]
    }
    setCur(Number(at.dataset.m))
  }, [scroller])

  useEffect(() => {
    const sc = scroller.current
    if (!sc) return
    const unpin = () => { pin.current = null }
    sc.addEventListener('scroll', sync, { passive: true })
    sc.addEventListener('wheel', unpin, { passive: true })
    sc.addEventListener('touchmove', unpin, { passive: true })
    sync()
    return () => { sc.removeEventListener('scroll', sync); sc.removeEventListener('wheel', unpin); sc.removeEventListener('touchmove', unpin) }
  }, [scroller, sync, y, ofYear.length])

  // 휴대폰: 칠한 달이 보이게 달 줄을 옆으로 민다
  useEffect(() => {
    const strip = bar.current?.querySelector<HTMLElement>('.months')
    const a = strip?.querySelector<HTMLElement>(`[data-m="${cur}"]`)
    if (strip && a && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = a.offsetLeft - (strip.clientWidth - a.offsetWidth) / 2
  }, [cur])

  const jump = (m: number) => {
    pin.current = m
    const h = scroller.current?.querySelector<HTMLElement>(`.shop-mo[data-m="${m}"]`)
    h?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    setTimeout(sync, 60)
  }
  const pickYear = (next: number) => { setYear(next); scroller.current?.scrollTo({ top: 0 }) }

  const readings = itemList.filter((i) => i.status === 'reading')
  const wants = itemList.filter((i) => i.status === 'want')
  const yi = years.indexOf(y)

  return (
    <div className="shop-jr">
      <div className="jr-main">
        {years.length > 0 && (
          <div className="cal" ref={bar}>
            <div className="ystep" role="group" aria-label="해 고르기">
              <button type="button" className="prev" onClick={() => pickYear(years[yi + 1])} disabled={yi >= years.length - 1} aria-label={yi < years.length - 1 ? `${years[yi + 1]}년으로` : '더 앞의 해가 없어요'}><Icon name="chev" size={16} /></button>
              <span className="y">{y}년</span>
              <label className="y-m">
                <span>{y}년</span><Icon name="down" size={16} />
                <select value={y} onChange={(e) => pickYear(Number(e.target.value))} aria-label="해 고르기">
                  {years.map((v) => <option key={v} value={v}>{v}년</option>)}
                </select>
              </label>
              <button type="button" className="next" onClick={() => pickYear(years[yi - 1])} disabled={yi <= 0} aria-label={yi > 0 ? `${years[yi - 1]}년으로` : '다음 해가 없어요'}><Icon name="chev" size={16} /></button>
            </div>
            <nav className="months" aria-label="달로 가기">
              {Array.from({ length: 12 }, (_, k) => k + 1).map((m) => {
                const c = months.get(m)?.length ?? 0
                return c ? (
                  <button type="button" key={m} data-m={m} aria-current={cur === m ? 'true' : undefined} aria-label={`${m}월, ${c}편`} onClick={() => jump(m)}>
                    {m}월<i>{c}편</i>
                  </button>
                ) : (
                  <span key={m} aria-label={`${m}월, 기록 없음`}>{m}월</span>
                )
              })}
            </nav>
          </div>
        )}

        {[...months.entries()].sort((a, b) => b[0] - a[0]).map(([m, list]) => (
          <section key={m} aria-labelledby={`mo-${m}`}>
            <h2 className="shop-mo" id={`mo-${m}`} data-m={m}>{m}월</h2>
            {list.map((i) => <Entry key={i.id} item={i} quote={lastQuote(quotes, i.id)?.text} />)}
          </section>
        ))}

        {dated.length === 0 && (
          <p className="shop-empty">여기에는 본 날짜를 적은 기록이 아직 없어요. ‘표지’로 바꾸면 모든 작품이 보여요.</p>
        )}

        {undated.length > 0 && y === years[0] && (
          <section aria-labelledby="mo-none">
            <h2 className="shop-mo none" id="mo-none">날짜 없이 남긴 감상</h2>
            {undated.map((i) => <Entry key={i.id} item={i} quote={lastQuote(quotes, i.id)?.text} />)}
          </section>
        )}
      </div>

      <aside className="jr-side" aria-label="진행 중과 볼 예정">
        {readings.length > 0 && (
          <section>
            <h2>{readings.length === 1 ? '진행 중' : <>진행 중<small>{readings.length}편</small></>}</h2>
            {readings.slice(0, 3).map((r) => {
              const p = progressOf(r)
              return (
                <button type="button" key={r.id} className="rd" onClick={() => selectItem(r.id)}>
                  <span className="rd-c"><Cover item={r} size="small" /></span>
                  <span className="rd-t"><b>{r.title}</b><span>{p ? `${p.cur} / ${p.total}쪽` : TYPE_LABEL[r.item_type]}</span><Bar item={r} /></span>
                </button>
              )
            })}
          </section>
        )}
        {wants.length > 0 && (
          <section>
            <h2>볼 예정<small>{wants.length}편</small></h2>
            {wants.slice(0, 4).map((w) => (
              <button type="button" key={w.id} className="rd" onClick={() => selectItem(w.id)}>
                <span className="rd-c"><Cover item={w} size="small" /></span>
                <span className="rd-t"><b>{w.title}</b><span>{[pathOf(w), creatorOf(w)].filter(Boolean).join(' · ')}</span></span>
              </button>
            ))}
          </section>
        )}
        {y != null && (
          <section>
            <h2>{y}년에 모은 기록<small>{ofYear.length}편</small></h2>
            <p className="yr">{TYPES.map((t) => `${TYPE_LABEL[t]} ${ofYear.filter((i) => i.item_type === t).length}`).join(' · ')}</p>
          </section>
        )}
      </aside>
    </div>
  )
}
