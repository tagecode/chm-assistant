import { describe, expect, it } from 'vitest'

import { keyboardTocPlacement } from '@/lib/toc-move'
import type { ProjectTocNode } from '@/shared/project'

const toc: ProjectTocNode[] = [
  { id: 'a', title: 'A', mdPath: 'docs/a.md' },
  {
    id: 'folder',
    title: 'Folder',
    children: [
      { id: 'b', title: 'B', mdPath: 'docs/b.md' },
      { id: 'c', title: 'C', mdPath: 'docs/c.md' },
    ],
  },
  { id: 'd', title: 'D', mdPath: 'docs/d.md' },
]

describe('keyboardTocPlacement', () => {
  it('上下移动在兄弟节点之间插入', () => {
    expect(keyboardTocPlacement(toc, 'a', 'down')).toEqual({
      kind: 'after',
      targetId: 'folder',
    })
    expect(keyboardTocPlacement(toc, 'd', 'up')).toEqual({
      kind: 'before',
      targetId: 'folder',
    })
  })

  it('到边界时返回 null', () => {
    expect(keyboardTocPlacement(toc, 'a', 'up')).toBeNull()
    expect(keyboardTocPlacement(toc, 'd', 'down')).toBeNull()
  })

  it('Alt+→ 移入前一个文件夹，前一个不是文件夹则不可用', () => {
    expect(keyboardTocPlacement(toc, 'b', 'in')).toBeNull()
    expect(keyboardTocPlacement(toc, 'd', 'in')).toEqual({
      kind: 'inside',
      parentId: 'folder',
    })
  })

  it('Alt+← 移出到父节点之后，顶层不可移出', () => {
    expect(keyboardTocPlacement(toc, 'b', 'out')).toEqual({
      kind: 'after',
      targetId: 'folder',
    })
    expect(keyboardTocPlacement(toc, 'a', 'out')).toBeNull()
  })
})
