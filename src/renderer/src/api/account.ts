// 계정 삭제 — 순서가 중요하다: (Apple이면) 연결 끊기 → 서버 기록 삭제 → 이 기기 기록 지우기 → 로그아웃.
// 앞 단계가 실패하면 뒤 단계는 하지 않는다 (기록을 지우는 코드는 두 번 확인).
import { apiUrl } from '../utils/platform'
import { isAppleCancel } from '../native/nativeAuth'

/** 계정 삭제 확인 낱말 — 이 낱말을 그대로 써야 삭제 단추가 켜진다 (앞뒤 빈칸은 괜찮음) */
export const DELETE_CONFIRM_WORD = '삭제'
export function isDeleteConfirmed(typed: string): boolean {
  return typed.trim() === DELETE_CONFIRM_WORD
}

/** 사용자가 Apple 창을 직접 닫아 삭제를 멈춘 것 — 알림 없이 창만 그대로 둔다 */
export class DeleteCancelledError extends Error {
  constructor() { super('cancelled'); this.name = 'DeleteCancelledError' }
}
export function isDeleteCancelled(e: unknown): boolean {
  return e instanceof DeleteCancelledError
}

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
  let code: string
  try {
    code = await deps.getAppleCode()
  } catch (e) {
    if (isAppleCancel(e)) throw new DeleteCancelledError() // Apple 창을 닫음 — 아무것도 지우지 않았고 알릴 것도 없음
    throw new Error(REVOKE_FAIL)
  }
  try {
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

export const LOCAL_CLEAR_FAIL = '클라우드의 계정과 기록은 삭제했어요. 다만 이 휴대폰에 남은 기록을 다 지우지 못했어요. 계정 삭제를 한 번 더 눌러 주세요.'

/** 서버 삭제는 끝났는데 이 기기 기록을 다 지우지 못함 — 다시 누르면 서버는 건너뛰고 이 기기만 다시 지운다 */
export class LocalClearError extends Error {
  constructor() { super(LOCAL_CLEAR_FAIL); this.name = 'LocalClearError' }
}

/** 서버 계정을 지운 뒤의 마무리: 이 기기 기록 지우기 → 로그아웃. 기기 기록을 못 지우면 로그아웃하지 않고 LocalClearError */
export async function finishAccountDeletion(deps: Pick<DeleteAccountDeps, 'clearLocal' | 'signOut'>): Promise<void> {
  try { await deps.clearLocal() } catch { throw new LocalClearError() }
  // 서버 계정은 이미 지워졌다 — 로그아웃이 실패해도 삭제는 성공으로 본다
  try { await deps.signOut() } catch { /* 이미 없는 계정의 로그아웃 실패는 무시 */ }
}

export async function deleteMyAccount(deps: DeleteAccountDeps): Promise<void> {
  if (deps.provider === 'apple' && deps.platform === 'ios') await revokeApple(deps)
  const { error } = await deps.rpc('delete_my_account')
  if (error) throw new Error(errorMessage(error))
  await finishAccountDeletion(deps)
}
