import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Item } from '../../types'
import type { Anthology, AnthologyEntry, AnthologyQuote } from '../../types/anthology'
import { useStore } from '../../store/useStore'
import { useAnthology } from '../../store/useAnthology'
import { confirmDialog, showToast } from '../../store/dialogs'
import { TYPE_LABEL, quoteWord } from '../../constants/itemMeta'
import { josa, shortTitle } from '../../utils/korean'
import { dayLabel, displayTitle, findSourceItem, hasContent, quoteSource } from '../../utils/anthology'
import { isNewLook } from '../../utils/look'
import { reportProblem } from '../../utils/report'
import AnthologyPrint, { waitForPrintLayout } from './AnthologyPrint'
import AnthologyPreview, { PreviewMode } from './AnthologyPreview'
import Thumb from './Thumb'

const act = useAnthology.getState

const ArrowIcon = ({ up }: { up?: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    {up ? <polyline points="6 15 12 9 18 15" /> : <polyline points="6 9 12 15 18 9" />}
  </svg>
)
const PlusIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
)

/** 작품집에 싣는 감상 — 다듬거나 뺄 수 있다. 여기서 고쳐도 보관함의 원래 감상은 그대로 */
function ReviewPiece({ entry, original, onChange }: {
  entry: AnthologyEntry
  /** 보관함에 있는 지금의 원래 감상 (작품이 지워졌으면 null) */
  original: string | null
  onChange: (patch: Partial<Pick<AnthologyEntry, 'review' | 'reviewIncluded'>>) => void
}) {
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const editBtnRef = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const label = entry.item_type === 'book' ? '독후감' : '감상평'
  const hasText = !!entry.review.trim()
  const changed = original != null && !!original.trim() && hasText && original.trim() !== entry.review.trim()

  useEffect(() => {
    if (editing) {
      const t = taRef.current
      t?.focus()
      t?.setSelectionRange(t.value.length, t.value.length)
    } else if (wasEditing.current) {
      editBtnRef.current?.focus() // 다듬기를 마치면 눌렀던 자리로
    }
    wasEditing.current = editing
  }, [editing])

  // 글 길이에 맞춰 칸 높이를 늘림 (너무 길면 칸 안에서 스크롤)
  useLayoutEffect(() => {
    const t = taRef.current
    if (!editing || !t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight + 2, 320)}px`
  }, [editing, entry.review])

  if (editing) {
    return (
      <div className="ab-piece">
        <div className="ab-piece-head">
          <label className="ab-piece-label" htmlFor={`ab-review-${entry.id}`}>{label} 다듬기</label>
        </div>
        <textarea
          id={`ab-review-${entry.id}`}
          ref={taRef}
          className="form-textarea"
          value={entry.review}
          onChange={(e) => onChange({ review: e.target.value, reviewIncluded: true })}
          placeholder="이 작품집에 실을 글을 적어 주세요"
        />
        <div className="ab-piece-hint">여기서 고친 글은 이 작품집에만 실려요. 보관함의 원래 감상은 그대로예요.</div>
        <div className="ab-piece-actions">
          {changed && (
            <button className="st-btn small subtle" onClick={() => onChange({ review: original!, reviewIncluded: true })}>원래 감상으로</button>
          )}
          <button
            className="st-btn small primary"
            onClick={() => { if (!entry.review.trim()) onChange({ review: '', reviewIncluded: false }); setEditing(false) }}
          >
            다 됐어요
          </button>
        </div>
      </div>
    )
  }

  if (!hasText) {
    return (
      <div className="ab-piece">
        <div className="ab-piece-head">
          <span className="ab-piece-label">{label} 없음</span>
          <button ref={editBtnRef} className="st-btn small subtle" onClick={() => setEditing(true)}>이 작품집에만 쓰기</button>
        </div>
      </div>
    )
  }

  if (!entry.reviewIncluded) {
    return (
      <div className="ab-piece off">
        <div className="ab-piece-head">
          <span className="ab-piece-label">{label} · 싣지 않음</span>
          <button className="st-btn small" onClick={() => onChange({ reviewIncluded: true })}>다시 넣기</button>
        </div>
        <div className="ab-piece-text clamp">{entry.review}</div>
      </div>
    )
  }

  const long = entry.review.length > 150 || entry.review.split('\n').length > 4
  return (
    <div className="ab-piece">
      <div className="ab-piece-head">
        <span className="ab-piece-label">{label}{changed && <span className="ab-badge">다듬음</span>}</span>
        <button ref={editBtnRef} className="st-btn small" onClick={() => setEditing(true)}>다듬기</button>
        <button className="st-btn small subtle" onClick={() => onChange({ reviewIncluded: false })} aria-label={`${label} 빼기`}>빼기</button>
      </div>
      <div className={`ab-piece-text${long && !open ? ' clamp' : ''}`}>{entry.review}</div>
      {long && (
        <button className="btn-text ab-more" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? '접기' : '더 보기'}</button>
      )}
    </div>
  )
}

function QuotePiece({ quote, word, onToggle }: { quote: AnthologyQuote; word: string; onToggle: () => void }) {
  const src = quoteSource(quote)
  return (
    <div className={`ab-piece${quote.included ? '' : ' off'}`}>
      <div className="ab-piece-head">
        <span className="ab-piece-label">{word}{src && ` · ${src}`}{!quote.included && ' · 싣지 않음'}</span>
        <button className={`st-btn small${quote.included ? ' subtle' : ''}`} onClick={onToggle} aria-label={quote.included ? `이 ${word} 빼기` : `이 ${word} 다시 넣기`}>
          {quote.included ? '빼기' : '다시 넣기'}
        </button>
      </div>
      <div className="ab-piece-text quote clamp">“{quote.text}”</div>
    </div>
  )
}

function EntryCard({ anthologyId, entry, index, count, source, flash, onMove }: {
  anthologyId: string
  entry: AnthologyEntry
  index: number
  count: number
  /** 보관함에 있는 원래 작품 (지워졌으면 없음) */
  source: Item | undefined
  flash: boolean
  onMove: (entry: AnthologyEntry, dir: -1 | 1) => void
}) {
  const sub = [TYPE_LABEL[entry.item_type], entry.creator, dayLabel(entry.date)].filter(Boolean).join(' · ')
  const word = quoteWord(entry.item_type)

  const handleRemove = (): void => {
    const removed = act().removeEntry(anthologyId, entry.id)
    if (!removed) return
    showToast(`'${shortTitle(entry.title, 12)}'${josa(entry.title, '을/를')} 뺐어요 (원본은 그대로)`, {
      text: '되돌리기', onClick: () => act().restoreEntry(anthologyId, removed.entry, removed.index),
    })
  }

  return (
    <li className={`ab-entry${flash ? ' flash' : ''}`} data-card-id={entry.id}>
      <div className="ab-entry-head">
        <span className="ab-entry-no" aria-hidden="true">{index + 1}</span>
        <Thumb cover={source?.cover_path} type={entry.item_type} />
        <div className="ab-entry-titles">
          <div className="ab-entry-title" title={entry.title}>{entry.title}</div>
          <div className="ab-entry-sub">{sub}</div>
          {!hasContent(entry) && <div className="ab-entry-warn">실을 글이 없어서 지면에서는 빠져요</div>}
        </div>
        <div className="ab-move" role="group" aria-label={`${entry.title} 순서`}>
          <button data-move="-1" onClick={() => onMove(entry, -1)} disabled={index === 0} aria-label="위로 옮기기" title="위로"><ArrowIcon up /></button>
          <button data-move="1" onClick={() => onMove(entry, 1)} disabled={index === count - 1} aria-label="아래로 옮기기" title="아래로"><ArrowIcon /></button>
        </div>
      </div>

      <ReviewPiece
        entry={entry}
        original={source ? source.review ?? '' : null}
        onChange={(patch) => act().updateEntry(anthologyId, entry.id, patch)}
      />
      {entry.quotes.map((q) => (
        <QuotePiece
          key={q.id} quote={q} word={word}
          onToggle={() => act().updateQuote(anthologyId, entry.id, q.id, { included: !q.included })}
        />
      ))}

      <div className="ab-entry-foot">
        {source && (
          <button className="btn-text" onClick={() => act().openPicker({ itemId: source.id, anthologyId })}>글 더 담기</button>
        )}
        <div style={{ flex: 1 }} />
        <button className="btn-text danger" onClick={handleRemove}>작품 빼기</button>
      </div>
    </li>
  )
}

export default function AnthologyEditor({ anthology, narrow }: { anthology: Anthology; narrow: boolean }) {
  const saveState = useAnthology((s) => s.saveState)
  const focusEntryId = useAnthology((s) => s.focusEntryId)
  const itemList = useStore((s) => s.itemList)

  const [pane, setPane] = useState<'edit' | 'preview'>(() => useAnthology.getState().startPane)
  // 새 화면: 좁은 화면에서 읽는 동안 조작 줄을 줄인다
  const calmRead = narrow && isNewLook()
  const [solo, setSolo] = useState(false)
  const [mode, setMode] = useState<PreviewMode>(narrow ? 'read' : 'print')
  const modeChosen = useRef(false)
  const [totalPages, setTotalPages] = useState(1)
  const [flashId, setFlashId] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const editRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<{ id: string; dir: -1 | 1 } | null>(null)
  const isNew = useRef(!anthology.title && anthology.entries.length === 0).current

  // 화면 폭이 바뀌면(창을 줄이거나 넓히면) 미리보기 기본 모양도 따라감 — 직접 고른 뒤에는 그대로 둠
  useEffect(() => { if (!modeChosen.current) setMode(narrow ? 'read' : 'print') }, [narrow])

  // 방금 담은 작품: 편집 목록에서도 그 자리로 가서 잠깐 표시
  useEffect(() => {
    if (!focusEntryId) return
    setFlashId(focusEntryId)
    const scroll = setTimeout(() => {
      editRef.current?.querySelector<HTMLElement>(`[data-card-id="${focusEntryId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 80)
    const clear = setTimeout(() => { setFlashId(null); act().clearFocusEntry() }, 2800)
    return () => { clearTimeout(scroll); clearTimeout(clear) }
  }, [focusEntryId])

  // 순서를 바꾼 뒤에도 누르던 버튼에 포커스가 남게 (키보드로 여러 칸 옮길 수 있게)
  useEffect(() => {
    const p = pendingFocus.current
    if (!p) return
    pendingFocus.current = null
    const card = editRef.current?.querySelector<HTMLElement>(`[data-card-id="${p.id}"]`)
    const btn = card?.querySelector<HTMLButtonElement>(`[data-move="${p.dir}"]:not(:disabled)`)
      ?? card?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)')
    btn?.focus()
    card?.scrollIntoView({ block: 'nearest' })
  }, [anthology.entries])

  const handleMove = (entry: AnthologyEntry, dir: -1 | 1): void => {
    const to = anthology.entries.findIndex((e) => e.id === entry.id) + dir
    if (to < 0 || to >= anthology.entries.length) return
    pendingFocus.current = { id: entry.id, dir }
    act().move(anthology.id, entry.id, dir)
    setAnnounce(`'${shortTitle(entry.title)}'${josa(entry.title, '을/를')} ${to + 1}번째로 옮겼어요`)
  }

  const handleDelete = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `'${shortTitle(displayTitle(anthology.title))}' 작품집을 삭제할까요?`,
      message: '이 작품집만 지워져요.\n보관함에 있는 원래 감상·별점·명대사는 그대로 남아요.',
      confirmText: '삭제',
      danger: true,
    })
    if (!ok) return
    const removed = act().remove(anthology.id)
    // 한 권을 통째로 지운 것이라 되돌릴 시간을 넉넉히 준다 (10초)
    if (removed) showToast('작품집을 삭제했어요', { text: '되돌리기', onClick: () => act().restore(removed.anthology, removed.index) }, 10000)
  }

  const addWork = (): void => act().openPicker({ itemId: null, anthologyId: anthology.id })
  // PDF: 인쇄용 지면(A5)을 화면 밖에 그려 두고 → 데스크톱은 파일로 저장, 웹은 브라우저 인쇄 창('PDF로 저장')을 연다
  const [pdfBusy, setPdfBusy] = useState(false)
  const pdfBusyRef = useRef(false)
  const savePdf = async (): Promise<void> => {
    if (pdfBusyRef.current) return
    pdfBusyRef.current = true
    setPdfBusy(true)
    const title = displayTitle(anthology.title)
    try {
      await waitForPrintLayout()
      const toFile = window.api.anthologies.savePdf
      if (toFile) {
        const r = await toFile(title)
        if (r.success) {
          showToast('PDF로 저장했어요', { text: '열기', onClick: () => { void window.api.anthologies.openLastPdf?.() } })
        } else if (!r.canceled) {
          showToast('PDF를 만들지 못했어요. 잠시 뒤 다시 해 주세요.')
          reportProblem('anthology.pdf', r.error ?? 'failed')
        }
      } else {
        // 브라우저: 인쇄 창의 파일 이름은 문서 제목을 따른다
        const before = document.title
        document.title = title
        try { window.print() } finally { document.title = before }
      }
    } catch (e) {
      showToast('PDF를 만들지 못했어요. 잠시 뒤 다시 해 주세요.')
      reportProblem('anthology.pdf', e)
    } finally {
      pdfBusyRef.current = false
      setPdfBusy(false)
    }
  }
  const canPdf = anthology.entries.some(hasContent)
  const pdfLabel = pdfBusy ? 'PDF 만드는 중…' : window.api.anthologies.savePdf ? 'PDF 저장' : 'PDF 저장·인쇄'
  const chooseMode = (m: PreviewMode): void => { modeChosen.current = true; setMode(m) }

  const modeSwitch = (
    <div className="st-segment ab-mode" role="group" aria-label="미리보기 모양">
      <button className={mode === 'read' ? 'active' : ''} aria-pressed={mode === 'read'} onClick={() => chooseMode('read')}>읽기</button>
      <button className={mode === 'print' ? 'active' : ''} aria-pressed={mode === 'print'} onClick={() => chooseMode('print')}>인쇄 모양</button>
    </div>
  )

  return (
    <div className={`ab-editor${solo && !narrow ? ' solo' : ''}`} data-pane={pane} data-mode={mode}>
      {pdfBusy && <AnthologyPrint anthology={anthology} />}
      <div className="ab-topbar">
        <nav className="ab-crumb" aria-label="현재 위치">
          <button className="ab-crumb-back" onClick={() => act().openList()}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
            작품집
          </button>
          {!narrow && (
            <>
              <span className="ab-crumb-sep" aria-hidden="true">/</span>
              <span className="ab-crumb-title">{displayTitle(anthology.title)}</span>
            </>
          )}
        </nav>
        {/* 좁은 화면: 위치·편집/미리보기 전환·저장 상태를 한 줄에 */}
        {narrow && (
          <div className="st-segment ab-switch" role="group" aria-label="보는 화면">
            <button className={pane === 'edit' ? 'active' : ''} aria-pressed={pane === 'edit'} onClick={() => setPane('edit')}>편집</button>
            <button className={pane === 'preview' ? 'active' : ''} aria-pressed={pane === 'preview'} onClick={() => setPane('preview')}>미리보기</button>
          </div>
        )}
        {calmRead && pane === 'preview' ? (
          <button className="st-btn small ab-top-pdf" onClick={() => { void savePdf() }} disabled={!canPdf || pdfBusy} aria-busy={pdfBusy}>{pdfLabel}</button>
        ) : (
          <span className={`ab-save${saveState === 'saving' ? ' saving' : saveState === 'error' ? ' error' : ''}`} role="status">
            {saveState === 'saving' ? '저장 중…' : saveState === 'error' ? '저장하지 못함 · 다시 시도 중' : '저장됨'}
          </span>
        )}
        {!narrow && (
          <button className="st-btn" onClick={() => setSolo((v) => !v)} aria-pressed={solo}>
            {solo ? '편집과 나란히' : '지면만 크게'}
          </button>
        )}
      </div>

      <div className="ab-panes">
        <section className="ab-edit" ref={editRef} aria-label="편집할 내용">
          <div className="form-group">
            <label className="form-label" htmlFor="ab-title">제목</label>
            <input
              id="ab-title"
              className="form-input ab-title-input"
              value={anthology.title}
              onChange={(e) => act().rename(anthology.id, e.target.value)}
              placeholder="예: 엄마와 함께 본 영화"
              maxLength={60}
              autoFocus={isNew}
              autoComplete="off"
            />
          </div>

          <div className="ab-section-head">
            <span>실린 작품 {anthology.entries.length}</span>
            {anthology.entries.length > 1 && <small>화살표로 순서를 바꿔요</small>}
          </div>

          {anthology.entries.length === 0 ? (
            <div className="ab-empty boxed">
              <div className="ab-empty-title">아직 담은 작품이 없어요</div>
              <div className="ab-empty-desc">보관함에 남겨 둔 감상이나 문장을 골라 담아 보세요.</div>
              {!narrow && <button className="btn-primary" onClick={addWork}><PlusIcon />내 기록 고르기</button>}
            </div>
          ) : (
            <>
              <ol className="ab-entries">
                {anthology.entries.map((entry, i) => (
                  <EntryCard
                    key={entry.id}
                    anthologyId={anthology.id}
                    entry={entry}
                    index={i}
                    count={anthology.entries.length}
                    source={findSourceItem(entry, itemList)}
                    flash={flashId === entry.id}
                    onMove={handleMove}
                  />
                ))}
              </ol>
              {!narrow && <button className="ab-add" onClick={addWork}><PlusIcon />작품 추가</button>}
            </>
          )}

          <div className="ab-danger-zone">
            <button className="btn-text danger" onClick={handleDelete}>작품집 삭제</button>
            <span>삭제해도 보관함의 기록은 그대로예요</span>
          </div>
          <div className="ab-sr" aria-live="polite">{announce}</div>
        </section>

        <section className="ab-preview" aria-label="미리보기">
          {narrow ? (
            // 좁은 화면에서는 줄을 더 쌓지 않는다 — 모양 고르기는 아래 버튼 줄로, 쪽수는 작은 표시로
            mode === 'print' && <span className="ab-pages-chip">A5 · 모두 {totalPages}쪽</span>
          ) : (
            <div className="ab-preview-bar">
              <span className="ab-preview-label">미리보기</span>
              {modeSwitch}
              {mode === 'print' && <span className="ab-preview-pages">A5 · 모두 {totalPages}쪽</span>}
              <div style={{ flex: 1 }} />
              <button className="btn-primary" onClick={() => { void savePdf() }} disabled={!canPdf || pdfBusy} aria-busy={pdfBusy}>{pdfLabel}</button>
            </div>
          )}
          <AnthologyPreview
            anthology={anthology} mode={mode} focusEntryId={focusEntryId} onTotalPages={setTotalPages}
            end={calmRead ? (
              <div className="ab-read-end">
                <button className="btn-text" onClick={() => chooseMode(mode === 'read' ? 'print' : 'read')}>
                  {mode === 'read' ? '인쇄 모양으로 보기' : '읽기 화면으로 보기'}
                </button>
                <button className="btn-primary" onClick={() => { void savePdf() }} disabled={pdfBusy} aria-busy={pdfBusy}>{pdfLabel}</button>
              </div>
            ) : undefined}
          />
        </section>
      </div>

      {narrow && !(calmRead && pane === 'preview') && (
        <div className="ab-bottom">
          {pane === 'edit' ? (
            <button className="btn-primary" onClick={addWork}><PlusIcon />{anthology.entries.length === 0 ? '내 기록 고르기' : '작품 추가'}</button>
          ) : (
            <>
              {modeSwitch}
              <button className="btn-primary" onClick={() => { void savePdf() }} disabled={!canPdf || pdfBusy} aria-busy={pdfBusy}>{pdfLabel}</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
