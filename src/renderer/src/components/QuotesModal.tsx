import React, { useState, useEffect, useRef } from 'react'
import { useStorePick } from '../store/useStore'
import { Quote } from '../types'
import { confirmDialog } from '../store/dialogs'
import { quoteWord } from '../constants/itemMeta'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { formatShareText, shareText, canShowShare } from '../native/share'
import { reportProblem, codeSuffix } from '../utils/report'

/** 쪽·회차 번호 — 1 이상의 정수만 (0쪽은 저장돼도 보이지 않고 맨 앞에 정렬되던 문제) */
const posInt = (s: string): number | null => {
  const n = parseInt(s, 10)
  return Number.isFinite(n) && n >= 1 ? n : null
}

export default function QuotesModal() {
  const { isQuotesModalOpen, closeQuotesModal, bumpQuotesVersion, selectedId, itemList, requestSync } =
    useStorePick('isQuotesModalOpen', 'closeQuotesModal', 'bumpQuotesVersion', 'selectedId', 'itemList', 'requestSync')
  // 배경에서 누르고 배경에서 뗐을 때만 닫음 (입력칸에서 드래그하다 창 밖에서 놓아도 닫히지 않게)
  const downOnBackdrop = useRef(false)
  useEscapeKey(closeQuotesModal, isQuotesModalOpen)
  const modalRef = useRef<HTMLDivElement>(null)
  useFocusTrap(modalRef, isQuotesModalOpen)
  const item = itemList.find((i) => i.id === selectedId)

  const [quotes, setQuotes] = useState<Quote[]>([])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [editPage, setEditPage] = useState('')
  const [editEpisode, setEditEpisode] = useState('')
  const [editNote, setEditNote] = useState('')
  const [newText, setNewText] = useState('')
  const [newPage, setNewPage] = useState('')
  const [newEpisode, setNewEpisode] = useState('')
  const [newNote, setNewNote] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [mutError, setMutError] = useState<string | null>(null)

  // 레이스 컨디션 방지: 마지막 reload 요청만 반영
  const reloadSeqRef = useRef(0)

  // 불러오기 실패 — 예전엔 조용히 넘어가 '기록한 명대사가 없어요'로 보여서 기록이 사라진 것처럼 보였음
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (isQuotesModalOpen && selectedId) {
      setLoadError('')
      setQuotes([]) // 창은 계속 남아 있어 비우지 않으면 앞서 연 작품의 명대사가 보일 수 있음
      window.api.quotes.getByItemId(selectedId).then(setQuotes).catch((e) => {
        reportProblem('quotes.load', e)
        setQuotes([])
        setLoadError(`목록을 불러오지 못했어요. 창을 닫았다 다시 열어 주세요.${codeSuffix(e)}`)
      })
    }
  }, [isQuotesModalOpen, selectedId])

  const reload = async () => {
    if (!selectedId) return
    const seq = ++reloadSeqRef.current
    try {
      const q = await window.api.quotes.getByItemId(selectedId)
      if (seq === reloadSeqRef.current) {
        setQuotes(q)
        setLoadError('')
        bumpQuotesVersion()
      }
    } catch (e) {
      reportProblem('quotes.load', e)
      if (seq === reloadSeqRef.current) setLoadError(`목록을 새로 불러오지 못했어요.${codeSuffix(e)}`)
    }
  }

  const itemType = item?.item_type ?? 'book'

  const handleAdd = async () => {
    if (!newText.trim() || !selectedId) return
    setIsSaving(true)
    setMutError(null)
    try {
      await window.api.quotes.insert({
        item_id: selectedId,
        text: newText.trim(),
        page_number: itemType === 'book' ? posInt(newPage) : null,
        episode_number: itemType === 'drama' || itemType === 'documentary' ? posInt(newEpisode) : null,
        note: newNote.trim() || null
      })
      setNewText('')
      setNewPage('')
      setNewEpisode('')
      setNewNote('')
      await reload()
      requestSync() // 명대사 추가를 클라우드에도 반영
    } catch (e) {
      reportProblem('quotes.insert', e)
      setMutError(`추가하지 못했어요. 다시 시도해 주세요.${codeSuffix(e)}`)
    } finally {
      setIsSaving(false)
    }
  }

  const startEdit = (q: Quote) => {
    setEditingId(q.id)
    setEditText(q.text)
    setEditPage(q.page_number ? String(q.page_number) : '')
    setEditEpisode(q.episode_number ? String(q.episode_number) : '')
    setEditNote(q.note ?? '')
    setMutError(null)
  }

  const handleSaveEdit = async (id: number) => {
    setIsSaving(true)
    setMutError(null)
    try {
      await window.api.quotes.update(id, {
        text: editText.trim(),
        page_number: itemType === 'book' ? posInt(editPage) : null,
        episode_number: itemType === 'drama' || itemType === 'documentary' ? posInt(editEpisode) : null,
        note: editNote.trim() || null
      })
      setEditingId(null)
      await reload()
      requestSync()
    } catch (e) {
      reportProblem('quotes.update', e)
      setMutError(`저장하지 못했어요. 다시 시도해 주세요.${codeSuffix(e)}`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id: number) => {
    const word = quoteWord(itemType)
    const ok = await confirmDialog({
      title: `이 ${word}${itemType === 'book' ? '을' : '를'} 삭제할까요?`,
      message: '삭제하면 되돌릴 수 없어요.',
      confirmText: '삭제',
      danger: true,
    })
    if (!ok) return
    setIsSaving(true)
    setMutError(null)
    try {
      await window.api.quotes.delete(id)
      await reload()
      requestSync()
    } catch (e) {
      reportProblem('quotes.delete', e)
      setMutError(`삭제하지 못했어요. 다시 시도해 주세요.${codeSuffix(e)}`)
    } finally {
      setIsSaving(false)
    }
  }

  if (!isQuotesModalOpen) return null

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) closeQuotesModal() }}
    >
      <div className="modal modal-lg" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={quoteWord(itemType)}>
        <div className="modal-header">
          <span className="modal-title">
            {item ? `"${item.title}" ${itemType === 'book' ? '명문장' : '명대사'}` : '명대사'}
          </span>
          <button className="btn-icon" onClick={closeQuotesModal} aria-label="닫기" title="닫기">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="modal-body">
          {(mutError || loadError) && (
            <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.1)', borderRadius: 6, fontSize: 12, color: 'var(--danger)', marginBottom: 12 }}>
              {mutError || loadError}
            </div>
          )}
          {/* 새 명문장/명대사 추가 */}
          <div className="add-quote-form">
            <div className="form-group">
              <label className="form-label">{itemType === 'book' ? '새 명문장 추가' : '새 명대사 추가'}</label>
              <textarea
                className="form-textarea"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder={itemType === 'book' ? '기억하고 싶은 문장을 입력하세요...' : '기억하고 싶은 대사를 입력하세요...'}
                rows={3}
                style={{ minHeight: 70 }}
              />
            </div>
            <div className="form-row">
              {itemType === 'book' && (
                <div className="form-group">
                  <label className="form-label">페이지 번호 (선택)</label>
                  <input
                    className="form-input"
                    type="number"
                    value={newPage}
                    onChange={(e) => setNewPage(e.target.value)}
                    placeholder="p."
                    min={1}
                  />
                </div>
              )}
              {(itemType === 'drama' || itemType === 'documentary') && (
                <div className="form-group">
                  <label className="form-label">에피소드 (선택)</label>
                  <input
                    className="form-input"
                    type="number"
                    value={newEpisode}
                    onChange={(e) => setNewEpisode(e.target.value)}
                    placeholder="화"
                    min={1}
                  />
                </div>
              )}
              <div className="form-group">
                <label className="form-label">메모 (선택)</label>
                <input
                  className="form-input"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={itemType === 'book' ? '이 문장에 대한 생각...' : '이 대사에 대한 생각...'}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                className="btn-primary"
                onClick={handleAdd}
                disabled={isSaving || !newText.trim()}
                style={{ height: 34, fontSize: 13 }}
              >
                {isSaving ? <span className="spinner" style={{ width: 14, height: 14 }} /> : '추가'}
              </button>
            </div>
          </div>

          {/* 기존 명문장 목록 */}
          {quotes.length === 0 && loadError ? null : quotes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              {itemType === 'book' ? '아직 기록한 명문장이 없어요' : '아직 기록한 명대사가 없어요'}
            </div>
          ) : (
            <div className="quotes-list">
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                총 {quotes.length}개
              </div>
              {quotes.map((q) => (
                <div key={q.id} className="quote-edit-item">
                  {editingId === q.id ? (
                    <>
                      <textarea
                        className="form-textarea"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={3}
                        style={{ minHeight: 60 }}
                      />
                      <div className="form-row">
                        {itemType === 'book' && (
                          <div className="form-group">
                            <label className="form-label">페이지</label>
                            <input className="form-input" type="number" value={editPage} onChange={(e) => setEditPage(e.target.value)} placeholder="p." min={1} />
                          </div>
                        )}
                        {(itemType === 'drama' || itemType === 'documentary') && (
                          <div className="form-group">
                            <label className="form-label">에피소드</label>
                            <input className="form-input" type="number" value={editEpisode} onChange={(e) => setEditEpisode(e.target.value)} placeholder="화" min={1} />
                          </div>
                        )}
                        <div className="form-group">
                          <label className="form-label">메모</label>
                          <input className="form-input" value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="메모..." />
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <button className="btn-text" onClick={() => setEditingId(null)}>취소</button>
                        <button className="btn-primary" style={{ height: 30, fontSize: 12, padding: '0 12px' }} onClick={() => handleSaveEdit(q.id)} disabled={isSaving || !editText.trim()}>{isSaving ? '저장 중...' : '저장'}</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="quote-edit-row">
                        <div style={{ flex: 1 }}>
                          <div className="quote-edit-text">"{q.text}"</div>
                          {(q.page_number || q.episode_number || q.note) && (
                            <div className="quote-edit-meta" style={{ marginTop: 6 }}>
                              {q.page_number ? <span style={{ fontWeight: 600 }}>p.{q.page_number}</span> : null}
                              {q.episode_number ? <span style={{ fontWeight: 600 }}>{q.episode_number}화</span> : null}
                              {(q.page_number || q.episode_number) && q.note ? ' · ' : ''}
                              {q.note ? <span style={{ fontStyle: 'italic' }}>{q.note}</span> : null}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          {canShowShare() && item && (
                            <button className="btn-text" onClick={() => { void shareText({ title: item.title, text: formatShareText(item, q) }) }} aria-label="공유" title="공유">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
                                <polyline points="16 6 12 2 8 6" />
                                <line x1="12" y1="2" x2="12" y2="15" />
                              </svg>
                            </button>
                          )}
                          <button className="btn-text" onClick={() => startEdit(q)} aria-label="고치기" title="고치기">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>
                          <button className="btn-text danger" onClick={() => handleDelete(q.id)} aria-label="삭제" title="삭제">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6l-1 14H6L5 6" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" style={{ width: 80 }} onClick={closeQuotesModal}>닫기</button>
        </div>
      </div>
    </div>
  )
}
