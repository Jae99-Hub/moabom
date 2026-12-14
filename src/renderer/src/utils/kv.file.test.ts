import { describe, it, expect, vi, beforeEach } from 'vitest'

// 앱의 기기 파일 저장소 — 가짜 Filesystem으로 돌린다 (실제 파일에 닿지 않음)
const fs = vi.hoisted(() => ({
  files: new Map<string, string>(),
  calls: [] as string[],
  readdirError: null as unknown,
  statError: null as unknown,
  readError: null as unknown,
  deleteError: null as unknown,
  renameFails: 0, // 앞으로 몇 번의 이름 바꾸기가 실패할지
  renameNoOverwrite: false, // iOS FileManager.moveItem처럼 대상이 있으면 실패
}))

const notFound = (): Error => Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0008' })

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    readdir: async ({ path }: { path: string }) => {
      fs.calls.push(`readdir ${path}`)
      if (fs.readdirError) throw fs.readdirError
      const names = [...fs.files.keys()].filter((k) => k.startsWith(`${path}/`)).map((k) => k.slice(path.length + 1))
      if (names.length === 0) throw notFound()
      return { files: names.map((name) => ({ name })) }
    },
    stat: async ({ path }: { path: string }) => {
      fs.calls.push(`stat ${path}`)
      if (fs.statError) throw fs.statError
      return { type: 'directory', uri: path }
    },
    readFile: async ({ path }: { path: string }) => {
      fs.calls.push(`readFile ${path}`)
      if (fs.readError) throw fs.readError
      const v = fs.files.get(path)
      if (v === undefined) throw notFound()
      return { data: v }
    },
    writeFile: async ({ path, data }: { path: string; data: string }) => {
      fs.calls.push(`writeFile ${path}`)
      fs.files.set(path, data)
      return { uri: `file:///${path}` }
    },
    rename: async ({ from, to }: { from: string; to: string }) => {
      fs.calls.push(`rename ${from} -> ${to}`)
      if (fs.renameFails > 0) { fs.renameFails--; throw new Error('rename failed') }
      if (fs.renameNoOverwrite && fs.files.has(to)) throw new Error('file exists')
      const v = fs.files.get(from)
      if (v === undefined) throw notFound()
      fs.files.delete(from)
      fs.files.set(to, v)
    },
    deleteFile: async ({ path }: { path: string }) => {
      fs.calls.push(`deleteFile ${path}`)
      if (fs.deleteError) throw fs.deleteError
      if (!fs.files.delete(path)) throw notFound()
    },
  },
}))

vi.mock('./report', () => ({ reportProblem: vi.fn() }))
import { reportProblem } from './report'
import { createFileBackend, isNotFoundError, sideFileRe } from './kv'

beforeEach(() => {
  vi.mocked(reportProblem).mockClear()
  fs.files.clear(); fs.calls = []
  fs.readdirError = null; fs.statError = null; fs.readError = null; fs.deleteError = null
  fs.renameFails = 0; fs.renameNoOverwrite = false
})

describe('앱 기기 파일 저장소 — 읽기', () => {
  it('kv 폴더가 없으면 빈 것으로 본다', async () => {
    fs.readdirError = notFound()
    fs.statError = notFound()
    await expect(createFileBackend().loadAll()).resolves.toEqual({})
  })

  it('폴더가 없다는 오류가 아니면(폴더는 있음) 실패로 알린다 — 빈 목록으로 열지 않는다', async () => {
    fs.readdirError = Object.assign(new Error('The operation failed with an error.'), { code: 'OS-PLUG-FILE-0013' })
    await expect(createFileBackend().loadAll()).rejects.toThrow('The operation failed')
    expect(fs.calls).toContain('stat kv')
  })

  it('파일 하나라도 못 읽으면 실패로 알린다 (건너뛰지 않음)', async () => {
    fs.files.set('kv/moabom_items.json', '[{"id":1}]')
    fs.readError = new Error('io')
    await expect(createFileBackend().loadAll()).rejects.toThrow('io')
  })

  it('저장된 값을 키별로 읽고, 임시 파일과 망가진 파일 사본은 건너뛴다', async () => {
    fs.files.set('kv/moabom_items.json', '[{"id":1}]')
    fs.files.set('kv/visibleTypes.json', '["book"]')
    fs.files.set('kv/moabom_items.json.tmp', '[{"id":1},{"id"')
    fs.files.set('kv/moabom_quotes.corrupt-123.json', 'oops')
    await expect(createFileBackend().loadAll()).resolves.toEqual({ moabom_items: '[{"id":1}]', visibleTypes: '["book"]' })
  })

  it('JSON으로 읽히지 않는 파일은 덮어쓰기 전에 사본을 남긴다 (같은 내용이면 한 번만)', async () => {
    fs.files.set('kv/moabom_items.json', '[{"id":1},{"ti')
    const all = await createFileBackend().loadAll()
    expect(all.moabom_items).toBe('[{"id":1},{"ti')
    const copies = [...fs.files.keys()].filter((k) => /^kv\/moabom_items\.corrupt-\d+\.json$/.test(k))
    expect(copies).toHaveLength(1)
    expect(fs.files.get(copies[0])).toBe('[{"id":1},{"ti')
    await createFileBackend().loadAll() // 다시 열어도 사본이 늘지 않음
    expect([...fs.files.keys()].filter((k) => k.includes('.corrupt-'))).toHaveLength(1)
    // 개발자에게는 키 이름과 사실만 한 번 알린다 (기록 내용은 보내지 않음)
    expect(reportProblem).toHaveBeenCalledTimes(1)
    expect(reportProblem).toHaveBeenCalledWith('기기 저장소 망가진 파일', { code: 'corrupt-copy', message: 'moabom_items' })
    expect(JSON.stringify(vi.mocked(reportProblem).mock.calls)).not.toContain('"id"')
  })

  it('키 파일이 망가졌고 임시 파일도 있으면 둘 다 사본으로 남긴다 (다음 저장이 임시 파일을 덮어쓰기 전에)', async () => {
    fs.files.set('kv/moabom_items.json', '[{"id":1},{"ti')
    fs.files.set('kv/moabom_items.json.tmp', '[{"id":2}]')
    const all = await createFileBackend().loadAll()
    expect(all.moabom_items).toBe('[{"id":1},{"ti') // 키 파일 쪽을 쓴다
    const copies = [...fs.files.keys()].filter((k) => /^kv\/moabom_items\.corrupt-\d+\.json$/.test(k)).map((k) => fs.files.get(k))
    expect(copies.sort()).toEqual(['[{"id":1},{"ti', '[{"id":2}]'].sort())
    await createFileBackend().save('moabom_items', '[3]') // 다음 저장이 임시 파일을 덮어써도
    expect([...fs.files.values()]).toContain('[{"id":2}]') // 사본은 남아 있다
  })
})

describe('앱 기기 파일 저장소 — 지우고 바꾸는 사이에 꺼졌을 때', () => {
  it('키 파일이 없고 임시 파일만 있으면 임시 파일 내용을 쓰고 제자리로 옮긴다', async () => {
    fs.files.set('kv/moabom_items.json.tmp', '[{"id":7}]')
    await expect(createFileBackend().loadAll()).resolves.toEqual({ moabom_items: '[{"id":7}]' })
    expect(fs.files.get('kv/moabom_items.json')).toBe('[{"id":7}]')
    expect(fs.files.has('kv/moabom_items.json.tmp')).toBe(false)
  })

  it('둘 다 있으면 키 파일을 쓰고 남은 임시 파일은 지운다', async () => {
    fs.files.set('kv/moabom_items.json', '[{"id":1}]')
    fs.files.set('kv/moabom_items.json.tmp', '[{"id":2}]')
    await expect(createFileBackend().loadAll()).resolves.toEqual({ moabom_items: '[{"id":1}]' })
    expect(fs.files.has('kv/moabom_items.json.tmp')).toBe(false)
  })

  it('임시 파일만 있는데 반쪽짜리면 키로 쓰지 않고 파일은 그대로 둔다', async () => {
    fs.files.set('kv/moabom_items.json.tmp', '[{"id"')
    await expect(createFileBackend().loadAll()).resolves.toEqual({})
    expect(fs.files.has('kv/moabom_items.json.tmp')).toBe(true)
  })

  it('임시 파일·망가진 파일 사본은 따로 키가 되지 않는다', async () => {
    fs.files.set('kv/visibleTypes.json', '["book"]')
    fs.files.set('kv/visibleTypes.json.tmp', '["movie"]')
    fs.files.set('kv/moabom_items.corrupt-1.json', '[1]')
    fs.files.set('kv/moabom_items.corrupt-1.json.tmp', '[1]')
    const all = await createFileBackend().loadAll()
    expect(Object.keys(all)).toEqual(['visibleTypes'])
  })
})

describe('앱 기기 파일 저장소 — 쓰기', () => {
  it('임시 파일에 다 쓴 뒤 이름을 바꾼다', async () => {
    await createFileBackend().save('moabom_items', '[1]')
    expect(fs.calls).toEqual(['writeFile kv/moabom_items.json.tmp', 'rename kv/moabom_items.json.tmp -> kv/moabom_items.json'])
    expect(fs.files.get('kv/moabom_items.json')).toBe('[1]')
    expect(fs.files.has('kv/moabom_items.json.tmp')).toBe(false)
  })

  it('이름 바꾸기가 기존 파일을 덮지 못하면 기존 파일을 지우고 한 번 더 바꾼다', async () => {
    fs.files.set('kv/moabom_items.json', '[0]')
    fs.renameNoOverwrite = true
    await createFileBackend().save('moabom_items', '[1]')
    expect(fs.calls).toEqual([
      'writeFile kv/moabom_items.json.tmp',
      'rename kv/moabom_items.json.tmp -> kv/moabom_items.json',
      'deleteFile kv/moabom_items.json',
      'rename kv/moabom_items.json.tmp -> kv/moabom_items.json',
    ])
    expect(fs.files.get('kv/moabom_items.json')).toBe('[1]')
    expect(fs.files.has('kv/moabom_items.json.tmp')).toBe(false)
  })

  it('두 번째 이름 바꾸기도 실패하면 실패로 알린다 (새 값은 임시 파일에 남음)', async () => {
    fs.files.set('kv/moabom_items.json', '[0]')
    fs.renameFails = 2
    await expect(createFileBackend().save('moabom_items', '[1]')).rejects.toThrow('rename failed')
    expect(fs.files.get('kv/moabom_items.json.tmp')).toBe('[1]')
  })

  it('지우기는 임시 파일도 지운다 (남으면 지운 기록이 되살아남)', async () => {
    fs.files.set('kv/moabom_items.json', '[1]')
    fs.files.set('kv/moabom_items.json.tmp', '[2]')
    await createFileBackend().save('moabom_items', null)
    expect([...fs.files.keys()]).toEqual([])
    await expect(createFileBackend().loadAll()).resolves.toEqual({})
  })

  it('지우기: 이미 없으면 괜찮다', async () => {
    await expect(createFileBackend().save('moabom_items', null)).resolves.toBeUndefined()
  })

  it('지우기: 없어서가 아닌 실패는 그대로 알린다 (다시 시도하게)', async () => {
    fs.files.set('kv/moabom_items.json', '[1]')
    fs.deleteError = new Error('permission')
    await expect(createFileBackend().save('moabom_items', null)).rejects.toThrow('permission')
  })
})

describe('곁 파일 지우기 (계정 삭제)', () => {
  it('고른 키의 임시·망가진 사본만 지우고, 키 파일과 다른 파일은 그대로 둔다', async () => {
    const keep = [
      'kv/moabom_items.json', // 키 파일은 save(null)이 지운다 — 여기서는 건드리지 않음
      'kv/visibleTypes.json', 'kv/visibleTypes.json.tmp', 'kv/visibleTypes.corrupt-1.json',
      'kv/moabom_items_old.corrupt-1.json', 'kv/moabom_itemsX.json.tmp', 'kv/moabom_items.corrupt-x.json',
      'kv/appleHintShown.json', 'kv/notes.txt',
    ]
    const gone = [
      'kv/moabom_items.json.tmp', 'kv/moabom_items.corrupt-123.json', 'kv/moabom_items.corrupt-123.json.tmp',
      'kv/moabom_quotes.corrupt-9.json', 'kv/moabom_next_id.json.tmp', 'kv/moabom_anthologies.corrupt-1.json',
    ]
    for (const k of [...keep, ...gone]) fs.files.set(k, '1')
    await createFileBackend().purgeSideFiles!(['moabom_items', 'moabom_quotes', 'moabom_next_id', 'moabom_anthologies'])
    expect([...fs.files.keys()].sort()).toEqual(keep.sort())
  })

  it('kv 폴더가 없으면 할 일 없음, 다른 실패는 알린다', async () => {
    await expect(createFileBackend().purgeSideFiles!(['moabom_items'])).resolves.toBeUndefined()
    fs.files.set('kv/moabom_items.json.tmp', '1')
    fs.deleteError = new Error('permission')
    await expect(createFileBackend().purgeSideFiles!(['moabom_items'])).rejects.toThrow('permission')
  })

  it('패턴은 키 이름의 특수 문자를 글자 그대로 본다', () => {
    expect(sideFileRe('a.b').test('a.b.json.tmp')).toBe(true)
    expect(sideFileRe('a.b').test('aXb.json.tmp')).toBe(false)
    expect(sideFileRe('moabom_items').test('moabom_items.json')).toBe(false)
  })
})

describe('isNotFoundError', () => {
  it('플러그인의 없음 번호·문구만 없음으로 본다', () => {
    expect(isNotFoundError(notFound())).toBe(true)
    expect(isNotFoundError(new Error('Folder does not exist.'))).toBe(true)
    expect(isNotFoundError(new Error('disk full'))).toBe(false)
    expect(isNotFoundError(null)).toBe(false)
  })
})
