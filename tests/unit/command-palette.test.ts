import { describe, expect, it } from 'vitest'

import { interpolate } from '@/i18n/i18n-context'
import { filterCommandPaletteItems } from '@/lib/command-palette'
import type { CommandPaletteItem } from '@/components/command-palette'

function item(patch: Partial<CommandPaletteItem> & { id: string }): CommandPaletteItem {
  return { group: 'actions', label: patch.id, run: () => {}, ...patch }
}

describe('interpolate', () => {
  it('replaces named placeholders with string and numeric values', () => {
    expect(interpolate('已扫描 {scanned}/{total} 页…', { scanned: 3, total: 10 })).toBe(
      '已扫描 3/10 页…',
    )
  })

  it('keeps unknown placeholders untouched', () => {
    expect(interpolate('{missing} 与 {present}', { present: 'ok' })).toBe('{missing} 与 ok')
  })

  it('returns the template unchanged when no vars are provided', () => {
    expect(interpolate('编译成功')).toBe('编译成功')
  })
})

describe('filterCommandPaletteItems', () => {
  const items = [
    item({ id: 'open-chm', label: '打开 CHM 文件', shortcut: '⌘O' }),
    item({ id: 'save', label: '保存', hint: '写入当前 Markdown 页面' }),
    item({ id: 'tab-1', group: 'tabs', label: 'guide.chm', hint: '/docs/guide.chm' }),
  ]

  it('returns every item for an empty query', () => {
    expect(filterCommandPaletteItems(items, '   ')).toHaveLength(3)
  })

  it('matches labels and hints case-insensitively', () => {
    expect(filterCommandPaletteItems(items, 'CHM').map((x) => x.id)).toEqual([
      'open-chm',
      'tab-1',
    ])
    expect(filterCommandPaletteItems(items, '/DOCS/').map((x) => x.id)).toEqual(['tab-1'])
  })

  it('returns an empty list when nothing matches', () => {
    expect(filterCommandPaletteItems(items, '不存在')).toEqual([])
  })
})
