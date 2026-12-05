import { describe, expect, it } from 'vitest'

import { highlightSegments } from '../../src/lib/highlight'

describe('search result highlighting', () => {
  it('marks every case-insensitive occurrence', () => {
    expect(highlightSegments('Chm Assistant chm', 'chm')).toEqual([
      { text: 'Chm', hit: true },
      { text: ' Assistant ', hit: false },
      { text: 'chm', hit: true },
    ])
  })

  it('returns the whole text when the query is empty or missing', () => {
    expect(highlightSegments('帮助文档', '')).toEqual([{ text: '帮助文档', hit: false }])
    expect(highlightSegments('帮助文档', '   ')).toEqual([{ text: '帮助文档', hit: false }])
    expect(highlightSegments('帮助文档', '不存在')).toEqual([{ text: '帮助文档', hit: false }])
  })

  it('handles adjacent and repeated hits', () => {
    expect(highlightSegments('aaa', 'aa')).toEqual([
      { text: 'aa', hit: true },
      { text: 'a', hit: false },
    ])
  })
})
