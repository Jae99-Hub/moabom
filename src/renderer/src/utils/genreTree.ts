// 장르 나무 — 작품의 장르 글('한국>드라마, 가족')을 종류별 나무로 묶는다.
// 왼쪽 메뉴(Sidebar)와 시안 I의 메뉴가 함께 쓴다.
import type { Item } from '../types'

export type GenreNode = {
  itemIds: Set<number>
  path: string
  children: Map<string, GenreNode>
}

/** 장르 글을 길 목록으로: '한국>드라마, 가족' → [['한국','드라마'], ['가족']] */
export function genrePaths(genre: string | null | undefined): string[][] {
  if (!genre) return []
  return genre
    .split(',')
    .map((p) => p.trim().split('>').map((s) => s.trim()).filter(Boolean))
    .filter((p) => p.length > 0)
}

export function buildForest(items: Item[], itemType: string): Map<string, GenreNode> {
  const forest = new Map<string, GenreNode>()
  items
    .filter((item) => item.item_type === itemType && item.genre)
    .forEach((item) => {
      genrePaths(item.genre).forEach((path) => {
        let cur = forest
        let fullPath = ''
        path.forEach((seg, i) => {
          fullPath = i === 0 ? seg : `${fullPath}>${seg}`
          if (!cur.has(seg)) cur.set(seg, { itemIds: new Set(), path: fullPath, children: new Map() })
          cur.get(seg)!.itemIds.add(item.id)
          cur = cur.get(seg)!.children
        })
      })
    })
  return forest
}

export function sortedNodes(map: Map<string, GenreNode>): [string, GenreNode][] {
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, 'ko'))
}
