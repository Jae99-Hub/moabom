import React from 'react'
import CenterScreen from './CenterScreen'

const COPY = {
  'server-down': { title: '서버가 잠시 멈췄어요', body: '기록은 안전해요. 잠시 뒤 다시 시도해 주세요.' },
  offline: { title: '인터넷에 연결되지 않았어요', body: '연결을 확인하고 다시 시도해 주세요.' },
} as const

export default function ServerDownScreen({ kind, onRetry, onContinueAnonymous }: {
  kind: 'server-down' | 'offline'
  onRetry: () => void
  onContinueAnonymous: () => void
}) {
  const c = COPY[kind]
  return (
    <CenterScreen>
      <p role="alert" style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{c.title}</p>
      <p style={{ fontSize: 13, opacity: 0.7, margin: 0, maxWidth: 360 }}>{c.body}</p>
      <div className="center-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
        <button className="btn-primary" onClick={onRetry}>다시 시도</button>
        <button className="btn-secondary" onClick={onContinueAnonymous}>로그인 없이 쓰기</button>
      </div>
    </CenterScreen>
  )
}
