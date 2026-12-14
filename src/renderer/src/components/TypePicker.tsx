import React, { useRef, useState } from 'react'
import type { ItemType } from '../types'
import { TYPE_LABEL } from '../constants/itemMeta'
import { ALL_TYPES, setVisibleTypes } from '../utils/visibleTypes'
import { toggleType } from '../utils/typePicker'
import { showToast } from '../store/dialogs'
import { Icon } from './shop/parts'
import { useFocusTrap } from '../hooks/useFocusTrap'
import '../styles/typepicker.css'

/** 갈래 네 칸 — 첫 화면과 설정이 같이 쓴다. 고른 칸은 테두리·바탕·체크 표시로 드러난다 */
export function TypeCards({ value, onToggle, label }: { value: ItemType[]; onToggle: (t: ItemType) => void; label: string }) {
  return (
    <div className="tp-grid" role="group" aria-label={label}>
      {ALL_TYPES.map((t) => {
        const on = value.includes(t)
        return (
          <button key={t} type="button" className={`tp-card${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onToggle(t)}>
            <span className="tp-check" aria-hidden="true">{on && <Icon name="check" size={14} />}</span>
            <Icon name={t} size={28} />
            <span className="tp-name">{TYPE_LABEL[t]}</span>
          </button>
        )
      })}
    </div>
  )
}

/** 설정 > 앱 > 보이는 갈래 — 누르면 바로 저장. 마지막 하나는 끌 수 없다 */
export function TypeChips({ value }: { value: ItemType[] }) {
  const onToggle = (t: ItemType) => {
    const { next, blocked } = toggleType(value, t)
    if (blocked) { showToast('하나는 켜 두어야 해요'); return }
    setVisibleTypes(next)
  }
  return (
    <div className="tp-chips" role="group" aria-label="보이는 갈래">
      {ALL_TYPES.map((t) => {
        const on = value.includes(t)
        return (
          <button key={t} type="button" className={`tp-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onToggle(t)}>
            {on && <Icon name="check" size={13} />}
            {TYPE_LABEL[t]}
          </button>
        )
      })}
    </div>
  )
}

/** 앱을 처음 열었을 때 전체 화면. 처음엔 아무것도 고르지 않은 상태 */
export default function TypePicker({ onDone }: { onDone: () => void }) {
  const [picked, setPicked] = useState<ItemType[]>([])
  const rootRef = useRef<HTMLDivElement>(null)
  useFocusTrap(rootRef, true, false)
  const onToggle = (t: ItemType) => {
    // 이 화면에서는 하나도 안 고른 상태가 맞다 — 마지막 하나도 끌 수 있다
    setPicked((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : toggleType(cur, t).next))
  }
  const start = () => {
    if (picked.length === 0) return
    setVisibleTypes(picked)
    onDone()
  }
  return (
    <div ref={rootRef} tabIndex={-1} data-no-escape className="tp-screen" role="dialog" aria-modal="true" aria-labelledby="tp-title">
      <div className="tp-inner">
        <h1 id="tp-title" className="tp-title">무엇을 기록할까요?</h1>
        <p className="tp-sub">나중에 설정에서 바꿀 수 있어요</p>
        <TypeCards value={picked} onToggle={onToggle} label="기록할 종류" />
      </div>
      <div className="tp-foot">
        <button type="button" className="tp-start" disabled={picked.length === 0} onClick={start}>시작하기</button>
      </div>
    </div>
  )
}
