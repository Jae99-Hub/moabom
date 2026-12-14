import { describe, it, expect } from 'vitest'
import { toggleType } from './typePicker'

describe('toggleType', () => {
  it('마지막 하나를 끄려 하면 막는다', () => {
    expect(toggleType(['book'], 'book')).toEqual({ next: ['book'], blocked: true })
  })
  it('켜면 ALL_TYPES 순서로 들어간다', () => {
    expect(toggleType(['book'], 'movie')).toEqual({ next: ['book', 'movie'], blocked: false })
    expect(toggleType(['documentary', 'book'], 'drama')).toEqual({ next: ['book', 'drama', 'documentary'], blocked: false })
  })
  it('둘 이상일 때 끄면 빠진다', () => {
    expect(toggleType(['book', 'movie'], 'book')).toEqual({ next: ['movie'], blocked: false })
  })
})
