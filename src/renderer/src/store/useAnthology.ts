import { create } from 'zustand'
import type { Item, Quote } from '../types'
import type { Anthology, AnthologyEntry, AnthologyPick, AnthologyQuote } from '../types/anthology'
import { addToAnthology, emptyAnthology, moveEntry } from '../utils/anthology'
import { useStore } from './useStore'
import { showToast } from './dialogs'
import { reportProblem } from '../utils/report'

// 작품집 상태 — 보관함(useStore)과 따로 둔다.
// · '작품집 사용'은 기본 켜짐. 설정에서 끄면 메뉴·버튼·화면이 아예 그려지지 않고 불러오지도 않는다 (만든 작품집은 남음).
// · 저장은 window.api.anthologies만 쓴다(작품집 표). 작품·명대사 저장(items·quotes)은 부르지 않는다
//   → 작품집에서 무엇을 해도 원래 감상·별점·명대사는 그대로.
// · 고칠 때마다 바로 화면에 반영하고, 한 권씩 잠깐 모았다가(SAVE_DELAY) 저장한다.

import { anthologyOn as readEnabled, setAnthologyOn } from '../utils/anthologySetting'

export interface PickerRequest {
  /** 담을 작품. null이면 창에서 먼저 작품을 고른다 */
  itemId: number | null
  /** 이 문장을 눌러서 열었을 때 — 그 문장만 골라 둔다 */
  quoteId?: number
  /** 편집 화면에서 열었을 때 — 담을 작품집이 정해져 있다 */
  anthologyId?: string
}

interface AnthologyState {
  enabled: boolean
  anthologies: Anthology[]
  view: 'library' | 'list' | 'editor'
  openId: string | null
  /** 방금 담은 작품 — 편집 화면이 열리면 그 자리로 간다 */
  focusEntryId: string | null
  /** 좁은 화면에서 편집 화면을 열 때 먼저 보여 줄 쪽 */
  startPane: 'edit' | 'preview'
  picker: PickerRequest | null
  saveState: 'saved' | 'saving' | 'error'
  /** 저장소에서 불러왔는지 (켜기 전·불러오는 중에는 false) */
  loaded: boolean

  /** 저장소에서 다시 불러온다. fresh면 저장하지 못한 변경을 버리고 처음부터 (계정이 바뀌었을 때) */
  load: (opts?: { fresh?: boolean }) => Promise<void>
  /** 기다리는 저장을 지금 한다 (PDF로 내보내기 전·창을 닫기 전) */
  flush: () => Promise<void>

  setEnabled: (on: boolean) => void
  showLibrary: () => void
  openList: () => void
  openEditor: (id: string, focusEntryId?: string | null, pane?: 'edit' | 'preview') => void
  clearFocusEntry: () => void
  openPicker: (req: PickerRequest) => void
  closePicker: () => void

  create: (title?: string) => Anthology
  /** 고른 글을 담는다. 대상은 있던 작품집(id)이거나 새 제목 */
  addPicked: (
    target: { anthologyId: string } | { newTitle: string }, item: Item, quotes: Quote[], pick: AnthologyPick
  ) => { anthologyId: string; entryId: string; merged: boolean; title: string } | null
  rename: (id: string, title: string) => void
  move: (id: string, entryId: string, dir: -1 | 1) => void
  updateEntry: (id: string, entryId: string, patch: Partial<Pick<AnthologyEntry, 'review' | 'reviewIncluded'>>) => void
  updateQuote: (id: string, entryId: string, quoteId: string, patch: Partial<Pick<AnthologyQuote, 'included'>>) => void
  /** 뺀 작품과 원래 자리를 돌려준다 (되돌리기용) */
  removeEntry: (id: string, entryId: string) => { entry: AnthologyEntry; index: number } | null
  restoreEntry: (id: string, entry: AnthologyEntry, index: number) => void
  /** 작품집 한 권 삭제 — 보관함의 기록은 건드리지 않는다 */
  remove: (id: string) => { anthology: Anthology; index: number } | null
  restore: (anthology: Anthology, index: number, opts?: { local?: boolean }) => void
}

const SAVE_DELAY = 400
const RETRY_DELAY = 5000
const RETRY_MAX = 5 * 60 * 1000
/** 저장을 기다리는 작품집 → 타이머 */
const pending = new Map<string, ReturnType<typeof setTimeout>>()
/** 지금 저장 중인 작품집 (같은 권을 겹쳐 저장하지 않게) */
const inFlight = new Map<string, Promise<void>>()
/** 저장하지 못해 다시 해 볼 작품집 → 지금까지 실패한 횟수 (다시 해 보는 간격을 늘린다) */
const failedIds = new Map<string, number>()
/** 지우는 중인 작품집 — 되돌리기는 지우기가 끝난 뒤에 */
const removing = new Map<string, Promise<void>>()
/** 불러오는 동안 이 화면에서 저장·삭제한 작품집 — 불러온 목록이 그보다 옛것일 수 있다 */
const touchedDuringLoad = new Map<string, 'saved' | 'removed'>()
let loadSeq = 0
let toldSaveError = false

export const useAnthology = create<AnthologyState>((set, get) => {
  const refreshSaveState = (): void => {
    set({ saveState: failedIds.size > 0 ? 'error' : pending.size > 0 || inFlight.size > 0 ? 'saving' : 'saved' })
  }

  /** 한 권 저장 — 저장 중에 또 바뀌면 끝난 뒤 한 번 더 */
  const saveNow = async (id: string): Promise<void> => {
    const t = pending.get(id)
    if (t) { clearTimeout(t); pending.delete(id) }
    const prev = inFlight.get(id)
    if (prev) await prev.catch(() => {})
    const a = get().anthologies.find((x) => x.id === id)
    if (!a) { refreshSaveState(); return }
    const run = (async () => {
      const ok = await window.api.anthologies.save({ id: a.id, title: a.title, entries: a.entries, created_at: a.created_at })
      if (!ok) {
        // 다른 기기에서 지웠거나 다른 계정의 작품집 — 이 화면에서도 뺀다
        set((s) => ({
          anthologies: s.anthologies.filter((x) => x.id !== id),
          ...(s.openId === id ? { view: 'list' as const, openId: null, focusEntryId: null } : {}),
        }))
        showToast('이 작품집은 다른 곳에서 지워져서 더 저장하지 않았어요.')
      }
    })()
    inFlight.set(id, run)
    try {
      await run
      inFlight.delete(id)
      failedIds.delete(id)
      touchedDuringLoad.set(id, 'saved')
      refreshSaveState()
      if (window.api.sync) useStore.getState().requestSync() // 데스크톱: 잠시 뒤 클라우드에도
    } catch (e) {
      inFlight.delete(id)
      // 연결이 끊겼거나 저장소 문제 — 화면의 글은 그대로 두고 잠시 뒤 다시 저장한다 (실패할수록 간격을 늘림, 최대 5분)
      const tries = (failedIds.get(id) ?? 0) + 1
      failedIds.set(id, tries)
      pending.set(id, setTimeout(() => { void saveNow(id) }, Math.min(RETRY_DELAY * 2 ** (tries - 1), RETRY_MAX)))
      refreshSaveState()
      if (!toldSaveError) {
        toldSaveError = true
        showToast('작품집을 저장하지 못했어요. 화면의 글은 그대로 있고, 잠시 뒤 다시 저장해요.')
      }
      // 문제 알림은 권마다 처음 한 번만
      if (tries === 1 && !/fetch|network/i.test(String((e as Error)?.message ?? e))) reportProblem('anthology.save', e)
    }
  }

  const queueSave = (id: string, delay = SAVE_DELAY): void => {
    const t = pending.get(id)
    if (t) clearTimeout(t)
    pending.set(id, setTimeout(() => { void saveNow(id) }, delay))
    set({ saveState: 'saving' })
  }

  /** 작품집 하나를 바꾸고 저장을 예약한다 */
  const edit = (id: string, change: (a: Anthology) => Anthology): void => {
    const now = new Date().toISOString()
    set((s) => ({ anthologies: s.anthologies.map((a) => (a.id === id ? { ...change(a), updated_at: now } : a)) }))
    queueSave(id)
  }
  const editEntry = (id: string, entryId: string, change: (e: AnthologyEntry) => AnthologyEntry): void =>
    edit(id, (a) => ({ ...a, entries: a.entries.map((e) => (e.id === entryId ? change(e) : e)) }))

  return {
    enabled: readEnabled(),
    anthologies: [],
    view: 'library',
    openId: null,
    focusEntryId: null,
    startPane: 'edit',
    picker: null,
    saveState: 'saved',
    loaded: false,

    load: async (opts = {}) => {
      if (!get().enabled) return
      const seq = ++loadSeq
      touchedDuringLoad.clear()
      if (opts.fresh) {
        for (const t of pending.values()) clearTimeout(t)
        pending.clear()
        failedIds.clear()
        set({ anthologies: [], loaded: false, view: 'library', openId: null, picker: null, focusEntryId: null, saveState: 'saved' })
      }
      try {
        const list = await window.api.anthologies.list()
        if (seq !== loadSeq) return // 그사이 다시 불러옴
        // 아직 저장하지 못한(또는 저장 중인) 권, 불러오는 사이 저장한 권은 화면의 것을 그대로 둔다.
        // 불러오는 사이 지운 권은 목록에 있어도 넣지 않는다.
        const local = new Map(get().anthologies.map((a) => [a.id, a]))
        const keep = (id: string): boolean => pending.has(id) || inFlight.has(id) || touchedDuringLoad.get(id) === 'saved'
        const merged = list
          .filter((a) => touchedDuringLoad.get(a.id) !== 'removed' && !removing.has(a.id))
          .map((a) => (keep(a.id) && local.get(a.id) ? local.get(a.id)! : a))
        for (const a of get().anthologies) if (keep(a.id) && !merged.some((m) => m.id === a.id)) merged.unshift(a)
        set((s) => ({
          anthologies: merged,
          loaded: true,
          // 열어 둔 작품집이 다른 기기에서 지워졌으면 목록으로
          ...(s.openId && !merged.some((m) => m.id === s.openId) ? { view: 'list' as const, openId: null, focusEntryId: null } : {}),
        }))
      } catch (e) {
        if (seq !== loadSeq) return
        set({ loaded: true })
        showToast('작품집을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.')
        if (!/fetch|network/i.test(String((e as Error)?.message ?? e))) reportProblem('anthology.load', e)
      }
    },

    flush: async () => {
      const ids = [...pending.keys()]
      await Promise.all([...ids.map((id) => saveNow(id)), ...[...inFlight.values()].map((p) => p.catch(() => {}))])
    },

    setEnabled: (on) => {
      setAnthologyOn(on)
      // 끄면 작품집 화면·창을 닫고 보관함으로 (만들어 둔 작품집은 지우지 않는다)
      set(on ? { enabled: true } : { enabled: false, view: 'library', openId: null, picker: null, focusEntryId: null })
      if (on) void get().load()
    },
    showLibrary: () => set({ view: 'library', openId: null, focusEntryId: null }),
    openList: () => set({ view: 'list', openId: null, focusEntryId: null }),
    openEditor: (id, focusEntryId = null, pane = 'edit') => {
      if (!get().anthologies.some((a) => a.id === id)) return
      set({ view: 'editor', openId: id, focusEntryId, startPane: pane })
    },
    clearFocusEntry: () => set({ focusEntryId: null }),
    openPicker: (req) => set({ picker: req }),
    closePicker: () => set({ picker: null }),

    create: (title = '') => {
      const a = emptyAnthology(title)
      set((s) => ({ anthologies: [a, ...s.anthologies] }))
      queueSave(a.id, 0)
      return a
    },

    addPicked: (target, item, quotes, pick) => {
      const list = get().anthologies
      const base = 'anthologyId' in target ? list.find((a) => a.id === target.anthologyId) : undefined
      if ('anthologyId' in target && !base) return null // 고르는 사이 다른 기기에서 지워짐
      const from = base ?? emptyAnthology('newTitle' in target ? target.newTitle : '')
      const { anthology, entryId, merged } = addToAnthology(from, item, quotes, pick)
      set({ anthologies: base ? list.map((a) => (a.id === base.id ? anthology : a)) : [anthology, ...list] })
      queueSave(anthology.id, 0)
      return { anthologyId: anthology.id, entryId, merged, title: anthology.title }
    },

    rename: (id, title) => edit(id, (a) => ({ ...a, title })),
    move: (id, entryId, dir) => edit(id, (a) => ({ ...a, entries: moveEntry(a.entries, entryId, dir) })),
    updateEntry: (id, entryId, patch) => editEntry(id, entryId, (e) => ({ ...e, ...patch })),
    updateQuote: (id, entryId, quoteId, patch) =>
      editEntry(id, entryId, (e) => ({ ...e, quotes: e.quotes.map((q) => (q.id === quoteId ? { ...q, ...patch } : q)) })),

    removeEntry: (id, entryId) => {
      const a = get().anthologies.find((x) => x.id === id)
      const index = a ? a.entries.findIndex((e) => e.id === entryId) : -1
      if (!a || index < 0) return null
      const entry = a.entries[index]
      edit(id, (x) => ({ ...x, entries: x.entries.filter((e) => e.id !== entryId) }))
      return { entry, index }
    },
    restoreEntry: (id, entry, index) =>
      edit(id, (a) => {
        if (a.entries.some((e) => e.id === entry.id)) return a
        const entries = [...a.entries]
        entries.splice(Math.min(index, entries.length), 0, entry)
        return { ...a, entries }
      }),

    remove: (id) => {
      const list = get().anthologies
      const index = list.findIndex((a) => a.id === id)
      if (index < 0) return null
      const anthology = list[index]
      // 기다리던 저장은 하지 않는다 (지운 뒤 늦게 저장돼 되살아나지 않게)
      const t = pending.get(id)
      if (t) { clearTimeout(t); pending.delete(id) }
      failedIds.delete(id)
      set((s) => ({
        anthologies: s.anthologies.filter((a) => a.id !== id),
        ...(s.openId === id ? { view: 'list' as const, openId: null, focusEntryId: null } : {}),
      }))
      refreshSaveState()
      // 작품집 표의 그 한 권에만 '지움' 표시 (15일 뒤 정리). 보관함의 기록은 건드리지 않는다
      touchedDuringLoad.set(id, 'removed')
      const job = (async () => {
        try {
          await inFlight.get(id)?.catch(() => {})
          await window.api.anthologies.remove(id) // false = 저장된 적 없는 빈 작품집 → 지울 것이 없음
          if (window.api.sync) useStore.getState().requestSync()
        } catch (e) {
          // 지우지 못했으면 화면에 다시 놓는다
          get().restore(anthology, index, { local: true })
          showToast('작품집을 삭제하지 못했어요. 잠시 뒤 다시 해 주세요.')
          reportProblem('anthology.remove', e)
        } finally {
          removing.delete(id)
        }
      })()
      removing.set(id, job)
      return { anthology, index }
    },
    restore: (anthology, index, opts = {}) => {
      if (get().anthologies.some((a) => a.id === anthology.id)) return
      set((s) => {
        const anthologies = [...s.anthologies]
        anthologies.splice(Math.min(index, anthologies.length), 0, anthology)
        return { anthologies }
      })
      touchedDuringLoad.set(anthology.id, 'saved')
      if (opts.local) return
      void (async () => {
        try {
          // 지우기가 아직 끝나지 않았으면 먼저 끝낸 뒤에 (되살린 뒤에 지움 표시가 붙지 않게)
          await removing.get(anthology.id)
          // 지움 표시를 풀고, 그사이 고친 것이 있을 수 있으니 이 화면의 글로 한 번 더 저장
          await window.api.anthologies.restore(anthology.id)
          queueSave(anthology.id, 0)
        } catch (e) {
          showToast('작품집을 되살리지 못했어요. 잠시 뒤 다시 해 주세요.')
          reportProblem('anthology.restore', e)
        }
      })()
    },
  }
})

// 동기화가 끝나면 다른 기기에서 고친 작품집을 받아 온다 (데스크톱)
useStore.subscribe((s, prev) => {
  if (prev.syncStatus === 'syncing' && s.syncStatus !== 'syncing') void useAnthology.getState().load()
})

// 창을 닫거나 다른 앱으로 넘어갈 때 기다리던 저장을 바로 한다
if (typeof window !== 'undefined') {
  const flushNow = (): void => { void useAnthology.getState().flush() }
  window.addEventListener('pagehide', flushNow)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow() })
}

// 보관함의 종류·장르·검색을 바꾸면 보관함 화면으로 돌아간다 — 작품집을 보던 중에도 사이드바·검색이 평소처럼 동작
useStore.subscribe((s, prev) => {
  if (s.filters !== prev.filters && useAnthology.getState().view !== 'library') useAnthology.getState().showLibrary()
})
