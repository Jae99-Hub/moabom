import { describe, it, expect } from 'vitest'
import { deleteMyAccount, finishAccountDeletion, isDeleteConfirmed, isDeleteCancelled, LocalClearError, LOCAL_CLEAR_FAIL } from './account'
import { clearAnonLocal } from './webApi'
import { __setKvBackend, kvInit, kvSet, kvFlush, type KvBackend } from '../utils/kv'

function setup(opts: { provider: string | null; platform?: 'ios' | 'android' | 'web'; revokeStatus?: number; rpcError?: unknown }) {
  const calls: string[] = []
  const fetcher = (async () => {
    calls.push('revoke')
    return new Response(JSON.stringify({ ok: opts.revokeStatus === undefined || opts.revokeStatus === 200 }), { status: opts.revokeStatus ?? 200 })
  }) as unknown as typeof fetch
  const deps = {
    provider: opts.provider,
    platform: opts.platform ?? 'ios',
    getAppleCode: async () => 'code',
    accessToken: 'tok',
    fetcher,
    rpc: async () => { calls.push('rpc'); return { error: opts.rpcError ?? null } },
    clearLocal: () => { calls.push('clearLocal') },
    signOut: async () => { calls.push('signOut') },
  }
  return { calls, deps }
}

describe('계정 삭제', () => {
  it('apple on ios revokes then deletes', async () => {
    const { calls, deps } = setup({ provider: 'apple' })
    await deleteMyAccount(deps)
    expect(calls).toEqual(['revoke', 'rpc', 'clearLocal', 'signOut'])
  })

  it('revoke failure stops before delete', async () => {
    const { calls, deps } = setup({ provider: 'apple', revokeStatus: 502 })
    await expect(deleteMyAccount(deps)).rejects.toThrow('Apple 연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    expect(calls).toEqual(['revoke'])
  })

  it('google account skips revoke', async () => {
    const { calls, deps } = setup({ provider: 'google' })
    await deleteMyAccount(deps)
    expect(calls).toEqual(['rpc', 'clearLocal', 'signOut'])
  })

  it('apple outside ios skips revoke', async () => {
    const { calls, deps } = setup({ provider: 'apple', platform: 'web' })
    await deleteMyAccount(deps)
    expect(calls).toEqual(['rpc', 'clearLocal', 'signOut'])
  })

  it('rpc error throws and keeps local data', async () => {
    const { calls, deps } = setup({ provider: 'google', rpcError: { message: '기록이 남아 있어 계정을 지우지 않았어요' } })
    await expect(deleteMyAccount(deps)).rejects.toThrow('기록이 남아 있어 계정을 지우지 않았어요')
    expect(calls).toEqual(['rpc'])
  })

  it('apple code failure or network failure stops before delete', async () => {
    const { calls, deps } = setup({ provider: 'apple' })
    deps.getAppleCode = async () => { throw new Error('취소') }
    await expect(deleteMyAccount(deps)).rejects.toThrow()
    expect(calls).toEqual([])
    const s2 = setup({ provider: 'apple' })
    s2.deps.fetcher = (async () => { throw new TypeError('offline') }) as unknown as typeof fetch
    await expect(deleteMyAccount(s2.deps)).rejects.toThrow('Apple 연결을 끊지 못했어요')
    expect(s2.calls).toEqual([])
  })
})

describe('Apple 창을 닫았을 때', () => {
  it('cancel from the Apple sheet is a quiet cancel and deletes nothing', async () => {
    const { calls, deps } = setup({ provider: 'apple' })
    deps.getAppleCode = async () => { throw new Error("The operation couldn't be completed. (com.apple.AuthenticationServices.AuthorizationError error 1001.)") }
    const err = await deleteMyAccount(deps).catch((e: unknown) => e)
    expect(isDeleteCancelled(err)).toBe(true)
    expect(calls).toEqual([])
  })

  it('other Apple failures keep the current message', async () => {
    const { calls, deps } = setup({ provider: 'apple' })
    deps.getAppleCode = async () => { throw new Error('error 1000') }
    const err = await deleteMyAccount(deps).catch((e: unknown) => e)
    expect(isDeleteCancelled(err)).toBe(false)
    expect((err as Error).message).toBe('Apple 연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    expect(calls).toEqual([])
  })
})

describe('서버 삭제 뒤 이 기기 기록을 다 못 지웠을 때', () => {
  it('stops before signOut and says the cloud account is already deleted', async () => {
    const { calls, deps } = setup({ provider: 'google' })
    deps.clearLocal = () => { calls.push('clearLocal'); throw new Error('kv-flush-failed') }
    const err = await deleteMyAccount(deps).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(LocalClearError)
    expect((err as Error).message).toBe(LOCAL_CLEAR_FAIL)
    expect(LOCAL_CLEAR_FAIL).toContain('클라우드의 계정과 기록은 삭제했어요')
    expect(calls).toEqual(['rpc', 'clearLocal'])
  })

  it('retry finishes only the local part (no second server delete)', async () => {
    const calls: string[] = []
    await finishAccountDeletion({ clearLocal: async () => { calls.push('clearLocal') }, signOut: async () => { calls.push('signOut') } })
    expect(calls).toEqual(['clearLocal', 'signOut'])
  })
})

describe('삭제 확인 낱말', () => {
  it('"삭제"만 받는다 (앞뒤 빈칸은 괜찮음)', () => {
    expect(isDeleteConfirmed('삭제')).toBe(true)
    expect(isDeleteConfirmed(' 삭제 ')).toBe(true)
    expect(isDeleteConfirmed('삭 제')).toBe(false)
    expect(isDeleteConfirmed('')).toBe(false)
    expect(isDeleteConfirmed('delete')).toBe(false)
  })
})

describe('계정 삭제 뒤 정리', () => {
  it('signOut error after rpc still counts as success', async () => {
    const { calls, deps } = setup({ provider: 'google' })
    deps.signOut = async () => { calls.push('signOut'); throw new Error('x') }
    await expect(deleteMyAccount(deps)).resolves.toBeUndefined()
    expect(calls).toEqual(['rpc', 'clearLocal', 'signOut'])
  })

  it('clearLocal is awaited before signOut', async () => {
    const { calls, deps } = setup({ provider: 'google' })
    deps.clearLocal = async () => { await new Promise((r) => setTimeout(r, 20)); calls.push('clearLocal') }
    await deleteMyAccount(deps)
    expect(calls).toEqual(['rpc', 'clearLocal', 'signOut'])
  })

  it('after await clearLocal the device store has no ANON keys but keeps visibleTypes', async () => {
    const files: Record<string, string> = {}
    const backend: KvBackend = {
      loadAll: async () => ({ ...files }),
      save: async (k, v) => { if (v === null) delete files[k]; else files[k] = v },
    }
    __setKvBackend(backend)
    await kvInit()
    for (const k of ['moabom_items', 'moabom_quotes', 'moabom_next_id', 'moabom_anthologies', 'visibleTypes']) kvSet(k, '1')
    await kvFlush()
    expect(Object.keys(files)).toHaveLength(5)
    const clearLocal = async (): Promise<void> => { clearAnonLocal(); await kvFlush() }
    await clearLocal()
    expect(Object.keys(files)).toEqual(['visibleTypes'])
    __setKvBackend(null)
  })
})
