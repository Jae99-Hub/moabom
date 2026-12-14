import React, { lazy, Suspense, useEffect, useState } from 'react'
import { useStorePick } from './store/useStore'
import { useAnthology } from './store/useAnthology'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import FilterBar from './components/FilterBar'
import ItemGrid from './components/ItemGrid'
import DetailModal from './components/DetailModal'
import AddItemModal from './components/AddItemModal'
import QuotesModal from './components/QuotesModal'
import SettingsModal from './components/SettingsModal'
import SelectionBar from './components/SelectionBar'
import { ErrorBoundary } from './components/ErrorBoundary'
import UpdaterToast from './components/UpdaterToast'
import SyncConflictModal from './components/SyncConflictModal'
import StatsModal from './components/StatsModal'
import TrashModal from './components/TrashModal'
import OnboardingTour from './components/OnboardingTour'
import DialogHost from './components/DialogHost'
import ShopShell from './components/shop/ShopShell'
import TypePicker from './components/TypePicker'
import { useLook } from './utils/look'
import { hasChosenTypes } from './utils/visibleTypes'

// 작품집은 '작품집 사용'이 켜져 있을 때만 (기본 켜짐) — 끈 사람은 화면 코드를 불러오지도 않는다
const AnthologyScreen = lazy(() => import('./components/anthology/AnthologyScreen'))
const AddToAnthologyModal = lazy(() => import('./components/anthology/AddToAnthologyModal'))

// 이 페이지에서 첫 불러오기가 끝난 적이 있는지 — 안내 화면은 맨 처음 불러오기가 실패했을 때만
let firstLoadSettled = false

export default function App() {
  const { fetchAll, theme, openTour } = useStorePick('fetchAll', 'theme', 'openTour')
  const anthologyOn = useAnthology((s) => s.enabled)
  const showAnthology = useAnthology((s) => s.enabled && s.view !== 'library')
  // 새 화면(시안 I)이 기본. 설정에서 '예전 화면'을 고른 사람만 예전 틀
  const shop = useLook() === 'bookshop'

  // 테마는 변경될 때마다 즉시 반영
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // 작품집을 켠 사람은 화면 코드를 미리 받아 둔다 — 처음 열 때 빈 화면이 잠깐 비치지 않게
  useEffect(() => {
    if (anthologyOn) void import('./components/anthology/AnthologyScreen').catch(() => { /* 열 때 다시 시도 */ })
  }, [anthologyOn])

  // 앱 마운트 시 데이터 로드
  useEffect(() => {
    const isFirst = !firstLoadSettled
    firstLoadSettled = true
    fetchAll().then(() => {
      if (isFirst) window.dispatchEvent(new CustomEvent('moabom:first-loaded'))
    }).catch((e) => {
      console.error('첫 불러오기 실패:', e)
      // 웹·앱은 이 신호로 서버 멈춤/인터넷 끊김 안내를 띄운다 (데스크톱은 듣는 곳이 없음)
      if (isFirst) window.dispatchEvent(new CustomEvent('moabom:load-failed', { detail: e }))
    })
    // 작품집: 켠 사람만 불러온다. App은 계정이 바뀔 때마다 새로 그려지므로 그 계정의 작품집으로 처음부터
    void useAnthology.getState().load({ fresh: true })
  }, [])

  // 앱에서 처음 열면 갈래부터 고른다 — 투어는 '시작하기'를 누른 뒤에 (웹·데스크톱은 늘 고른 것으로 본다)
  const [typesChosen, setTypesChosen] = useState(hasChosenTypes)

  // 첫 실행 시 사용법 투어 자동 시작 (레이아웃 안정화 후)
  useEffect(() => {
    if (!typesChosen) return
    let done = true
    try { done = localStorage.getItem('onboarding_done') === '1' } catch { /* ignore */ }
    if (done) return
    const t = setTimeout(() => openTour(), 600)
    return () => clearTimeout(t)
  }, [typesChosen])

  return (
    <ErrorBoundary>
      {!typesChosen ? (
        // 갈래를 고르는 동안에는 뒤의 화면을 그리지 않는다 (Tab으로 빠져나가지 않게). 불러오기(fetchAll)는 위에서 이미 시작했다
        <div className={`app${shop ? ' shop-app' : ''}`}>
          <TypePicker onDone={() => setTypesChosen(true)} />
          <DialogHost />
        </div>
      ) : (
      <div className={`app${shop ? ' shop-app' : ''}`}>
        {shop ? <ShopShell /> : <>
        <Header />
        <div className="app-body">
          <Sidebar />
          <div className="content-wrapper">
            <div className="main-content">
              {showAnthology ? (
                <Suspense fallback={null}><AnthologyScreen /></Suspense>
              ) : (
                <>
                  <FilterBar />
                  <ItemGrid />
                  <SelectionBar />
                </>
              )}
            </div>
          </div>
        </div>
        </>}
        <DetailModal />
        <AddItemModal />
        <QuotesModal />
        {anthologyOn && <Suspense fallback={null}><AddToAnthologyModal /></Suspense>}
        <SettingsModal />
        <UpdaterToast />
        <SyncConflictModal />
        <StatsModal />
        <TrashModal />
        <OnboardingTour />
        <DialogHost />
      </div>
      )}
    </ErrorBoundary>
  )
}
