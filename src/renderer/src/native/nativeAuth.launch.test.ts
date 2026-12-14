import { describe, it, expect, vi, beforeEach } from 'vitest'

// 앱 시작 주소로 돌아온 로그인 — 가짜 Supabase로 돌린다 (실제 서버에 닿지 않음)
const sb = vi.hoisted(() => ({ exchangeError: null as null | { message: string }, session: null as unknown }))

vi.mock('../store/dialogs', () => ({ showToast: vi.fn() }))
vi.mock('../api/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      exchangeCodeForSession: async () => ({ error: sb.exchangeError }),
      getSession: async () => ({ data: { session: sb.session } }),
    },
  },
}))

import { showToast } from '../store/dialogs'
import { handleAuthUrl } from './nativeAuth'

const close = async (): Promise<void> => {}
let n = 0
const url = (): string => `moabom://auth-callback?code=c${++n}` // 같은 코드는 한 번만 처리하므로 매번 새 코드

beforeEach(() => { vi.clearAllMocks(); sb.exchangeError = { message: 'invalid flow state' }; sb.session = null })

describe('handleAuthUrl', () => {
  it('되살린 앱의 예전 시작 주소: 이미 로그인돼 있으면 실패 알림을 띄우지 않는다', async () => {
    sb.session = { user: { id: 'u1' } }
    await handleAuthUrl(url(), close, true)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('시작 주소인데 로그인돼 있지 않으면 실패를 알린다', async () => {
    await handleAuthUrl(url(), close, true)
    expect(showToast).toHaveBeenCalledWith('로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요. (invalid flow state)')
  })

  it('앱 열림 알림으로 온 주소는 로그인돼 있어도 실패를 알린다 (지금 막 시도한 로그인)', async () => {
    sb.session = { user: { id: 'u1' } }
    await handleAuthUrl(url(), close)
    expect(showToast).toHaveBeenCalledTimes(1)
  })

  it('바꾸기에 성공하면 아무 알림도 없다', async () => {
    sb.exchangeError = null
    await handleAuthUrl(url(), close, true)
    expect(showToast).not.toHaveBeenCalled()
  })
})
