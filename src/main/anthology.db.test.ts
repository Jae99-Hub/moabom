import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

// 작품집 저장(데스크톱 DB) — 실제 database.ts를 sql.js로 돌린다. 데이터 폴더는 테스트마다 새 임시 폴더.
// 실제 기록·클라우드에는 닿지 않는다.
const env = vi.hoisted(() => ({ dir: '' }))
vi.mock('electron', () => ({ app: { getPath: () => env.dir } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))

type DbModule = typeof import('./database')
let db: DbModule

const UID = 'user-a'
const OTHER = 'user-b'
const A1 = '11111111-1111-4111-8111-111111111111'
const A2 = '22222222-2222-4222-8222-222222222222'

function sql(query: string, params: Record<string, unknown> = {}): Record<string, unknown>[] {
  const stmt = db.__dbForTests().prepare(query)
  stmt.bind(params as never)
  const rows: Record<string, unknown>[] = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  return rows
}

function newItem(title: string, extra: Record<string, unknown> = {}) {
  return db.insertItem({
    title, original_title: null, item_type: 'book', cover_path: null, backdrop_path: null,
    author: null, publisher: null, isbn: null, page_count: null, current_page: 0,
    director: null, platform: null, tmdb_id: null, google_books_id: null, genre: null,
    year: null, overview: null, rating: null, status: 'want', review: null, read_date: null,
    deleted_at: null, ...extra,
  } as Parameters<DbModule['insertItem']>[0])
}

const entry = (title: string, review = '감상') => ({
  id: `e-${title}`, sourceItemId: 1, title, item_type: 'book', creator: null, year: null, date: null,
  review, reviewIncluded: true, quotes: [{ id: 'q1', sourceQuoteId: 1, text: '문장', page_number: 3, episode_number: null, included: true }],
})

/** 원래 기록(작품·감상·별점·명대사) 전체 — 한 글자라도 바뀌면 달라진다 */
function library(): string {
  return JSON.stringify([
    sql('SELECT id, title, review, rating, status, read_date, updated_at, is_dirty, is_deleted, server_id FROM items ORDER BY id'),
    sql('SELECT id, item_id, text, page_number, episode_number, note, updated_at, is_dirty, is_deleted FROM quotes ORDER BY id'),
  ])
}

async function reopen(): Promise<void> {
  db.flushSave()
  vi.resetModules()
  db = await import('./database')
  await db.initDatabase()
}

beforeEach(async () => {
  env.dir = mkdtempSync(join(tmpdir(), 'moabom-anth-'))
  vi.resetModules()
  db = await import('./database')
  await db.initDatabase()
})

afterEach(() => {
  db.flushSave()
  rmSync(env.dir, { recursive: true, force: true })
})

describe('작품집 저장', () => {
  it('저장한 작품집을 그대로 다시 불러오고, 껐다 켜도 남아 있다', async () => {
    db.setCurrentUserId(UID)
    expect(db.saveAnthology({ id: A1, title: '올해의 책', entries: [entry('데미안')] })).toBe(true)
    await reopen()
    db.setCurrentUserId(UID)
    const list = db.getAnthologies()
    expect(list).toHaveLength(1)
    expect(list[0].title).toBe('올해의 책')
    expect((list[0].entries[0] as { review: string }).review).toBe('감상')
  })

  it('작품집을 만들고 고치고 지워도 원래 감상·별점·명대사는 한 글자도 바뀌지 않는다', () => {
    db.setCurrentUserId(UID)
    const it1 = newItem('데미안', { review: '원래 감상', rating: 4.5, status: 'done' })
    db.insertQuote({ item_id: it1.id, text: '새는 알을 깨고 나온다', page_number: 98, episode_number: null, note: null } as never)
    const before = library()

    db.saveAnthology({ id: A1, title: '올해의 책', entries: [entry('데미안', '작품집에서 다듬은 감상')] })
    db.saveAnthology({ id: A1, title: '고친 제목', entries: [] })
    db.deleteAnthology(A1)
    db.restoreAnthology(A1)
    db.deleteAnthology(A1)
    db.purgeExpiredTrash(15, false)

    expect(library()).toBe(before)
  })

  it('계정마다 따로 — 다른 계정의 작품집은 보이지 않고 고칠 수도 없다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: 'A의 작품집', entries: [] })
    db.setCurrentUserId(OTHER)
    expect(db.getAnthologies()).toHaveLength(0)
    expect(db.saveAnthology({ id: A1, title: '덮어쓰기', entries: [] })).toBe(false)
    expect(db.deleteAnthology(A1)).toBe(false)
    db.setCurrentUserId(UID)
    expect(db.getAnthologies()[0].title).toBe('A의 작품집')
  })

  it('지우기는 휴지통 표시만 하고, 되돌리면 그대로 돌아온다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '올해의 책', entries: [entry('데미안')] })
    expect(db.deleteAnthology(A1)).toBe(true)
    expect(db.getAnthologies()).toHaveLength(0)
    expect(sql('SELECT is_deleted FROM anthologies WHERE id = :id', { ':id': A1 })[0].is_deleted).toBe(1)
    // 지운 작품집에는 늦게 도착한 저장이 쓰이지 않는다 (되살아나지 않게)
    expect(db.saveAnthology({ id: A1, title: '늦은 저장', entries: [] })).toBe(false)
    expect(db.restoreAnthology(A1)).toBe(true)
    expect(db.getAnthologies()[0].title).toBe('올해의 책')
  })

  it('UUID가 아닌 번호나 잘못된 글은 저장하지 않는다', () => {
    expect(db.saveAnthology({ id: 'not-a-uuid', title: 'x', entries: [] })).toBe(false)
    expect(db.saveAnthology({ id: A1, title: 'x', entries: 'oops' as unknown as unknown[] })).toBe(false)
    expect(sql('SELECT COUNT(*) n FROM anthologies')[0].n).toBe(0)
  })

  it('영구삭제는 휴지통에 있고 15일 지난 것만 — 살아 있는 작품집은 오래돼도 남는다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '지운 것', entries: [] })
    db.saveAnthology({ id: A2, title: '살아 있는 것', entries: [] })
    db.deleteAnthology(A1)
    db.markAnthologySynced(A1)
    db.markAnthologySynced(A2)
    sql(`UPDATE anthologies SET deleted_at = '2020-01-01 00:00:00.000', updated_at = '2020-01-01 00:00:00.000'`)
    db.purgeExpiredTrash(15, false)
    const left = sql('SELECT id FROM anthologies').map((r) => r.id)
    expect(left).toEqual([A2])
  })

  it('올리지 못한 삭제는 영구삭제하지 않는다 (다른 기기에 지운 것이 전해지도록)', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '지운 것', entries: [] })
    db.markAnthologySynced(A1)
    db.deleteAnthology(A1) // dirty
    sql(`UPDATE anthologies SET deleted_at = '2020-01-01 00:00:00.000'`)
    db.purgeExpiredTrash(15, false)
    expect(sql('SELECT COUNT(*) n FROM anthologies')[0].n).toBe(1)
  })
})

describe('로그인 없이 만든 작품집', () => {
  it("로그인 뒤 '로그인 없이 쓴 기록'에 함께 세고, 계정으로 옮기면 보이고 올릴 목록에 들어간다", () => {
    db.setCurrentUserId(null)
    db.saveAnthology({ id: A1, title: '로그인 전에 만든 것', entries: [] })
    db.setCurrentUserId(UID)
    expect(db.getAnthologies()).toHaveLength(0)
    expect(db.getOtherScopeInfo().anon).toBe(1)
    const r = db.importOtherScopeItems('anon')
    expect(r.imported).toBe(1)
    expect(db.getAnthologies().map((a) => a.title)).toEqual(['로그인 전에 만든 것'])
    expect(db.getDirtyAnthologies().map((a) => a.id)).toEqual([A1])
    expect(db.getOtherScopeInfo().anon).toBe(0)
  })
})

describe('작품집 동기화 (데스크톱 DB 쪽)', () => {
  it('고친 작품집만 올릴 목록에 나오고, 올리는 사이 또 고치면 다시 올린다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '하나', entries: [] })
    const [d] = db.getDirtyAnthologies()
    expect(d.id).toBe(A1)
    expect(Array.isArray(d.entries)).toBe(true)
    db.saveAnthology({ id: A1, title: '하나 (고침)', entries: [] }) // 올리는 사이 또 고침
    db.markAnthologySynced(A1, d.updated_at as string)
    expect(db.getDirtyAnthologies()).toHaveLength(1)
    db.markAnthologySynced(A1, db.getDirtyAnthologies()[0].updated_at as string)
    expect(db.getDirtyAnthologies()).toHaveLength(0)
  })

  it('로그인하지 않았으면 올릴 것이 없다', () => {
    db.setCurrentUserId(null)
    db.saveAnthology({ id: A1, title: '하나', entries: [] })
    expect(db.getDirtyAnthologies()).toHaveLength(0)
  })

  it('받은 작품집: 새것은 넣고, 이 기기에서 고치고 아직 안 올린 것은 덮어쓰지 않는다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '이 기기에서 고침', entries: [] })
    db.upsertAnthologiesFromCloud([
      { id: A1, user_id: UID, title: '클라우드 것', content: { v: 1, entries: [] }, updated_at: '2099-01-01T00:00:00+00:00' },
      { id: A2, user_id: UID, title: '다른 기기에서 만든 것', content: { v: 1, entries: [entry('수레바퀴 아래서')] },
        created_at: '2026-12-01T00:00:00+00:00', updated_at: '2026-12-01T00:00:00+00:00' },
    ])
    const list = db.getAnthologies()
    expect(list.find((a) => a.id === A1)?.title).toBe('이 기기에서 고침')
    expect(list.find((a) => a.id === A2)?.title).toBe('다른 기기에서 만든 것')
    expect(list.find((a) => a.id === A2)?.entries).toHaveLength(1)
  })

  it('받은 작품집: 올린 뒤에는 더 새로운 클라우드 것으로 바뀌고, 지운 것도 전해진다', () => {
    db.setCurrentUserId(UID)
    db.saveAnthology({ id: A1, title: '처음', entries: [] })
    db.markAnthologySynced(A1)
    db.upsertAnthologiesFromCloud([{ id: A1, user_id: UID, title: '다른 기기에서 고침', content: { v: 1, entries: [] }, updated_at: '2099-01-01T00:00:00+00:00' }])
    expect(db.getAnthologies()[0].title).toBe('다른 기기에서 고침')
    db.upsertAnthologiesFromCloud([{ id: A1, user_id: UID, title: '다른 기기에서 고침', is_deleted: true, deleted_at: '2099-01-02T00:00:00+00:00', updated_at: '2099-01-02T00:00:00+00:00' }])
    expect(db.getAnthologies()).toHaveLength(0)
  })

  it('다른 계정의 행은 받아도 넣지 않는다', () => {
    db.setCurrentUserId(UID)
    db.upsertAnthologiesFromCloud([{ id: A1, user_id: OTHER, title: '남의 것', updated_at: '2026-12-01T00:00:00+00:00' }])
    expect(sql('SELECT COUNT(*) n FROM anthologies')[0].n).toBe(0)
  })
})

describe('업데이트 전후 (작품집 표가 없던 예전 DB 파일)', () => {
  it('예전 DB를 열면 작품집 표만 새로 생기고, 작품·감상·별점·명대사 수와 내용·동기화 표시는 그대로다', async () => {
    // 예전 버전처럼 작품집 표가 없는 DB 파일을 만든다 (가상 기록)
    db.setCurrentUserId(UID)
    for (let i = 1; i <= 40; i++) {
      const it = newItem(`작품 ${i}`, {
        review: i % 3 ? `감상 ${i}` : null, rating: i % 4 ? (i % 5) + 0.5 : null, status: i % 2 ? 'done' : 'reading',
      })
      if (i % 2) db.insertQuote({ item_id: it.id, text: `명대사 ${i}`, page_number: i, episode_number: null, note: null } as never)
      if (i % 5 === 0) db.markItemSynced(it.id, 1000 + i, it.updated_at)
    }
    db.deleteItem(3)
    sql('DROP TABLE anthologies')
    db.flushSave()
    const path = join(env.dir, 'bookvault.db')
    writeFileSync(path, readFileSync(path)) // 예전 파일로 고정
    const before = library()
    const counts = (): unknown => sql(`SELECT
      (SELECT COUNT(*) FROM items WHERE is_deleted = 0) works,
      (SELECT COUNT(*) FROM items WHERE is_deleted = 0 AND review IS NOT NULL AND review != '') reviews,
      (SELECT COUNT(*) FROM items WHERE is_deleted = 0 AND rating IS NOT NULL) ratings,
      (SELECT COUNT(*) FROM quotes WHERE is_deleted = 0) quotes`)[0]
    const countsBefore = counts()

    await reopen() // 새 버전으로 연다
    db.setCurrentUserId(UID)

    expect(sql(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'anthologies'`)).toHaveLength(1)
    expect(library()).toBe(before)
    expect(counts()).toEqual(countsBefore)
    expect(countsBefore).toEqual({ works: 39, reviews: 27, ratings: 29, quotes: 19 }) // 3번(감상 없음·별점·명대사 있음)은 휴지통
    expect(db.getAnthologies()).toEqual([])

    // 기존 방식의 기록 추가·고치기·명대사·동기화 표시가 예전처럼 동작
    const added = newItem('새로 추가한 책', { review: '새 감상', rating: 5 })
    expect(db.getDirtyItems().some((r) => r.id === added.id)).toBe(true)
    db.updateItem(added.id, { rating: 4 })
    expect(db.getItemById(added.id)?.rating).toBe(4)
    db.insertQuote({ item_id: added.id, text: '새 명대사', page_number: 1, episode_number: null, note: null } as never)
    expect(db.getQuotesByItemId(added.id)).toHaveLength(1)
    db.markItemSynced(added.id, 9999, db.getItemById(added.id)!.updated_at)
    expect(db.getDirtyItems().some((r) => r.id === added.id)).toBe(false)
  })

  it('작품집이 없으면 자동 백업 지문이 예전과 같다 (업데이트만으로 백업이 새로 생기지 않음)', () => {
    db.setCurrentUserId(UID)
    newItem('데미안')
    const first = db.runAutoBackup()
    expect(first.success).toBe(true)
    expect(db.runAutoBackup().skipped).toBe(true)
    db.saveAnthology({ id: A1, title: '작품집', entries: [] })
    expect(db.runAutoBackup().skipped).toBeFalsy() // 작품집이 바뀌면 백업
  })
})
