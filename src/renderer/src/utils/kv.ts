// 기기에 간단히 저장하는 겹 (키 → 글자).
// 웹·데스크톱: localStorage에 바로 쓴다 (예전과 똑같이, 묶지 않음).
// 앱: localStorage는 OS가 지울 수 있어 기기 파일에 둔다. 시작할 때 전부 메모리로 올리고,
//     쓰기는 키마다 300ms 묶어서 파일로 보낸다.
import { isNativeApp } from './platform'
import { reportProblem } from './report'
import { showToast } from '../store/dialogs'

export interface KvBackend {
  loadAll(): Promise<Record<string, string>>
  save(key: string, value: string | null): Promise<void>
  /** 이 키들의 곁 파일(임시·망가진 사본)을 지운다 — 기기 파일 저장소만 */
  purgeSideFiles?(keys: string[]): Promise<void>
}

const DIR = 'kv'
const BATCH_MS = 300

/** 파일이 없어서 난 오류인지 (그 밖의 오류는 기록이 있어도 못 읽은 것이라 비어 있다고 보면 안 된다) */
export function isNotFoundError(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown } | null
  if (err?.code === 'OS-PLUG-FILE-0008') return true
  return /does not exist|not found|no such file/i.test(String(err?.message ?? ''))
}

const CORRUPT_RE = /\.corrupt-\d+\.json$/
const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 키 하나의 곁 파일 이름: <키>.json.tmp, <키>.corrupt-<숫자>.json, <키>.corrupt-<숫자>.json.tmp (키 파일 <키>.json은 아님) */
export function sideFileRe(key: string): RegExp {
  return new RegExp(`^${escapeRe(encodeURIComponent(key))}(\\.json\\.tmp|\\.corrupt-\\d+\\.json(\\.tmp)?)$`)
}

// 앱 전용 파일 저장소 — 웹 번들에 들어가지 않게 필요할 때만 불러온다.
// 저장하는 값은 모두 JSON 글자다 (webApi의 anonSave, visibleTypes, '1').
//  - 읽기: 폴더가 아예 없을 때만 '저장된 것 없음'. 그 밖에 못 읽으면 실패로 알린다
//    (빈 목록으로 열면 다음 저장이 예전 기록을 덮어써 버림)
//  - 쓰기: 임시 파일(<키>.json.tmp)에 다 쓴 뒤 이름을 바꾼다 (쓰는 도중 앱이 꺼져도 예전 파일은 온전함).
//    이름 바꾸기가 기존 파일을 덮지 못하는 기기도 있을 수 있어, 실패하면 기존 파일을 지우고 한 번 더 바꾼다.
//    그 사이에 앱이 꺼지면 다음에 열 때 임시 파일에서 되살린다
//  - JSON으로 읽히지 않는 파일은 덮어쓰기 전에 kv/<키>.corrupt-<시각>.json으로 남겨 둔다
export function createFileBackend(): KvBackend {
  const file = (key: string): string => `${DIR}/${encodeURIComponent(key)}.json`
  return {
    async loadAll() {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const out: Record<string, string> = {}
      let names: string[]
      try {
        names = (await Filesystem.readdir({ path: DIR, directory: Directory.Data })).files.map((f) => f.name)
      } catch (e) {
        // 폴더가 정말 없는지 한 번 더 확인 — 없으면 아직 저장한 것이 없음, 있는데 못 읽었으면 실패
        let missing = isNotFoundError(e)
        if (!missing) {
          try { await Filesystem.stat({ path: DIR, directory: Directory.Data }) } catch (se) { missing = isNotFoundError(se) }
        }
        if (missing) return out
        throw e
      }
      const read = async (name: string): Promise<string> => {
        const r = await Filesystem.readFile({ path: `${DIR}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
        return typeof r.data === 'string' ? r.data : await r.data.text()
      }
      const parses = (t: string): boolean => { try { JSON.parse(t); return true } catch { return false } }
      const mainOk = new Map<string, boolean>() // 키 파일 이름 → JSON으로 읽혔는지
      let stamp = Date.now() // 사본 이름 — 한 번에 여러 개를 만들어도 겹치지 않게 하나씩 올린다
      /** 망가진 글을 덮어쓰기 전에 <키>.corrupt-<시각>.json으로 남긴다. 같은 내용의 사본이 이미 있으면 그대로 (열 때마다 쌓이지 않게) */
      const preserve = async (base: string, text: string): Promise<void> => {
        const prefix = `${base}.corrupt-`
        for (const other of names) {
          if (other.startsWith(prefix) && CORRUPT_RE.test(other) && (await read(other)) === text) return
        }
        await Filesystem.writeFile({ path: `${DIR}/${prefix}${stamp++}.json`, directory: Directory.Data, data: text, encoding: Encoding.UTF8, recursive: true })
        // 개발자에게 알림 — 키 이름과 사실만 (기록 내용은 보내지 않음)
        reportProblem('기기 저장소 망가진 파일', { code: 'corrupt-copy', message: decodeURIComponent(base) })
      }
      for (const name of names) {
        if (!name.endsWith('.json') || CORRUPT_RE.test(name)) continue // 임시(.json.tmp)·망가진 파일 사본은 건너뜀
        const text = await read(name) // 못 읽으면 그대로 실패 (건너뛰면 그 기록이 빈 것으로 보임)
        mainOk.set(name, parses(text))
        if (!mainOk.get(name)) await preserve(name.slice(0, -5), text) // 망가진 파일
        out[decodeURIComponent(name.slice(0, -5))] = text
      }
      // 남은 임시 파일: 키 파일이 있으면 지난 저장의 찌꺼기(지움), 없으면 '지우고 다시 바꾸기' 사이에 꺼진 것(되살림)
      for (const name of names) {
        if (!name.endsWith('.json.tmp')) continue
        const main = name.slice(0, -4)
        if (main.includes('.corrupt-')) continue
        if (mainOk.get(main)) {
          try { await Filesystem.deleteFile({ path: `${DIR}/${name}`, directory: Directory.Data }) } catch { /* 다음에 다시 */ }
          continue
        }
        const text = await read(name) // 못 읽으면 실패로 알린다 (기록이 거기 있을 수 있음)
        // 키 파일이 망가졌거나(어느 쪽이 맞는지 모름), 키 파일 없이 반쪽짜리면 키로 쓰지 않는다.
        // 다음 저장이 같은 임시 파일 이름을 덮어쓰므로 사본으로 남겨 둔다
        if (mainOk.has(main) || !parses(text)) { await preserve(main.slice(0, -5), text); continue }
        out[decodeURIComponent(main.slice(0, -5))] = text
        try { await Filesystem.rename({ from: `${DIR}/${name}`, to: `${DIR}/${main}`, directory: Directory.Data }) } catch { /* 다음 저장이나 다음 실행 때 다시 */ }
      }
      return out
    },
    async purgeSideFiles(keys) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem')
      let names: string[]
      try {
        names = (await Filesystem.readdir({ path: DIR, directory: Directory.Data })).files.map((f) => f.name)
      } catch (e) {
        if (isNotFoundError(e)) return // 폴더가 없으면 지울 것도 없음
        throw e
      }
      const patterns = keys.map(sideFileRe)
      for (const name of names) {
        if (!patterns.some((re) => re.test(name))) continue // 이 키들의 곁 파일만 — 그 밖의 파일은 건드리지 않는다
        try { await Filesystem.deleteFile({ path: `${DIR}/${name}`, directory: Directory.Data }) } catch (e) { if (!isNotFoundError(e)) throw e }
      }
    },
    async save(key, value) {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const tmp = `${file(key)}.tmp`
      // 지우기: 이미 없으면 괜찮음, 그 밖의 실패는 다시 시도하도록 알린다
      const remove = async (path: string): Promise<void> => {
        try { await Filesystem.deleteFile({ path, directory: Directory.Data }) } catch (e) { if (!isNotFoundError(e)) throw e }
      }
      if (value === null) {
        // 임시 파일부터 — 키 파일만 지우고 임시 파일이 남으면 다음 실행 때 지운 기록이 되살아난다
        await remove(tmp)
        await remove(file(key))
        return
      }
      await Filesystem.writeFile({ path: tmp, directory: Directory.Data, data: value, encoding: Encoding.UTF8, recursive: true })
      try {
        await Filesystem.rename({ from: tmp, to: file(key), directory: Directory.Data })
      } catch {
        // 기존 파일을 덮지 못하는 경우 — 지우고 한 번만 더. 또 실패하면 알린다 (다시 시도는 저장 줄이 맡음)
        await remove(file(key))
        await Filesystem.rename({ from: tmp, to: file(key), directory: Directory.Data })
      }
    },
  }
}

let override: KvBackend | null = null
let native: KvBackend | null = null
const cache = new Map<string, string>()
const pending = new Map<string, string | null>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

// 테스트용. null이면 기본으로 돌아간다
export function __setKvBackend(b: KvBackend | null): void {
  override = b
  cache.clear()
  pending.clear()
  timers.forEach((t) => clearTimeout(t))
  timers.clear()
  tails.clear()
  failures.clear()
  queued.clear()
  warned = false
  initPromise = null
}

// 메모리 + 묶음 저장을 쓰는 백엔드. 웹·데스크톱 기본이면 null (localStorage 직통)
function backend(): KvBackend | null {
  if (override) return override
  if (!isNativeApp()) return null
  return (native ??= createFileBackend())
}

let initPromise: Promise<void> | null = null

export async function kvInit(): Promise<void> {
  const b = backend()
  if (!b) return
  // 두 번 불려도 한 번만 읽는다 (나중에 읽은 옛 값이 새 값을 덮지 않게)
  initPromise ??= b.loadAll().then(
    (all) => { for (const [k, v] of Object.entries(all)) if (!cache.has(k) && !pending.has(k)) cache.set(k, v) },
    (e) => {
      initPromise = null // 다시 시도할 수 있게
      reportProblem('기기 저장소 읽기', e)
      throw new Error('이 휴대폰에 저장된 기록을 읽지 못했어요. 기록은 지우지 않았어요. 앱을 다시 열어 주세요.')
    },
  )
  await initPromise
}

export function kvGet(key: string): string | null {
  if (!backend()) return localStorage.getItem(key)
  return cache.get(key) ?? null
}

const RETRY_MS = [1000, 5000, 30000] // 저장이 실패하면 이 간격으로 다시 (마지막 간격을 계속 반복)
const tails = new Map<string, Promise<void>>() // 키마다 진행 중인 저장의 꼬리 — 같은 키는 차례대로
const failures = new Map<string, number>()
const queued = new Map<string, number>() // 키마다 마지막으로 줄에 세운 저장의 번호 (실패한 옛 저장을 가려내려고)
let warned = false // 저장 실패를 사용자에게 알렸는지 (실패가 이어지는 동안 한 번만)
export const SAVE_FAIL_TEXT = '이 휴대폰에 기록을 저장하지 못하고 있어요. 계속 다시 시도할게요. 저장 공간이 넉넉한지 확인하고, 앱을 끄기 전에 잠시 기다려 주세요.'

function schedule(b: KvBackend, key: string, delay = BATCH_MS): void {
  const old = timers.get(key)
  if (old) clearTimeout(old)
  timers.set(key, setTimeout(() => {
    timers.delete(key)
    void writeOut(b, key)
  }, delay))
}

// 밀린 값을 저장 줄에 세운다. 같은 키의 저장은 앞 것이 끝난 뒤에 돌아 마지막 값이 마지막에 남는다
function writeOut(b: KvBackend, key: string): Promise<void> {
  if (!pending.has(key)) return tails.get(key) ?? Promise.resolve()
  const v = pending.get(key) ?? null
  pending.delete(key)
  const mine = (queued.get(key) ?? 0) + 1
  queued.set(key, mine)
  const run = (tails.get(key) ?? Promise.resolve()).then(async () => {
    try {
      await b.save(key, v)
      failures.delete(key)
      if (failures.size === 0) warned = false
    } catch (e) {
      // 뒤에 더 새 저장이 줄 서 있으면 그것이 최신을 쓰므로 옛 값을 되살리지 않는다.
      // 내가 마지막이면 메모리가 들고 있는 현재 값을 다시 시도 (되돌려 쓸 옛 값이 아님)
      if (queued.get(key) !== mine) return
      if (!pending.has(key)) pending.set(key, cache.get(key) ?? null)
      const n = failures.get(key) ?? 0
      failures.set(key, n + 1)
      reportProblem('기기 저장소 쓰기', e)
      // 한 번은 곧 다시 시도해 조용히 넘기고, 두 번 연달아 실패하면 알린다 (안 알리면 기록이 사라질 수 있는 줄 모름)
      if (n + 1 >= 2 && !warned) { warned = true; showToast(SAVE_FAIL_TEXT, undefined, 10000) }
      if (!timers.has(key)) schedule(b, key, RETRY_MS[Math.min(n, RETRY_MS.length - 1)])
    }
  })
  tails.set(key, run)
  void run.then(() => { if (tails.get(key) === run) tails.delete(key) })
  return run
}

export function kvSet(key: string, value: string): void {
  const b = backend()
  if (!b) { localStorage.setItem(key, value); return } // 가득 차면 그대로 throw
  cache.set(key, value)
  pending.set(key, value)
  schedule(b, key)
}

export function kvRemove(key: string): void {
  const b = backend()
  if (!b) { localStorage.removeItem(key); return }
  cache.delete(key)
  pending.set(key, null)
  schedule(b, key)
}

export const KV_FLUSH_FAILED = 'kv-flush-failed'

// 종료·전환 직전에 밀린 쓰기를 지금 내보낸다.
// strict: 마지막 저장이 아직 실패 중인 키가 하나라도 있으면 reject (기록을 지우는 흐름이 '지웠다'고 잘못 알리지 않게)
export async function kvFlush(opts?: { strict?: boolean }): Promise<void> {
  const b = backend()
  if (!b) return
  timers.forEach((t) => clearTimeout(t))
  timers.clear()
  // 이미 진행 중인 저장도 끝까지 기다린다
  await Promise.all([...new Set([...pending.keys(), ...tails.keys()])].map((k) => writeOut(b, k)))
  if (opts?.strict && failures.size > 0) throw new Error(KV_FLUSH_FAILED)
}

/** 이 키들의 곁 파일(임시·망가진 사본)까지 지운다. 웹·데스크톱은 할 일 없음. 못 지우면 reject */
export async function kvPurgeSideFiles(keys: string[]): Promise<void> {
  const b = backend()
  if (!b?.purgeSideFiles) return
  await b.purgeSideFiles(keys)
}
