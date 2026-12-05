import type { ProjectTocNode, TocMovePlacement } from '@/shared/project'

export type TocMoveDirection = 'up' | 'down' | 'in' | 'out'

interface TocLocation {
  list: ProjectTocNode[]
  index: number
  parent: ProjectTocNode | null
}

function locate(
  list: ProjectTocNode[],
  nodeId: string,
  parent: ProjectTocNode | null,
): TocLocation | null {
  for (let index = 0; index < list.length; index += 1) {
    const node = list[index]
    if (!node) continue
    if (node.id === nodeId) return { list, index, parent }
    if (node.children?.length) {
      const found = locate(node.children, nodeId, node)
      if (found) return found
    }
  }
  return null
}

/**
 * 项目树键盘移动：Alt+↑/↓ 在兄弟间移动，Alt+→ 移入前一个文件夹，
 * Alt+← 移出到父节点之后。返回 null 表示该方向不可移动。
 */
export function keyboardTocPlacement(
  toc: ProjectTocNode[],
  nodeId: string,
  direction: TocMoveDirection,
): TocMovePlacement | null {
  const loc = locate(toc, nodeId, null)
  if (!loc) return null
  const { list, index, parent } = loc

  if (direction === 'up') {
    const prev = list[index - 1]
    return prev ? { kind: 'before', targetId: prev.id } : null
  }
  if (direction === 'down') {
    const next = list[index + 1]
    return next ? { kind: 'after', targetId: next.id } : null
  }
  if (direction === 'in') {
    const prev = list[index - 1]
    if (!prev || prev.mdPath) return null
    return { kind: 'inside', parentId: prev.id }
  }
  if (!parent) return null
  const parentLoc = locate(toc, parent.id, null)
  if (!parentLoc) return null
  return { kind: 'after', targetId: parent.id }
}
