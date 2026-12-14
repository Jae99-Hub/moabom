// 계정 삭제 — 순서가 중요하다: (Apple이면) 연결 끊기 → 서버 기록 삭제 → 이 기기 기록 지우기 → 로그아웃.
// 앞 단계가 실패하면 뒤 단계는 하지 않는다 (기록을 지우는 코드는 두 번 확인).
import { apiUrl } from '../utils/platform'

export interface DeleteAccountDeps {
  provider: string | null
  platform: 'ios' | 'android' | 'web'
  getAppleCode: () => Promise<string>
  accessToken: string
  fetcher?: typeof fetch
  rpc: (fn: 'delete_my_account') => Promise<{ error: unknown }>
  clearLocal: () => void | Promise<void>
  signOut: () => Promise<void>
}

const REVOKE_FAIL = 'Apple 연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.'

async function revokeApple(deps: DeleteAccountDeps): Promise<void> {
  try {
    const code = await deps.getAppleCode()
    const res = await (deps.fetcher ?? fetch)(apiUrl('/api/apple-revoke'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${deps.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    if (!res.ok) throw new Error('revoke failed')
  } catch {
    throw new Error(REVOKE_FAIL)
  }
}

function errorMessage(e: unknown): string {
  const m = (e as { message?: unknown } | null)?.message
  return typeof m === 'string' && m ? m : '계정을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

export async function deleteMyAccount(deps: DeleteAccountDeps): Promise<void> {
  if (deps.provider === 'apple' && deps.platform === 'ios') await revokeApple(deps)
  const { error } = await deps.rpc('delete_my_account')
  if (error) throw new Error(errorMessage(error))
  await deps.clearLocal()
  // 서버 계정은 이미 지워졌다 — 로그아웃이 실패해도 삭제는 성공으로 본다
  try { await deps.signOut() } catch { /* 이미 없는 계정의 로그아웃 실패는 무시 */ }
}
