import React, { useLayoutEffect, useRef, useState } from 'react'
import '../../styles/anthology.css'
import { useAnthology } from '../../store/useAnthology'
import { displayTitle, editedLabel, periodLabel } from '../../utils/anthology'
import AnthologyEditor from './AnthologyEditor'

// 작품집 화면 — 사이드바의 '작품집'에서 열린다. 목록 → 한 권 편집·미리보기.
// 화면(이 칸)의 너비가 좁으면 휴대폰과 같은 한 줄 배치로 바뀐다 (좁힌 데스크톱 창도 마찬가지).

const NARROW_BELOW = 880

function AnthologyList() {
  const anthologies = useAnthology((s) => s.anthologies)
  const act = useAnthology.getState

  const createNew = (): void => {
    const a = act().create()
    act().openEditor(a.id)
  }

  return (
    <div className="ab-list">
      <div className="ab-list-head">
        <div className="ab-list-head-text">
          <h1 className="ab-h1">작품집</h1>
          <p className="ab-sub">남겨 둔 감상과 문장을 골라 한 권으로 엮어요</p>
        </div>
        {anthologies.length > 0 && (
          <button className="btn-primary" onClick={createNew}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            작품집 만들기
          </button>
        )}
      </div>

      {anthologies.length === 0 ? (
        <div className="ab-empty">
          <div className="ab-empty-title">아직 엮은 작품집이 없어요</div>
          <div className="ab-empty-desc">보관함의 감상이나 문장을 하나 고르면 첫 작품집이 만들어져요.</div>
          <button className="btn-primary" onClick={() => act().openPicker({ itemId: null })}>내 기록 고르기</button>
        </div>
      ) : (
        <div className="ab-shelf">
          {anthologies.map((a) => {
            const period = periodLabel(a.entries)
            return (
              <button key={a.id} className="ab-book" onClick={() => act().openEditor(a.id)} aria-label={`${displayTitle(a.title)}, 작품 ${a.entries.length}편 열기`}>
                <span className="ab-book-cover" aria-hidden="true">
                  <span className="ab-book-kicker">모아봄 작품집</span>
                  <span className={`ab-book-title${a.title.trim() ? '' : ' untitled'}`}>{displayTitle(a.title)}</span>
                  <span className="ab-book-rule" />
                  {period && <span className="ab-book-period">{period}</span>}
                </span>
                <span>
                  <span className="ab-book-name">{displayTitle(a.title)}</span>
                  <span className="ab-book-meta" style={{ display: 'block' }}>
                    작품 {a.entries.length}편 · {editedLabel(a.updated_at)} 고침
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function AnthologyScreen() {
  const view = useAnthology((s) => s.view)
  const open = useAnthology((s) => (s.openId ? s.anthologies.find((a) => a.id === s.openId) : undefined))
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW_BELOW)

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const check = (): void => setNarrow(el.clientWidth < NARROW_BELOW)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div className={`ab-root${narrow ? ' ab-narrow' : ''}`} ref={rootRef}>
      {view === 'editor' && open
        ? <AnthologyEditor key={open.id} anthology={open} narrow={narrow} />
        : <AnthologyList />}
    </div>
  )
}
