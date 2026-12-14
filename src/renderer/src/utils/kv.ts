// 기기에 간단히 저장하는 겹 (키 → 글자).
// 웹·데스크톱: localStorage에 바로 쓴다 (예전과 똑같이, 묶지 않음).
// 앱: localStorage는 OS가 지울 수 있어 기기 파일에 둔다. 시작할 때 전부 메모리로 올리고,
//     쓰기는 키마다 300ms 묶어서 파일로 보낸다.
import { isNativeApp } from './platform'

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
}

// 메모리 + 묶음 저장을 쓰는 백엔드. 웹·데스크톱 기본이면 null (localStorage 직통)
function backend(): KvBackend | null {
  if (override) return override
  if (!isNativeApp()) return null
  return (native ??= fileBackend())
}

export async function kvInit(): Promise<void> {
  const b = backend()
  if (!b) return
  const all = await b.loadAll()
  for (const [k, v] of Object.entries(all)) cache.set(k, v)
}

export function kvGet(key: string): string | null {
  if (!backend()) return localStorage.getItem(key)
  return cache.get(key) ?? null
}

function schedule(b: KvBackend, key: string): void {
  const old = timers.get(key)
  if (old) clearTimeout(old)
  timers.set(key, setTimeout(() => {
    timers.delete(key)
    void writeOut(b, key)
  }, BATCH_MS))
}

async function writeOut(b: KvBackend, key: string): Promise<void> {
  if (!pending.has(key)) return
  const v = pending.get(key) ?? null
  pending.delete(key)
  try {
    await b.save(key, v)
  } catch {
    // 저장에 실패하면 다음 변경 때 다시 시도되도록 되돌려 둔다 (더 새 값이 있으면 그대로)
    if (!pending.has(key)) pending.set(key, v)
  }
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
  await Promise.all([...pending.keys()].map((k) => writeOut(b, k)))
}
