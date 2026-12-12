// 작품마다 적어 둔 문장을 한 번씩만 불러 두고 같이 쓴다.
// 문장을 고치면(quotesVersion이 바뀌면) 다시 불러온다.
import { useEffect, useReducer } from 'react'
import { useStore } from '../../store/useStore'
import type { Quote } from '../../types'

const cache = new Map<number, Quote[]>()
let cacheVersion = -1

export function useItemQuotes(ids: number[]): Map<number, Quote[]> {
  const version = useStore((s) => s.quotesVersion)
  const [, redraw] = useReducer((x: number) => x + 1, 0)
  if (version !== cacheVersion) { cache.clear(); cacheVersion = version }
  const key = ids.join(',')

  useEffect(() => {
    const missing = ids.filter((id) => !cache.has(id))
    if (missing.length === 0) return
    let alive = true
    void Promise.all(missing.map((id) =>
      window.api.quotes.getByItemId(id)
        .then((list) => { cache.set(id, list) })
        .catch(() => { cache.set(id, []) }),
    )).then(() => { if (alive) redraw() })
    return () => { alive = false }
    // ids는 key로 비교한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])

  return cache
}

/** 그 작품에서 가장 나중에 적은 문장 */
export const lastQuote = (map: Map<number, Quote[]>, id: number): Quote | undefined => {
  const list = map.get(id)
  return list && list.length ? list[list.length - 1] : undefined
}
