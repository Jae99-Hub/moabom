import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { __setKvBackend, kvInit, kvGet, kvSet, kvRemove, kvFlush, type KvBackend } from './kv'

function memory(initial: Record<string, string> = {}) {
  const save = vi.fn(async (_k: string, _v: string | null) => {})
  const backend: KvBackend = { loadAll: async () => ({ ...initial }), save }
  return { backend, save }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { __setKvBackend(null); vi.useRealTimers() })

describe('기기 저장소 겹', () => {
  it('kvGet after kvSet returns the value immediately', () => {
    __setKvBackend(memory().backend)
    kvSet('a', '1')
    expect(kvGet('a')).toBe('1')
  })

  it('kvInit loads everything the backend has', async () => {
    __setKvBackend(memory({ x: '9' }).backend)
    await kvInit()
    expect(kvGet('x')).toBe('9')
  })

  it('writes are batched per key within 300ms', async () => {
    const { backend, save } = memory()
    __setKvBackend(backend)
    kvSet('a', '1'); kvSet('a', '2')
    await vi.advanceTimersByTimeAsync(400)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('a', '2')
  })

  it('kvFlush writes pending values now', async () => {
    const { backend, save } = memory()
    __setKvBackend(backend)
    kvSet('a', '1')
    await kvFlush()
    expect(save).toHaveBeenCalledWith('a', '1')
    await vi.advanceTimersByTimeAsync(400)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('kvRemove saves null', async () => {
    const { backend, save } = memory({ a: '1' })
    __setKvBackend(backend)
    await kvInit()
    kvRemove('a')
    expect(kvGet('a')).toBeNull()
    await kvFlush()
    expect(save).toHaveBeenCalledWith('a', null)
  })
})
