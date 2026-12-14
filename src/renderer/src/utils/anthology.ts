// 작품집 규칙 — 화면 없이 확인할 수 있는 부분 (자동 테스트: anthology.test.ts)
// 여기 함수들은 받은 작품·명대사를 읽기만 하고, 새 객체를 만들어 돌려준다. 원본을 고치지 않는다.
import type { Item, Quote, ItemType } from '../types'
import type { Anthology, AnthologyEntry, AnthologyPick, AnthologyQuote } from '../types/anthology'

/** 새 번호 (UUID) — 작품집 한 권의 번호는 클라우드 표의 열쇠(uuid)로도 쓰므로 항상 UUID 모양으로 만든다 */
export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  if (c?.getRandomValues) c.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// ── 원본 알아보기 ───────────────────────────────────────────────
// 작품집은 기기·웹 사이를 오가는데, 작품 번호(id)는 기기마다 다르다(데스크톱은 그 PC의 번호, 웹은 클라우드 번호).
// 그래서 ① 클라우드 번호가 둘 다 있으면 그것으로, ② 같은 기기에서 담은 것이면 그 기기 번호로,
// ③ 둘 다 아니면 종류·제목(·연도)으로 같은 작품을 알아본다.

const DEVICE_KEY = 'moabom_device_id'
let device: string | null = null
/** 이 기기(이 앱 설치·이 브라우저)를 가리키는 임의 번호 — 처음 쓸 때 만든다 */
export function deviceId(): string {
  if (device) return device
  try {
    device = localStorage.getItem(DEVICE_KEY)
    if (!device) { device = newId(); localStorage.setItem(DEVICE_KEY, device) }
  } catch { device = device ?? newId() }
  return device
}

/** 작품의 클라우드 번호. 데스크톱은 server_id, 웹은 로그인한 계정의 행이면 id가 곧 클라우드 번호 */
export function cloudIdOf(item: Item): number | null {
  const r = item as Item & { server_id?: number | null; user_id?: string | null }
  if (r.server_id !== undefined) return r.server_id ?? null
  return r.user_id ? item.id : null
}

const norm = (s: string | null | undefined): string => (s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

/** 작품집의 이 작품이 보관함의 그 작품인지 */
export function isSameWork(e: AnthologyEntry, item: Item): boolean {
  const cloud = cloudIdOf(item)
  if (e.sourceCloudId != null && cloud != null) return e.sourceCloudId === cloud
  if (e.sourceDevice && e.sourceDevice === deviceId() && e.sourceItemId != null) return e.sourceItemId === item.id
  if (e.item_type !== item.item_type || norm(e.title) !== norm(item.title)) return false
  return e.year == null || item.year == null || Number(e.year) === Number(item.year)
}

/** 같은 문장인지 — 기기마다 번호가 달라 글자로 알아본다 */
export const isSameQuote = (a: Pick<AnthologyQuote, 'text'>, q: Pick<Quote, 'text'>): boolean => norm(a.text) === norm(q.text)

/** id로 작품을 찾는다. 없거나(숨긴 갈래 포함) id가 비었으면 null */
export function findItem(list: Item[], id: number | null): Item | null {
  return id != null ? list.find((i) => i.id === id) ?? null : null
}

/** 보관함에서 이 작품의 원본을 찾는다 (지웠거나 다른 계정이면 없음) */
export function findSourceItem(e: AnthologyEntry, items: Item[]): Item | undefined {
  return items.find((i) => isSameWork(e, i))
}

const copyQuote = (q: Quote): AnthologyQuote => ({
  id: newId(),
  sourceQuoteId: q.id,
  text: q.text,
  page_number: q.page_number,
  episode_number: q.episode_number,
  included: true,
})

/** 작품 한 편을 사본으로 만든다. 감상은 고르지 않았어도 사본으로 가져와 두어, 편집 화면에서 나중에 넣을 수 있다 */
export function snapshotEntry(item: Item, quotes: Quote[], pick: AnthologyPick): AnthologyEntry {
  const review = item.review?.trim() ? item.review : ''
  return {
    id: newId(),
    sourceItemId: item.id,
    sourceCloudId: cloudIdOf(item),
    sourceDevice: deviceId(),
    title: item.title,
    item_type: item.item_type,
    creator: (item.item_type === 'book' ? item.author : item.director) || null,
    year: item.year,
    date: item.read_date || null,
    review,
    reviewIncluded: pick.review && !!review,
    quotes: quotes.filter((q) => pick.quoteIds.includes(q.id)).map(copyQuote),
  }
}

/** 이미 담긴 작품을 다시 담을 때 — 새로 고른 글만 더한다. 작품집에서 다듬은 감상은 덮어쓰지 않는다 */
export function mergeIntoEntry(entry: AnthologyEntry, item: Item, quotes: Quote[], pick: AnthologyPick): AnthologyEntry {
  const picked = quotes.filter((q) => pick.quoteIds.includes(q.id))
  const kept = entry.quotes.map((q) => (!q.included && picked.some((p) => isSameQuote(q, p)) ? { ...q, included: true } : q))
  const added = picked.filter((p) => !entry.quotes.some((q) => isSameQuote(q, p))).map(copyQuote)
  const review = entry.review || (item.review?.trim() ? item.review : '')
  return {
    ...entry,
    sourceCloudId: entry.sourceCloudId ?? cloudIdOf(item),
    review,
    reviewIncluded: entry.reviewIncluded || (pick.review && !!review),
    quotes: [...kept, ...added],
  }
}

/** 작품집에 작품을 담는다. 같은 작품이 이미 있으면 그 자리에 새로 고른 글만 더한다 */
export function addToAnthology(
  anthology: Anthology, item: Item, quotes: Quote[], pick: AnthologyPick, now = new Date().toISOString()
): { anthology: Anthology; entryId: string; merged: boolean } {
  const existing = anthology.entries.find((e) => isSameWork(e, item))
  if (existing) {
    const next = mergeIntoEntry(existing, item, quotes, pick)
    return {
      anthology: { ...anthology, entries: anthology.entries.map((e) => (e.id === existing.id ? next : e)), updated_at: now },
      entryId: existing.id,
      merged: true,
    }
  }
  const entry = snapshotEntry(item, quotes, pick)
  return { anthology: { ...anthology, entries: [...anthology.entries, entry], updated_at: now }, entryId: entry.id, merged: false }
}

export function emptyAnthology(title: string, now = new Date().toISOString()): Anthology {
  return { id: newId(), title: title.trim(), entries: [], created_at: now, updated_at: now }
}

/** 순서 바꾸기 — dir -1은 위로, 1은 아래로. 끝에서는 그대로 */
export function moveEntry(entries: AnthologyEntry[], entryId: string, dir: -1 | 1): AnthologyEntry[] {
  const i = entries.findIndex((e) => e.id === entryId)
  const j = i + dir
  if (i < 0 || j < 0 || j >= entries.length) return entries
  const next = [...entries]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/** 지면에 실리는 글이 하나라도 있는지 */
export function hasContent(e: AnthologyEntry): boolean {
  return (e.reviewIncluded && !!e.review.trim()) || e.quotes.some((q) => q.included)
}

export const displayTitle = (title: string): string => title.trim() || '제목 없는 작품집'

// ── 날짜·개수 문구 ───────────────────────────────────────────────

/** 'YYYY-MM-DD…' → 이 기기 시간의 날짜 (잘못된 값은 null) */
export function parseDay(s: string | null | undefined): Date | null {
  const m = s?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const d = new Date(+m[1], +m[2] - 1, +m[3])
  return Number.isNaN(d.getTime()) ? null : d
}

/** '2026년 8월 17일' */
export function dayLabel(s: string | null | undefined): string {
  const d = parseDay(s)
  return d ? `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일` : ''
}

/** 표지에 쓰는 기간 — '2026년 3월 – 10월', '2025년 12월 – 2026년 8월', 한 달이면 '2026년 8월'. 날짜가 하나도 없으면 빈 글 */
export function periodLabel(entries: AnthologyEntry[]): string {
  const days = entries.map((e) => parseDay(e.date)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())
  if (days.length === 0) return ''
  const a = days[0]
  const b = days[days.length - 1]
  const ym = (d: Date): string => `${d.getFullYear()}년 ${d.getMonth() + 1}월`
  if (a.getFullYear() === b.getFullYear()) {
    return a.getMonth() === b.getMonth() ? ym(a) : `${ym(a)} – ${b.getMonth() + 1}월`
  }
  return `${ym(a)} – ${ym(b)}`
}

const TYPE_ORDER: ItemType[] = ['book', 'movie', 'drama', 'documentary']
const TYPE_NAME: Record<ItemType, string> = { book: '책', movie: '영화', drama: '드라마', documentary: '다큐' }
const TYPE_UNIT: Record<ItemType, string> = { book: '권', movie: '편', drama: '편', documentary: '편' }

const NATIVE_COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']

/** '책 2권 · 영화 1편'. spelled면 열 개까지는 우리말 수로 — '책 두 권 · 영화 한 편' */
export function typeSummary(entries: AnthologyEntry[], opts: { spelled?: boolean } = {}): string {
  return TYPE_ORDER
    .map((t) => [t, entries.filter((e) => e.item_type === t).length] as const)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => (opts.spelled && n <= 10 ? `${TYPE_NAME[t]} ${NATIVE_COUNT[n]} ${TYPE_UNIT[t]}` : `${TYPE_NAME[t]} ${n}${TYPE_UNIT[t]}`))
    .join(' · ')
}

/** 명문장·명대사의 출처 — 'p.132', '3화' */
export function quoteSource(q: Pick<AnthologyQuote, 'page_number' | 'episode_number'>): string {
  if (q.page_number) return `p.${q.page_number}`
  if (q.episode_number) return `${q.episode_number}화`
  return ''
}

/** 감상을 문단으로 — 줄바꿈마다 한 문단, 빈 줄은 한 칸 띄움(여러 개가 이어져도 한 칸) */
export function paragraphs(text: string): string[] {
  const out: string[] = []
  for (const line of text.replace(/\r/g, '').trim().split('\n')) {
    const t = line.trim()
    if (!t && (out.length === 0 || out[out.length - 1] === '')) continue
    out.push(t)
  }
  return out
}

/** 최근 고친 날 — '오늘', '어제', '12월 3일', '2025년 12월 3일' */
export function editedLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(now) - day(d)) / 86400000)
  if (diff === 0) return '오늘'
  if (diff === 1) return '어제'
  return d.getFullYear() === now.getFullYear()
    ? `${d.getMonth() + 1}월 ${d.getDate()}일`
    : `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
}
