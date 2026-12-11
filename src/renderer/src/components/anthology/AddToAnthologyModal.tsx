import React, { useEffect, useMemo, useRef, useState } from 'react'
import '../../styles/anthology.css'
import type { Item, Quote } from '../../types'
import type { AnthologyPick } from '../../types/anthology'
import { useStore } from '../../store/useStore'
import { useAnthology, PickerRequest } from '../../store/useAnthology'
import { TYPE_LABEL, quoteWord } from '../../constants/itemMeta'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { reportProblem } from '../../utils/report'
import { showToast } from '../../store/dialogs'
import { josa } from '../../utils/korean'
import { displayTitle, isSameQuote, isSameWork, quoteSource } from '../../utils/anthology'
import Thumb from './Thumb'

// '작품집에 담기' 창 — 담을 글을 고르고(감상은 기본 선택, 명문장·명대사는 하나씩), 새 작품집 제목을 붙이거나 있던 작품집을 고른다.
// 담는 것은 사본이다. 보관함의 기록은 읽기만 한다.

interface Done {
  anthologyId: string
  entryId: string
  title: string
  merged: boolean
  review: boolean
  quotes: number
}

const creator = (item: Item): string | null => (item.item_type === 'book' ? item.author : item.director)

function PickerDialog({ req }: { req: PickerRequest }) {
  const act = useAnthology.getState
  const anthologies = useAnthology((s) => s.anthologies)
  const itemList = useStore((s) => s.itemList)

  const [itemId, setItemId] = useState<number | null>(req.itemId)
  const item = itemId != null ? itemList.find((i) => i.id === itemId) ?? null : null
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const fixed = req.anthologyId ? anthologies.find((a) => a.id === req.anthologyId) : undefined
  const [target, setTarget] = useState<string>(() => {
    if (fixed) return fixed.id
    const latest = [...anthologies].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0]
    return latest?.id ?? 'new'
  })
  const [newTitle, setNewTitle] = useState('')
  const [search, setSearch] = useState('')
  const [done, setDone] = useState<Done | null>(null)

  const close = (): void => act().closePicker()
  useEscapeKey(close, true)
  const modalRef = useRef<HTMLDivElement>(null)
  useFocusTrap(modalRef, true)
  const downOnBackdrop = useRef(false)
  const newTitleRef = useRef<HTMLInputElement>(null)
  const openBtnRef = useRef<HTMLButtonElement>(null)

  // 작품이 정해지면 그 작품의 명문장·명대사를 읽어 온다 (읽기만 함)
  useEffect(() => {
    if (itemId == null) return
    let alive = true
    setQuotes(null)
    setLoadFailed(false)
    window.api.quotes.getByItemId(itemId)
      .then((q) => { if (alive) setQuotes(q) })
      .catch((e) => { reportProblem('anthology.quotes', e); if (alive) { setQuotes([]); setLoadFailed(true) } })
    return () => { alive = false }
  }, [itemId])

  // 처음 고른 상태: 문장을 눌러 열었으면 그 문장만, 아니면 감상만
  useEffect(() => {
    const it = itemId != null ? useStore.getState().itemList.find((i) => i.id === itemId) : undefined
    if (!it) { setChecked(new Set()); return }
    if (req.quoteId != null && req.itemId === it.id) setChecked(new Set([`q${req.quoteId}`]))
    else setChecked(new Set(it.review?.trim() ? ['review'] : []))
  }, [itemId, req.itemId, req.quoteId])

  useEffect(() => { if (done) openBtnRef.current?.focus() }, [done])

  const targetBook = target === 'new' ? undefined : anthologies.find((a) => a.id === target)
  const existing = item ? targetBook?.entries.find((e) => isSameWork(e, item)) : undefined
  const hasReview = !!item?.review?.trim()
  const reviewAlready = !!existing?.reviewIncluded
  const quoteAlready = (q: Quote): boolean => !!existing?.quotes.some((x) => x.included && isSameQuote(x, q))

  const pick: AnthologyPick = {
    review: hasReview && !reviewAlready && checked.has('review'),
    quoteIds: (quotes ?? []).filter((q) => !quoteAlready(q) && checked.has(`q${q.id}`)).map((q) => q.id),
  }
  const pickedCount = (pick.review ? 1 : 0) + pick.quoteIds.length
  const needsTitle = target === 'new' && !newTitle.trim()
  const canSubmit = !!item && quotes != null && pickedCount > 0 && !needsTitle

  const toggle = (key: string): void =>
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })

  const submit = (): void => {
    if (!item || !canSubmit) return
    const r = act().addPicked(target === 'new' ? { newTitle: newTitle.trim() } : { anthologyId: target }, item, quotes ?? [], pick)
    if (!r) {
      // 고르는 사이 그 작품집이 다른 기기에서 지워졌다 — 새 작품집으로 담도록
      setTarget('new')
      showToast('고른 작품집이 지워져서 담지 못했어요. 새 작품집 제목을 적어 주세요.')
      return
    }
    // 편집 화면에서 열었으면 바로 그 자리로 돌아간다
    if (fixed && act().view === 'editor') {
      act().closePicker()
      act().openEditor(r.anthologyId, r.entryId)
      return
    }
    setDone({ ...r, review: pick.review, quotes: pick.quoteIds.length })
  }

  const openBook = (): void => {
    if (!done) return
    act().closePicker()
    useStore.getState().selectItem(null) // 상세창을 닫고 작품집으로
    act().openEditor(done.anthologyId, done.entryId)
  }

  const candidates = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return [...itemList]
      // 감상을 적어 둔 작품을 먼저, 그 안에서는 최근에 기록한 순서로
      .sort((a, b) => {
        const ra = a.review?.trim() ? 1 : 0
        const rb = b.review?.trim() ? 1 : 0
        return rb - ra || (a.created_at < b.created_at ? 1 : -1)
      })
      .filter((i) => !needle || i.title.toLowerCase().includes(needle) || (creator(i) ?? '').toLowerCase().includes(needle))
  }, [itemList, search])

  const word = item ? quoteWord(item.item_type) : '명대사'
  const heading = done ? '담았어요' : item ? '작품집에 담기' : '담을 작품 고르기'
  const doneWhat = done
    ? [done.review ? (item?.item_type === 'book' ? '독후감' : '감상평') : '', done.quotes ? `${word} ${done.quotes}개` : ''].filter(Boolean).join('과 ')
    : ''

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) close() }}
    >
      <div className="modal" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={heading}>
        <div className="modal-header">
          <span className="modal-title">{heading}</span>
          <button className="btn-icon" onClick={close} aria-label="닫기" title="닫기">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {done ? (
          <>
            <div className="modal-body">
              <div className="abp-done" role="status">
                <div className="abp-done-mark" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
                </div>
                <div className="abp-done-title">‘{displayTitle(done.title)}’에 담았어요</div>
                <div className="abp-done-desc">
                  {doneWhat}{josa(doneWhat, '을/를')} {done.merged ? '이미 담긴 작품에 더했어요.' : '담았어요.'}
                  <br />보관함의 원래 기록은 그대로예요.
                </div>
              </div>
            </div>
            <div className="modal-footer abp-footer">
              <button className="btn-secondary" onClick={close}>계속 둘러보기</button>
              <button className="btn-primary" ref={openBtnRef} onClick={openBook}>작품집 열기</button>
            </div>
          </>
        ) : !item ? (
          <div className="modal-body">
            <input
              className="form-input abp-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="제목이나 지은이로 찾기"
              aria-label="작품 찾기"
              autoFocus
            />
            <div className="abp-rows">
              {candidates.map((i) => {
                const inBook = !!fixed?.entries.some((e) => isSameWork(e, i))
                return (
                  <button key={i.id} className="abp-row" onClick={() => setItemId(i.id)}>
                    <Thumb cover={i.cover_path} type={i.item_type} />
                    <span className="abp-work-text">
                      <span className="abp-work-title">{i.title}</span>
                      <span className="abp-work-sub" style={{ display: 'block' }}>
                        {[TYPE_LABEL[i.item_type], creator(i)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="abp-row-tag">{inBook ? '담김' : i.review?.trim() ? '감상 있음' : ''}</span>
                  </button>
                )
              })}
              {candidates.length === 0 && <div className="abp-note" style={{ padding: '20px 0', textAlign: 'center' }}>찾는 작품이 없어요</div>}
            </div>
          </div>
        ) : (
          <>
            <div className="modal-body">
              <div className="abp-work">
                <Thumb cover={item.cover_path} type={item.item_type} />
                <div className="abp-work-text">
                  <div className="abp-work-title">{item.title}</div>
                  <div className="abp-work-sub">{[TYPE_LABEL[item.item_type], creator(item)].filter(Boolean).join(' · ')}</div>
                </div>
                {req.itemId == null && (
                  <button className="st-btn small subtle" onClick={() => setItemId(null)}>다른 작품</button>
                )}
              </div>

              <fieldset className="abp-group">
                <legend className="abp-group-title">담을 글 <small>사본으로 담겨요</small></legend>
                {hasReview && (
                  <label className="abp-opt">
                    <input
                      type="checkbox"
                      checked={reviewAlready || checked.has('review')}
                      disabled={reviewAlready}
                      onChange={() => toggle('review')}
                    />
                    <span className="abp-opt-body">
                      <span className="abp-opt-label">
                        {item.item_type === 'book' ? '독후감' : '감상평'}
                        {reviewAlready && <span className="ab-badge">이미 담겼어요</span>}
                      </span>
                      <span className="abp-opt-text">{item.review}</span>
                    </span>
                  </label>
                )}
                {quotes == null ? (
                  <div className="abp-note" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="spinner" />{word}{josa(word, '을/를')} 불러오는 중…</div>
                ) : loadFailed ? (
                  <div className="abp-note" style={{ color: 'var(--danger)' }}>{word}{josa(word, '을/를')} 불러오지 못했어요. 창을 닫았다 다시 열어 주세요.</div>
                ) : quotes.map((q) => {
                  const already = quoteAlready(q)
                  const src = quoteSource(q)
                  return (
                    <label key={q.id} className="abp-opt">
                      <input type="checkbox" checked={already || checked.has(`q${q.id}`)} disabled={already} onChange={() => toggle(`q${q.id}`)} />
                      <span className="abp-opt-body">
                        <span className="abp-opt-label">
                          {word}{src && ` · ${src}`}
                          {already && <span className="ab-badge">이미 담겼어요</span>}
                        </span>
                        <span className="abp-opt-text quote">“{q.text}”</span>
                      </span>
                    </label>
                  )
                })}
                {quotes != null && !loadFailed && !hasReview && quotes.length === 0 && (
                  <div className="abp-note">이 작품에는 아직 담을 감상이나 {word}{josa(word, '이/가')} 없어요. 먼저 기록을 남겨 주세요.</div>
                )}
              </fieldset>

              {fixed ? (
                <div className="abp-note accent">
                  ‘{displayTitle(fixed.title)}’에 담아요{existing ? ' · 이미 담긴 작품이라 새로 고른 글만 더해요' : ''}
                </div>
              ) : anthologies.length === 0 ? (
                <div className="form-group">
                  <label className="form-label" htmlFor="abp-new-title">새 작품집 제목</label>
                  <input
                    ref={newTitleRef}
                    id="abp-new-title"
                    className="form-input"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}
                    placeholder="예: 엄마와 함께 본 영화"
                    maxLength={60}
                    autoComplete="off"
                  />
                </div>
              ) : (
                <fieldset className="abp-group">
                  <legend className="abp-group-title">담을 작품집</legend>
                  {anthologies.map((a) => {
                    const has = a.entries.some((e) => isSameWork(e, item))
                    return (
                      <label key={a.id} className="abp-opt">
                        <input type="radio" name="abp-target" checked={target === a.id} onChange={() => setTarget(a.id)} />
                        <span className="abp-opt-body">
                          <span className="abp-opt-name">{displayTitle(a.title)}</span>
                          <span className="abp-opt-sub" style={{ display: 'block' }}>
                            작품 {a.entries.length}편{has ? ' · 이 작품이 담겨 있어요 (새로 고른 글만 더해요)' : ''}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                  <label className="abp-opt">
                    <input
                      type="radio" name="abp-target" checked={target === 'new'}
                      onChange={() => { setTarget('new'); setTimeout(() => newTitleRef.current?.focus(), 0) }}
                    />
                    <span className="abp-opt-body">
                      <span className="abp-opt-name">새 작품집 만들기</span>
                      {target === 'new' && (
                        <input
                          ref={newTitleRef}
                          className="form-input abp-new-title"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}
                          placeholder="예: 엄마와 함께 본 영화"
                          aria-label="새 작품집 제목"
                          maxLength={60}
                          autoComplete="off"
                        />
                      )}
                    </span>
                  </label>
                </fieldset>
              )}
            </div>

            <div className="modal-footer abp-footer">
              <button className="btn-secondary" onClick={close}>취소</button>
              <button className="btn-primary" onClick={submit} disabled={!canSubmit}>
                {pickedCount > 0 ? `${pickedCount}개 담기` : '담기'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function AddToAnthologyModal() {
  const picker = useAnthology((s) => s.picker)
  if (!picker) return null
  return <PickerDialog key={`${picker.itemId}:${picker.anthologyId ?? ''}:${picker.quoteId ?? ''}`} req={picker} />
}
