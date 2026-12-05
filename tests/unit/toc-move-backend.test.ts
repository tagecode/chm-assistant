import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { deleteTocNode, moveTocNode, restoreDeletedProjectNode } from '../../electron/project-toc'

describe('moveTocNode', () => {
  it('moves a page after its next sibling', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toc-move-'))
    const config = {
      version: 1 as const,
      title: 'x',
      language: 'zh-Hans',
      charset: 'utf-8' as const,
      defaultPage: 'docs/a.md',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      toc: [
        { id: 'a', title: 'A', mdPath: 'docs/a.md' },
        { id: 'folder', title: 'F', children: [{ id: 'c', title: 'C', mdPath: 'docs/c.md' }] },
        { id: 'b', title: 'B', mdPath: 'docs/b.md' },
        { id: 'd', title: 'D', mdPath: 'docs/d.md' },
      ],
    }
    fs.writeFileSync(path.join(root, 'chm-assistant.chmproj'), JSON.stringify(config))
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
    for (const f of ['a', 'b', 'c', 'd']) fs.writeFileSync(path.join(root, 'docs', `${f}.md`), '# x')
    const res = moveTocNode(root, config as never, 'a', { kind: 'after', targetId: 'folder' })
    if (res.ok) console.log('RESULT', res.config.toc.map((n) => n.id))
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.config.toc.map((n) => n.id)).toEqual(['folder', 'a', 'b', 'd'])
  })
})

describe('deleteTocNode undo', () => {
  it('moves files to the trash folder and restores them with the old config', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toc-undo-'))
    const config = {
      version: 1 as const,
      title: 'x',
      language: 'zh-Hans',
      charset: 'utf-8' as const,
      defaultPage: 'docs/a.md',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      toc: [
        { id: 'a', title: 'A', mdPath: 'docs/a.md' },
        { id: 'b', title: 'B', mdPath: 'docs/b.md' },
      ],
    }
    fs.writeFileSync(path.join(root, 'chm-assistant.chmproj'), JSON.stringify(config))
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
    fs.writeFileSync(path.join(root, 'docs/a.md'), '# a')
    fs.writeFileSync(path.join(root, 'docs/b.md'), '# b')

    const removed = deleteTocNode(root, config as never, 'a')
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    expect(fs.existsSync(path.join(root, 'docs/a.md'))).toBe(false)
    expect(removed.trashDir && fs.existsSync(path.join(root, 'docs/a.md'))).toBe(false)

    const restored = restoreDeletedProjectNode(root, config as never, removed.trashDir!, removed.deletedMdPaths)
    expect(restored.ok).toBe(true)
    expect(fs.existsSync(path.join(root, 'docs/a.md'))).toBe(true)
    const saved = JSON.parse(fs.readFileSync(path.join(root, 'chm-assistant.chmproj'), 'utf8'))
    expect(saved.toc.map((n: { id: string }) => n.id)).toEqual(['a', 'b'])
  })
})
