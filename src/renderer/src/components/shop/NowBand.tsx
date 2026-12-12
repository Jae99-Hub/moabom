// 첫 화면 맨 위의 '진행 중' 띠.
// 한 편이면 큰 띠 하나. 여러 편이면 같은 띠를 한 편씩 옆으로 넘겨 본다(양옆 화살표, 휴대폰은 손으로 밀기도).
// 오른쪽 위 'N편 모두 보기'는 진행 중인 작품만 모아 보여 준다.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, useStorePick } from '../../store/useStore'
import { showToast } from '../../store/dialogs'
import type { Item } from '../../types'
import { statusLabel } from '../../constants/itemMeta'
import { statusPatch } from '../../utils/itemRules'
import { shortTitle, josa } from '../../utils/korean'
import { Bar, Cover, Icon, creatorOf, didWord, progressOf } from './parts'
import { lastQuote, useItemQuotes } from './useItemQuotes'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function Slide({ item, quotes }: { item: Item; quotes: ReturnType<typeof useItemQuotes> }) {
  const { openAddModal, updateItem, selectItem, openQuotesModal } =
    useStorePick('openAddModal', 'updateItem', 'selectItem', 'openQuotesModal')
  const p = progressOf(item)
  const did = didWord(item.item_type)
  const q = lastQuote(quotes, item.id)
  const by = creatorOf(item)
  const where = p ? `${p.cur}쪽까지 ${did} (전체 ${p.total}쪽)` : statusLabel('reading', item.item_type)

  const finish = async () => {
    const before = { status: item.status, read_date: item.read_date, current_page: item.current_page }
    await updateItem(item.id, statusPatch(item, 'done'))
    showToast(`'${shortTitle(item.title)}'${josa(item.title, '을/를')} 다 ${item.item_type === 'book' ? '읽은' : '본'} 것으로 옮겼어요`, {
      text: '되돌리기', onClick: () => { void useStore.getState().updateItem(item.id, before) },
    })
  }

  return (
    <>
      <button type="button" className="now-cover" onClick={() => selectItem(item.id)} aria-label={`${item.title} 자세히 보기`}>
        <Cover item={item} />
      </button>
      <div className="now-text">
        <h3 className="now-t">{item.title}</h3>
        <p className="now-by">{[by, where].filter(Boolean).join(' · ')}</p>
        <Bar item={item} />
        <div className="now-acts">
          <button type="button" className="shop-pill" onClick={() => openAddModal(item)}><Icon name="pen" size={16} />이어서 기록</button>
          <button type="button" className="shop-pill ghost" onClick={() => { void finish() }}>다 {did}</button>
        </div>
      </div>
      {q ? (
        <blockquote className="now-said">
          <p>“{q.text}”</p>
          <cite>{q.page_number ? `${q.page_number}쪽에서 ` : q.episode_number ? `${q.episode_number}화에서 ` : ''}적어 둔 문장</cite>
        </blockquote>
      ) : (
        <div className="now-said empty">
          <p>마음에 든 문장을 적어 두면 여기에 보여요.</p>
          <button type="button" className="shop-txb" onClick={() => { selectItem(item.id); openQuotesModal() }}>문장 적기<Icon name="chev" size={14} /></button>
        </div>
      )}
    </>
  )
}

export default function NowBand() {
  const { itemList, setFilter } = useStorePick('itemList', 'setFilter')
  // 가장 최근에 손댄 작품부터
  const readings = useMemo(
    () => itemList.filter((i) => i.status === 'reading').sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0)),
    [itemList],
  )
  const quotes = useItemQuotes(readings.map((r) => r.id))
  const track = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const n = readings.length
  const at = Math.min(idx, Math.max(0, n - 1))

  // 띠를 손으로 밀었을 때도 몇 번째인지 따라간다
  useEffect(() => {
    const tr = track.current
    if (!tr) return
    const onScroll = () => setIdx(Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)))
    tr.addEventListener('scroll', onScroll, { passive: true })
    return () => tr.removeEventListener('scroll', onScroll)
  }, [n])

  if (n === 0) return null
  const go = (to: number) => {
    const tr = track.current
    if (!tr) return
    setIdx(to) // 번호와 화살표는 누르자마자 바꾼다 (띠가 미끄러지는 동안 기다리지 않게)
    tr.scrollTo({ left: to * tr.clientWidth, behavior: reduced() ? 'auto' : 'smooth' })
  }
  const showAll = () => { setFilter('type', 'all'); setFilter('genre', 'all'); setFilter('status', 'reading') }

  if (n === 1) {
    return (
      <section className="now" aria-label="진행 중인 작품">
        <div className="now-slide"><Slide item={readings[0]} quotes={quotes} /></div>
      </section>
    )
  }

  return (
    <section className="now multi" aria-label="진행 중인 작품">
      <div className="now-h">
        <h2>진행 중<small>{at + 1} / {n}</small></h2>
        <button type="button" className="shop-txb" onClick={showAll}>{n}편 모두 보기<Icon name="chev" size={14} /></button>
      </div>
      <div className="now-track" ref={track}>
        {readings.map((r, i) => (
          <div key={r.id} className="now-slide" role="group" aria-label={`${n}편 가운데 ${i + 1}번째`}>
            <Slide item={r} quotes={quotes} />
          </div>
        ))}
      </div>
      <button type="button" className="now-nav prev" onClick={() => go(at - 1)} disabled={at === 0} aria-label="앞의 작품"><Icon name="chev" size={20} /></button>
      <button type="button" className="now-nav next" onClick={() => go(at + 1)} disabled={at === n - 1} aria-label="다음 작품"><Icon name="chev" size={20} /></button>
      <div className="now-dots" aria-hidden="true">{readings.map((r, i) => <i key={r.id} className={i === at ? 'on' : undefined} />)}</div>
    </section>
  )
}
