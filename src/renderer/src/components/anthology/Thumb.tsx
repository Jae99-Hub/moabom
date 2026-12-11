import React, { useEffect, useState } from 'react'
import type { ItemType } from '../../types'
import { coverSrc } from '../../utils/cover'
import { TYPE_TEXT_COLOR } from '../../constants/itemMeta'

/** 작은 표지 — 그림이 없거나 못 불러오면 종류 아이콘으로 (작품집은 표지 그림 없이도 완성된다) */
export default function Thumb({ cover, type }: { cover: string | null | undefined; type: ItemType }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [cover])
  const src = coverSrc(cover, 'small')
  if (src && !failed) return <img className="ab-thumb" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
  return (
    <span className="ab-thumb blank" style={{ color: TYPE_TEXT_COLOR[type] }} aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        {type === 'book' ? (
          <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>
        ) : type === 'drama' ? (
          <><rect x="2" y="7" width="20" height="15" rx="2" ry="2" /><polyline points="17 2 12 7 7 2" /></>
        ) : (
          <><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" /><line x1="7" y1="2" x2="7" y2="22" /><line x1="17" y1="2" x2="17" y2="22" /><line x1="2" y1="12" x2="22" y2="12" /></>
        )}
      </svg>
    </span>
  )
}
