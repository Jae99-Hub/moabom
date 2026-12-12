import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Anthology, AnthologyEntry } from '../../types/anthology'
import { TYPE_LABEL } from '../../constants/itemMeta'
import { dayLabel, hasContent, paragraphs, periodLabel, quoteSource, typeSummary } from '../../utils/anthology'
import { isNewLook } from '../../utils/look'

// 작품집 미리보기 — 실제로 실릴 글을 처음부터 끝까지 보여 준다.
//  · 인쇄 모양: A5 세로 지면. 긴 감상은 다음 쪽으로 넘어간다.
//  · 읽기: 화면 폭에 맞춰 다시 흘린 본문 (휴대폰 기본).
// 표지 그림 없이 제목과 글만으로 완성되는 지면이 기본이다.

/** 한 쪽에 들어가는 본문 줄 수 */
const LINES = 24
/** 쪽 너비 ÷ 줄 높이 (A5 세로 비율) */
const PAGE_W = 22.2

const metaLine = (e: AnthologyEntry): string => [dayLabel(e.date), TYPE_LABEL[e.item_type]].filter(Boolean).join(' · ')
const creditLine = (e: AnthologyEntry): string => [e.creator, e.year ? String(e.year) : ''].filter(Boolean).join(' · ')

/** 지면에 흐르는 한 작품의 글 — 모든 높이가 줄 높이의 배수 */
function PrintFlow({ entry, titlePad }: { entry: AnthologyEntry; titlePad: number }) {
  const credit = creditLine(entry)
  const quotes = entry.quotes.filter((q) => q.included)
  return (
    <div className="pp-flow">
      <div className="pp-meta">{metaLine(entry)}</div>
      <h3 className="pp-title" style={{ paddingBottom: `calc(var(--L) * ${titlePad})` }}>{entry.title}</h3>
      {credit && <div className="pp-credit">{credit}</div>}
      <div className="pp-rule" />
      {entry.reviewIncluded && paragraphs(entry.review).map((p, i) =>
        p ? <p key={i} className="pp-p">{p}</p> : <div key={i} className="pp-gap" />
      )}
      {quotes.map((q) => {
        const src = quoteSource(q)
        return (
          <blockquote key={q.id} className="pp-quote">
            <p>“{q.text}”</p>
            {src && <div className="pp-quote-src">— {src}</div>}
          </blockquote>
        )
      })}
    </div>
  )
}

/** 한 작품을 쪽으로 나눠 그린다. 같은 글을 쪽마다 한 쪽 높이씩 올려서 보여 주는 방식 */
function PrintEntry({ entry, L, firstPageNo, onPages }: {
  entry: AnthologyEntry; L: number; firstPageNo: number; onPages: (entryId: string, pages: number) => void
}) {
  const flowRef = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState(1)
  // 제목은 줄 사이를 본문보다 좁게(1.5줄) 잡는다. 제목이 홀수 줄이면 반 줄을 채워
  // 그 아래 본문이 다시 줄 격자에 맞게 한다 (쪽 경계에서 글자가 잘리지 않게).
  const [titlePad, setTitlePad] = useState(0.5)

  useLayoutEffect(() => {
    const el = flowRef.current
    if (!el) return
    const measure = (): void => {
      const title = el.querySelector<HTMLElement>('.pp-title')
      if (title) {
        const padNow = parseFloat(getComputedStyle(title).paddingBottom) || 0
        const lines = Math.max(1, Math.round((title.offsetHeight - padNow) / (L * 1.5)))
        setTitlePad(lines % 2 ? 0.5 : 0)
      }
      setPages(Math.max(1, Math.ceil((el.offsetHeight - 1) / (LINES * L))))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [L])

  useEffect(() => { onPages(entry.id, pages) }, [entry.id, pages, onPages])
  useEffect(() => () => onPages(entry.id, 0), [entry.id, onPages])

  return (
    <>
      {Array.from({ length: pages }, (_, i) => (
        <div className="pp-page" key={i} data-entry-id={i === 0 ? entry.id : undefined} data-page={firstPageNo + i}>
          {i > 0 && <div className="pp-running">{entry.title}</div>}
          <div className="pp-body">
            <div
              ref={i === 0 ? flowRef : undefined}
              style={i > 0 ? { transform: `translateY(-${i * LINES * L}px)` } : undefined}
              aria-hidden={i > 0 ? true : undefined}
            >
              <PrintFlow entry={entry} titlePad={titlePad} />
            </div>
          </div>
          <div className="pp-folio">{firstPageNo + i}</div>
        </div>
      ))}
    </>
  )
}

export function PrintPages({ anthology, entries, L, onTotal }: {
  anthology: Anthology; entries: AnthologyEntry[]; L: number; onTotal: (pages: number) => void
}) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  const onPages = useCallback((id: string, n: number) => {
    setCounts((c) => {
      if ((c[id] ?? 0) === n) return c
      const next = { ...c }
      if (n) next[id] = n; else delete next[id]
      return next
    })
  }, [])

  const total = 1 + entries.reduce((sum, e) => sum + (counts[e.id] ?? 1), 0)
  useEffect(() => { onTotal(total) }, [total, onTotal])

  const period = periodLabel(anthology.entries)
  let pageNo = 1
  return (
    <div className="pp-pages" style={{ '--L': `${L}px` } as React.CSSProperties}>
      <div className="pp-page pp-cover" data-page="cover">
        {!isNewLook() && <div className="pp-cover-kicker">모아봄 작품집</div>}
        <h2 className={`pp-cover-title${anthology.title.trim() ? '' : ' untitled'}`}>{anthology.title.trim() || '제목을 적어 주세요'}</h2>
        <div className="pp-cover-rule" />
        {period && <div className="pp-cover-period">{period}</div>}
        <div className="pp-cover-foot">{typeSummary(entries)}</div>
      </div>
      {entries.map((e) => {
        const first = pageNo
        pageNo += counts[e.id] ?? 1
        return <PrintEntry key={e.id} entry={e} L={L} firstPageNo={first} onPages={onPages} />
      })}
    </div>
  )
}

function ReadSheet({ anthology, entries }: { anthology: Anthology; entries: AnthologyEntry[] }) {
  const period = periodLabel(anthology.entries)
  // 새 화면: 머리말 없이 제목과 한 줄만 — 첫 감상이 화면 위쪽에서 시작하게
  const magazine = isNewLook()
  const summary = typeSummary(entries, { spelled: magazine })
  return (
    <article className="pr-sheet">
      <header className="pr-cover">
        {!magazine && <div className="pr-kicker">모아봄 작품집</div>}
        <h2 className={`pr-cover-title${anthology.title.trim() ? '' : ' untitled'}`}>{anthology.title.trim() || '제목을 적어 주세요'}</h2>
        {!magazine && <div className="pr-cover-rule" />}
        {(period || summary) && <div className="pr-cover-period">{[period, summary].filter(Boolean).join(' · ')}</div>}
      </header>
      {entries.map((e) => {
        const credit = creditLine(e)
        return (
          <section key={e.id} className="pr-entry" data-entry-id={e.id}>
            <div className="pr-meta">{metaLine(e)}</div>
            <h3 className="pr-title">{e.title}</h3>
            {credit && <div className="pr-credit">{credit}</div>}
            {e.reviewIncluded && e.review.trim() && (
              <div className="pr-text">
                {paragraphs(e.review).map((p, i) => (p ? <p key={i}>{p}</p> : <div key={i} className="pr-gap" />))}
              </div>
            )}
            {e.quotes.filter((q) => q.included).map((q) => {
              const src = quoteSource(q)
              return (
                <blockquote key={q.id} className="pr-quote">
                  <p>“{q.text}”</p>
                  {src && <footer>— {src}</footer>}
                </blockquote>
              )
            })}
          </section>
        )
      })}
    </article>
  )
}

export type PreviewMode = 'read' | 'print'

export default function AnthologyPreview({ anthology, mode, focusEntryId, onTotalPages, end }: {
  anthology: Anthology
  mode: PreviewMode
  /** 방금 담은 작품 — 그 글이 시작하는 자리로 간다 */
  focusEntryId: string | null
  onTotalPages: (pages: number) => void
  /** 글이 끝난 자리에 붙는 조작 (다 읽은 뒤에 누르는 것들) */
  end?: React.ReactNode
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [L, setL] = useState(20)
  const entries = anthology.entries.filter(hasContent)

  // 미리보기 칸 너비에 맞춰 줄 높이(정수 px)를 정한다 → 쪽 크기가 따라온다
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const fit = (): void => {
      const width = Math.min(el.clientWidth - 32, 600)
      if (width > 0) setL(Math.max(9, Math.min(27, Math.floor(width / PAGE_W))))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!focusEntryId) return
    const t = setTimeout(() => {
      const target = scrollRef.current?.querySelector<HTMLElement>(`[data-entry-id="${focusEntryId}"]`)
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }, 120)
    return () => clearTimeout(t)
  }, [focusEntryId, mode])

  return (
    <div className="ab-preview-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label="작품집 미리보기">
      {mode === 'print'
        ? <PrintPages anthology={anthology} entries={entries} L={L} onTotal={onTotalPages} />
        : <ReadSheet anthology={anthology} entries={entries} />}
      {entries.length === 0 && (
        <div className="ab-preview-empty">작품을 담으면 여기에 지면이 이어져요</div>
      )}
      {entries.length > 0 && end}
    </div>
  )
}
