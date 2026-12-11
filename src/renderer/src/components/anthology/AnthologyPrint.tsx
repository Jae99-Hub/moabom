import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { Anthology } from '../../types/anthology'
import { hasContent } from '../../utils/anthology'
import { PrintPages } from './AnthologyPreview'

// PDF로 내보낼 지면 — 미리보기의 '인쇄 모양'과 같은 쪽 나눔을 실제 A5 크기로 그린다.
// 화면에서는 보이지 않는 곳(화면 밖)에 두고, 인쇄할 때만(@media print) 이것만 종이에 나온다 (styles/anthology.css).

/** 한 줄 높이(px). 쪽 높이 31.5줄이 A5 높이(210mm)보다 아주 조금 작게 — 반올림으로 빈 쪽이 끼지 않게 */
export const PRINT_L = (209.5 / 25.4) * 96 / 31.5

const noop = (): void => {}

export default function AnthologyPrint({ anthology }: { anthology: Anthology }) {
  const entries = anthology.entries.filter(hasContent)
  useEffect(() => {
    document.documentElement.classList.add('ab-printing')
    return () => document.documentElement.classList.remove('ab-printing')
  }, [])
  return createPortal(
    <div className="ab-print-root" aria-hidden="true">
      <PrintPages anthology={anthology} entries={entries} L={PRINT_L} onTotal={noop} />
    </div>,
    document.body
  )
}

/** 인쇄용 지면이 자리를 잡을 때까지 기다린다 (글꼴을 받고, 쪽 수를 다시 센 뒤) */
export async function waitForPrintLayout(): Promise<void> {
  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
  await frame()
  try { await document.fonts?.ready } catch { /* ignore */ }
  for (let i = 0; i < 4; i++) await frame()
}
