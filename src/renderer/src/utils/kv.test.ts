import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
vi.mock('./report', () => ({ reportProblem: vi.fn() }))
vi.mock('../store/dialogs', () => ({ showToast: vi.fn() }))
import { reportProblem } from './report'
import { showToast } from '../store/dialogs'
import { __setKvBackend, kvInit, kvGet, kvSet, kvRemove, kvFlush, kvPurgeSideFiles, SAVE_FAIL_TEXT, KV_FLUSH_FAILED, type KvBackend } from './kv'

function memory(initial: Record<string, string> = {}) {
  const save = vi.fn(async (_k: string, _v: string | null) => {})
  const backend: KvBackend = { loadAll: async () => ({ ...initial }), save }
  return { backend, save }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { __setKvBackend(null); vi.useRealTimers(); vi.mocked(showToast).mockClear() })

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

  it('failed save is retried and eventually written', async () => {
    const save = vi.fn<(k: string, v: string | null) => Promise<void>>()
      .mockRejectedValueOnce(new Error('disk'))
      .mockResolvedValue(undefined)
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400)
    expect(save).toHaveBeenCalledTimes(1)
    expect(reportProblem).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1100)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith('a', '1')
    await vi.advanceTimersByTimeAsync(40000)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('kvFlush waits for an in-flight save', async () => {
    let done!: () => void
    const save = vi.fn(() => new Promise<void>((r) => { done = r }))
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400) // 저장이 시작되어 아직 끝나지 않음
    let flushed = false
    const f = kvFlush().then(() => { flushed = true })
    await vi.advanceTimersByTimeAsync(0)
    expect(flushed).toBe(false)
    done()
    await f
    expect(flushed).toBe(true)
  })

  it('same-key saves never run concurrently and the last value is saved last', async () => {
    let active = 0, maxActive = 0
    const order: string[] = []
    const releases: (() => void)[] = []
    const save = vi.fn(async (_k: string, v: string | null) => {
      active++; maxActive = Math.max(maxActive, active)
      await new Promise<void>((r) => releases.push(r))
      order.push(String(v)); active--
    })
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400)
    kvSet('a', '2')
    await vi.advanceTimersByTimeAsync(400)
    expect(save).toHaveBeenCalledTimes(1) // 두 번째는 첫 번째가 끝나길 기다림
    releases[0]()
    await vi.advanceTimersByTimeAsync(0)
    releases[1]?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(maxActive).toBe(1)
    expect(order).toEqual(['1', '2'])
  })

  it('kvInit is idempotent', async () => {
    const loadAll = vi.fn(async () => ({ x: '1' }))
    __setKvBackend({ loadAll, save: async () => {} })
    await kvInit()
    kvSet('x', '2')
    await kvInit()
    expect(loadAll).toHaveBeenCalledTimes(1)
    expect(kvGet('x')).toBe('2')
  })

  it('saves that keep failing tell the user once (not on a single quick retry)', async () => {
    const save = vi.fn<(k: string, v: string | null) => Promise<void>>().mockRejectedValue(new Error('disk'))
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400) // 1번째 실패
    expect(showToast).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1100) // 2번째 실패
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith(SAVE_FAIL_TEXT, undefined, 10000)
    await vi.advanceTimersByTimeAsync(40000) // 계속 실패해도 다시 띄우지 않음
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(save.mock.calls.length).toBeGreaterThan(2) // 계속 다시 시도함
  })

  it('strict flush rejects while a key is still failing; plain flush resolves', async () => {
    const save = vi.fn<(k: string, v: string | null) => Promise<void>>().mockRejectedValue(new Error('disk'))
    __setKvBackend({ loadAll: async () => ({}), save })
    kvRemove('moabom_items')
    await expect(kvFlush()).resolves.toBeUndefined()
    await expect(kvFlush({ strict: true })).rejects.toThrow(KV_FLUSH_FAILED)
    save.mockResolvedValue(undefined)
    await expect(kvFlush({ strict: true })).resolves.toBeUndefined() // 다시 내보내 성공하면 통과
  })

  it('kvPurgeSideFiles is a no-op when the backend has no side files', async () => {
    __setKvBackend(memory().backend)
    await expect(kvPurgeSideFiles(['a'])).resolves.toBeUndefined()
  })

  it('kvInit rejects when the backend cannot read, and can be tried again', async () => {
    const loadAll = vi.fn<() => Promise<Record<string, string>>>()
      .mockRejectedValueOnce(new Error('io'))
      .mockResolvedValue({ x: '1' })
    __setKvBackend({ loadAll, save: async () => {} })
    await expect(kvInit()).rejects.toThrow('저장된 기록을 읽지 못했어요')
    await kvInit()
    expect(kvGet('x')).toBe('1')
  })

  it('failed older save does not overwrite a newer value', async () => {
    const disk: Record<string, string> = {}
    const fails: ((e: Error) => void)[] = []
    let first = true
    const save = vi.fn(async (k: string, v: string | null) => {
      if (first) { first = false; await new Promise<void>((_, rej) => fails.push(rej)); return }
      disk[k] = String(v)
    })
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400) // 1 저장 중
    kvSet('a', '2')
    await vi.advanceTimersByTimeAsync(400) // 2는 줄에 섬
    fails[0](new Error('disk'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(disk.a).toBe('2')
    expect(save.mock.calls.map((c) => c[1])).toEqual(['1', '2'])
  })

  it('newer save also failing still ends with the newest value written', async () => {
    const disk: Record<string, string> = {}
    let calls = 0
    const rejects: ((e: Error) => void)[] = []
    const save = vi.fn(async (k: string, v: string | null) => {
      calls++
      if (calls <= 2) { await new Promise<void>((_, rej) => rejects.push(rej)); return }
      disk[k] = String(v)
    })
    __setKvBackend({ loadAll: async () => ({}), save })
    kvSet('a', '1')
    await vi.advanceTimersByTimeAsync(400)
    kvSet('a', '2')
    await vi.advanceTimersByTimeAsync(400)
    rejects[0](new Error('disk'))
    await vi.advanceTimersByTimeAsync(0)
    rejects[1](new Error('disk'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(disk.a).toBe('2')
  })
})
