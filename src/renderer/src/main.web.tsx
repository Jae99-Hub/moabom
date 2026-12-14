import React from 'react'
import ReactDOM from 'react-dom/client'
import * as Sentry from '@sentry/react'
import App from './App'
import './styles/index.css'
import { setupWebApi } from './api/webApi'
import { supabase, isSupabaseConfigured, storedUserId } from './api/supabaseClient'
import AuthScreen from './components/AuthScreen'
import DialogHost from './components/DialogHost'
import CenterScreen from './components/CenterScreen'
import ServerDownScreen from './components/ServerDownScreen'
import { checkOutage } from './utils/outage'
import { useStore } from './store/useStore'
import { confirmDialog, showToast } from './store/dialogs'
import { applySavedLook, applySavedPalette } from './utils/look'
import { kvInit, kvFlush } from './utils/kv'
import { isNativeApp, nativePlatform } from './utils/platform'
import { kvGet, kvSet } from './utils/kv'
import { installNativeAuthListener, shouldShowAppleHint, APPLE_HINT_TEXT, APPLE_HINT_KEY } from './native/nativeAuth'
import { installNativeShell } from './native/nativeShell'

// 화면 오류만 보고 (성능 추적·화면 녹화 없음, 개발 중엔 보내지 않음).
// 주소의 검색어·로그인 코드·계정 id는 지우고 보낸다.
const scrubUrl = (u?: string): string | undefined => u?.replace(/\?.*$/, '')
Sentry.init({
  dsn: 'https://c1a6f0fc7eaa862efb711e724e94e3d6@o4511405192052736.ingest.us.sentry.io/4511405197295616',
  environment: nativePlatform(), // 'ios'·'android'(앱) / 'web' — 앱 오류를 따로 볼 수 있게
  enabled: import.meta.env.PROD,
  tracesSampleRate: 0,
  sendDefaultPii: false,
  beforeBreadcrumb(crumb) {
    if (crumb.category === 'console') return null // 오류 안에 기록 내용이 들어 있을 수 있음
    if (crumb.data?.url) crumb.data.url = scrubUrl(String(crumb.data.url))
    if (crumb.data?.to) crumb.data.to = scrubUrl(String(crumb.data.to))
    if (crumb.data?.from) crumb.data.from = scrubUrl(String(crumb.data.from))
    return crumb
  },
  beforeSend(event) {
    if (event.request?.url) event.request.url = scrubUrl(event.request.url)
    if (event.request) delete event.request.query_string
    return event
  },
})

// 저장해 둔 테마를 그리기 전에 적용 (밝은 테마인데 어두운 화면이 잠깐 비치던 것)
try {
  document.documentElement.setAttribute('data-theme', localStorage.getItem('theme') || 'light')
} catch { document.documentElement.setAttribute('data-theme', 'light') }

const rootEl = document.getElementById('root') ?? document.body
// 화면 모양(새 화면 / 예전 화면)을 그리기 전에 붙인다 — 로그인 화면도 같은 색으로
applySavedLook()
applySavedPalette()
const root = ReactDOM.createRoot(rootEl)

const LoadingScreen = () => <CenterScreen><p style={{ fontSize: 14, opacity: 0.6, margin: 0 }}>불러오는 중...</p></CenterScreen>

function ErrorScreen({ message }: { message: string }) {
  return (
    <CenterScreen>
      <p style={{ fontSize: 14, color: 'var(--danger)', margin: 0 }}>화면을 열지 못했어요</p>
      <p style={{ fontSize: 12, opacity: 0.6, margin: 0, maxWidth: 480, wordBreak: 'break-all' }}>{message}</p>
      <button className="btn-primary" onClick={() => window.location.reload()}>다시 시도</button>
    </CenterScreen>
  )
}

// ── 서버가 멈췄을 때 / 인터넷이 끊겼을 때 ─────────────────────────
let outageReported = false
/** 연결 실패의 원인을 가려 안내 화면을 띄운다. 연결 문제가 아니면 false (아무것도 바꾸지 않음) */
async function showOutageIfAny(): Promise<boolean> {
  const kind = await checkOutage()
  if (kind === 'ok') return false
  if (kind === 'server-down' && !outageReported) {
    outageReported = true
    Sentry.captureMessage('supabase-unreachable')
  }
  shownUid = undefined
  root.render(
    <ServerDownScreen
      kind={kind}
      onRetry={() => window.location.reload()}
      onContinueAnonymous={() => { setAnonMode(true); renderApp(null) }}
    />,
  )
  return true
}

let loadFailedHandled = false
// 첫 목록 불러오기가 실패하면 App이 알려 준다 (App.tsx). 한 번만 원인을 살핀다
window.addEventListener('moabom:load-failed', () => {
  if (loadFailedHandled) return
  loadFailedHandled = true
  // 쓰던 화면(열린 창·불러온 기록)이 있으면 지우지 않는다
  if (useStore.getState().itemList.length > 0 || document.querySelector('[role="dialog"]')) return
  void showOutageIfAny()
})

// ── 로그인 없이 쓰기 (이 브라우저에 저장) ──────────────────────────
const ANON_KEY = 'moabom_anon_mode'
const isAnonMode = () => { try { return localStorage.getItem(ANON_KEY) === '1' } catch { return false } }
const setAnonMode = (v: boolean) => { try { if (v) localStorage.setItem(ANON_KEY, '1'); else localStorage.removeItem(ANON_KEY) } catch { /* ignore */ } }

let shownUid: string | null | undefined // 지금 화면의 계정 (null = 로그인 없이, undefined = 로그인 화면)

const renderAuth = () => {
  shownUid = undefined
  root.render(<><AuthScreen onContinueAnonymous={() => { setAnonMode(true); renderApp(null) }} /><DialogHost /></>)
}

function renderApp(uid: string | null): void {
  if (shownUid === uid) return
  shownUid = uid
  // 계정이 바뀌면 App을 새로 그리고 목록을 비운 채 시작 — 이전 계정의 기록이 잠깐이라도 보이지 않게
  useStore.setState({ itemList: [], selectedId: null, checkedItems: [], selectionMode: false })
  root.render(<React.StrictMode><App key={uid ?? 'local'} /></React.StrictMode>)
  if (uid) void offerAnonImport()
  else remindAnonStorage()
}

/** 로그인 없이 쓰는 중이라는 것을 이 창에서 한 번 알려 줌 */
function remindAnonStorage(): void {
  try {
    if (sessionStorage.getItem('moabom_anon_notice')) return
    sessionStorage.setItem('moabom_anon_notice', '1')
  } catch { /* ignore */ }
  const where = isNativeApp() ? '이 휴대폰' : '이 브라우저'
  setTimeout(() => showToast(`로그인 없이 쓴 기록은 ${where}에만 저장돼요`, {
    text: '로그인', onClick: () => useStore.getState().openSettings(),
  }, 10000), 1500)
}

/** 로그인했는데 이 브라우저에 로그인 없이 쓴 기록이 있으면 계정으로 옮길지 물어봄 (예전엔 로그인하면 안 보이게 됐음) */
async function offerAnonImport(): Promise<void> {
  try {
    const info = await window.api.items.scopeInfo()
    if (!info.anon) return
    const ok = await confirmDialog({
      title: `로그인 없이 쓴 기록 ${info.anon}개가 있어요`,
      message: `${isNativeApp() ? '이 휴대폰' : '이 브라우저'}에만 저장된 기록이에요. 지금 계정으로 옮길까요? 옮기면 다른 기기에서도 볼 수 있어요.`,
      confirmText: '계정으로 옮기기',
      cancelText: '나중에',
    })
    if (!ok) return
    const { imported, failed } = await window.api.items.importOtherScope('anon')
    await useStore.getState().fetchAll()
    showToast(failed
      ? `${imported}개를 옮겼어요. ${failed}개는 옮기지 못해 ${isNativeApp() ? '이 휴대폰' : '이 브라우저'}에 남겨 뒀어요 (설정 > 데이터에서 다시 시도).`
      : `${imported}개를 옮겼어요.`)
  } catch {
    showToast('기록을 옮기지 못했어요. 설정 > 데이터에서 다시 시도해 주세요.')
  }
}

async function bootstrap() {
  root.render(<LoadingScreen />)

  if (!isSupabaseConfigured) {
    root.render(<ErrorScreen message="서버 연결 설정(VITE_SUPABASE_URL·VITE_SUPABASE_ANON_KEY)이 빠졌어요." />)
    return
  }

  try {
    await kvInit() // 앱에서 기기 파일의 비로그인 기록을 메모리로 올린다 (웹은 할 일 없음)
    await setupWebApi()

    // 만료된 로그인을 연결 문제로 갱신하지 못했으면 저장된 계정으로 연다 (요청이 실패하면 그 오류를 보여 줌)
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error && await showOutageIfAny()) return
    const uid = session?.user.id ?? (error ? storedUserId() : null)
    if (uid) {
      setAnonMode(false)
      renderApp(uid)
    } else if (isAnonMode()) {
      renderApp(null)
    } else {
      renderAuth()
    }

    supabase.auth.onAuthStateChange((event, s) => {
      // 콜백 안에서 바로 supabase를 부르면 교착될 수 있어 다음 틱에 (supabase 권장)
      setTimeout(() => {
        if (event === 'SIGNED_IN' && s) {
          setAnonMode(false)
          renderApp(s.user.id)
        } else if (event === 'SIGNED_OUT') {
          // 다른 탭에서 로그아웃 — 이전 계정의 기록이 메모리에 남지 않게 새로 불러옴
          setAnonMode(false)
          // 앱: 묶어 둔 저장(예: 계정으로 옮긴 뒤 지운 비로그인 기록)을 내보낸 뒤 새로고침
          void kvFlush().catch(() => {}).finally(() => window.location.reload())
        }
      }, 0)
    })

    // 다른 기기에서 바꾼 기록도 보이게: 탭으로 돌아올 때 1분 넘게 지났으면 목록을 다시 받음
    let lastFetch = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || shownUid == null || Date.now() - lastFetch < 60_000) return
      lastFetch = Date.now()
      void useStore.getState().fetchAll().catch(() => { /* 오프라인 — 다음에 */ })
    })
  } catch (e) {
    console.error('웹 API 초기화 실패:', e)
    root.render(<ErrorScreen message={e instanceof Error ? e.message : String(e)} />)
  }
}

if (isNativeApp()) {
  installNativeAuthListener()
  installNativeShell()
  // Apple로 처음 들어온 빈 계정이면 Google로 쓰던 기록이 있을 수 있다고 한 번 알려 준다
  window.addEventListener('moabom:first-loaded', () => {
    void supabase?.auth.getSession().then(({ data: { session } }) => {
      if (!shouldShowAppleHint({
        provider: session?.user.app_metadata?.provider,
        itemCount: useStore.getState().itemList.length,
        alreadyShown: kvGet(APPLE_HINT_KEY) === '1',
      })) return
      kvSet(APPLE_HINT_KEY, '1')
      showToast(APPLE_HINT_TEXT, undefined, 10000)
    })
  })
}

bootstrap()

// ── 새 버전 알림 ──────────────────────────────────────────────
// 탭을 열어 둔 채로는 새로 배포해도 예전 화면이 계속 돌았음 (새로고침해야만 바뀜).
// 탭으로 돌아올 때와 30분마다, 배포된 첫 화면이 부르는 스크립트 이름을 지금 것과 비교해 다르면 알려 줌.
// 쓰던 내용이 날아가지 않게 저절로 새로고침하지는 않고, 알림을 넘겼으면 나중에 돌아왔을 때 다시 알려 준다.
const BUILD_SCRIPT_RE = /<script[^>]*type="module"[^>]*src="(\/assets\/[^"]+\.js)"/
const currentBuild = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute('src')
let lastVersionCheck = 0
let newerBuildFound = false

async function checkForNewVersion(): Promise<void> {
  if (!currentBuild || document.hidden || Date.now() - lastVersionCheck < 5 * 60_000) return
  lastVersionCheck = Date.now()
  try {
    if (!newerBuildFound) {
      const res = await fetch('/', { cache: 'no-store' })
      if (!res.ok) return
      const latest = BUILD_SCRIPT_RE.exec(await res.text())?.[1]
      if (!latest || latest === currentBuild) return
      newerBuildFound = true
    }
    showToast('새 버전이 나왔어요', { text: '새로고침', onClick: () => window.location.reload() }, 60_000)
  } catch { /* 오프라인 — 다음에 */ }
}

if (import.meta.env.PROD && !isNativeApp()) {
  document.addEventListener('visibilitychange', () => { void checkForNewVersion() })
  window.addEventListener('focus', () => { void checkForNewVersion() })
  setInterval(() => { void checkForNewVersion() }, 30 * 60_000)
}

// 휴대폰·PC에서 앱처럼 설치하고, 인터넷이 잠깐 끊겨도 화면은 열리게 (배포판에서만)
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* 지원하지 않는 환경은 그냥 웹으로 */ })
  })
}
