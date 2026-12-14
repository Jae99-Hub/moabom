import { describe, it, expect } from 'vitest'
import { deleteMyAccount } from './account'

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
