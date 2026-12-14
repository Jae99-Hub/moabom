// 기기에 간단히 저장하는 겹 (키 → 글자).
// 웹·데스크톱: localStorage에 바로 쓴다 (예전과 똑같이, 묶지 않음).
// 앱: localStorage는 OS가 지울 수 있어 기기 파일에 둔다. 시작할 때 전부 메모리로 올리고,
//     쓰기는 키마다 300ms 묶어서 파일로 보낸다.
import { isNativeApp } from './platform'
import { reportProblem } from './report'

export interface KvBackend {
  loadAll(): Promise<Record<string, string>>
  save(key: string, value: string | null): Promise<void>
}

const DIR = 'kv'
const BATCH_MS = 300

// 앱 전용 파일 저장소 — 웹 번들에 들어가지 않게 필요할 때만 불러온다
function fileBackend(): KvBackend {
  const file = (key: string): string => `${DIR}/${encodeURIComponent(key)}.json`
  return {
    async loadAll() {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const out: Record<string, string> = {}
      let names: string[] = []
      try {
        names = (await Filesystem.readdir({ path: DIR, directory: Directory.Data })).files.map((f) => f.name)
      } catch { return out } // 폴더가 아직 없음 = 저장된 것이 없음
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        try {
          const r = await Filesystem.readFile({ path: `${DIR}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
          out[decodeURIComponent(name.slice(0, -5))] = typeof r.data === 'string' ? r.data : await r.data.text()
        } catch { /* 읽지 못한 파일은 건너뜀 */ }
      }
      return out
    },
    async save(key, value) {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      if (value === null) {
        try { await Filesystem.deleteFile({ path: file(key), directory: Directory.Data }) } catch { /* 이미 없음 */ }
        return
      }
      await Filesystem.writeFile({ path: file(key), directory: Directory.Data, data: value, encoding: Encoding.UTF8, recursive: true })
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
  initPromise = null
}

// 메모리 + 묶음 저장을 쓰는 백엔드. 웹·데스크톱 기본이면 null (localStorage 직통)
function backend(): KvBackend | null {
  if (override) return override
  if (!isNativeApp()) return null
  return (native ??= fileBackend())
}

let initPromise: Promise<void> | null = null

export async function kvInit(): Promise<void> {
  const b = backend()
  if (!b) return
  // 두 번 불려도 한 번만 읽는다 (나중에 읽은 옛 값이 새 값을 덮지 않게)
  initPromise ??= b.loadAll().then((all) => { for (const [k, v] of Object.entries(all)) cache.set(k, v) })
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
    } catch (e) {
      // 뒤에 더 새 저장이 줄 서 있으면 그것이 최신을 쓰므로 옛 값을 되살리지 않는다.
      // 내가 마지막이면 메모리가 들고 있는 현재 값을 다시 시도 (되돌려 쓸 옛 값이 아님)
      if (queued.get(key) !== mine) return
      if (!pending.has(key)) pending.set(key, cache.get(key) ?? null)
      const n = failures.get(key) ?? 0
      failures.set(key, n + 1)
      reportProblem('기기 저장소 쓰기', e)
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

// 종료·전환 직전에 밀린 쓰기를 지금 내보낸다
export async function kvFlush(): Promise<void> {
  const b = backend()
  if (!b) return
  timers.forEach((t) => clearTimeout(t))
  timers.clear()
  // 이미 진행 중인 저장도 끝까지 기다린다
  await Promise.all([...new Set([...pending.keys(), ...tails.keys()])].map((k) => writeOut(b, k)))
}
