import { useRef, useState } from 'react'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { DELETE_CONFIRM_WORD as CONFIRM_WORD, isDeleteConfirmed, isDeleteCancelled } from '../api/account'
import { isNativeApp } from '../utils/platform'

/** 계정 삭제 두 번 확인. onDelete가 throw하면 문구를 알리고(onError) 창은 그대로 둔다 */
export default function DeleteAccountDialog({ onClose, onDelete, onError }: {
  onClose: () => void
  onDelete: () => Promise<void>
  onError: (message: string) => void
}) {
  const [step, setStep] = useState<1 | 2>(1)
  const [typed, setTyped] = useState('')
  const [working, setWorking] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  useFocusTrap(ref, true)
  useEscapeKey(() => { if (!working) onClose() }, true, 2)

  const run = async (): Promise<void> => {
    if (inFlight.current || working || !isDeleteConfirmed(typed)) return
    inFlight.current = true
    setWorking(true)
    try {
      await onDelete()
    } catch (e) {
      // Apple 창을 직접 닫은 것은 알리지 않는다 (아무것도 지우지 않았음)
      if (!isDeleteCancelled(e)) onError(e instanceof Error && e.message ? e.message : '계정을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.')
      inFlight.current = false
      setWorking(false)
    }
  }

  return (
    <div className="dialog-overlay" onClick={(e) => e.target === e.currentTarget && !working && onClose()}>
      <div className="dialog" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="del-acct-title">
        <div className="dialog-title" id="del-acct-title">계정을 삭제할까요?</div>
        <div className="dialog-message">
          이 계정의 모든 기록·명대사·작품집·휴지통이 클라우드에서 영구히 지워져요. 되돌릴 수 없어요. PC 앱에 남은 기록은 그 PC에서 따로 지워야 해요. {isNativeApp() ? '이 휴대폰' : '이 브라우저'}에서 로그인 없이 쓴 기록도 함께 지워져요.
        </div>
        {step === 2 && (
          <label className="dialog-message" style={{ display: 'block', marginTop: 14 }}>
            확인을 위해 <b>{CONFIRM_WORD}</b>를 입력해 주세요
            <input
              className="form-input"
              style={{ marginTop: 6 }}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void run() }}
              disabled={working}
              autoFocus
              autoComplete="off"
              aria-label={`${CONFIRM_WORD}를 입력`}
            />
          </label>
        )}
        <div className="dialog-actions">
          <button className="btn-secondary dialog-btn" onClick={onClose} disabled={working}>취소</button>
          {step === 1 ? (
            <button className="btn-danger-solid dialog-btn" onClick={() => setStep(2)}>계속</button>
          ) : (
            <button
              className="btn-danger-solid dialog-btn"
              onClick={() => { void run() }}
              disabled={!isDeleteConfirmed(typed) || working}
              aria-busy={working}
            >
              {working ? '지우는 중…' : '계정 삭제'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
