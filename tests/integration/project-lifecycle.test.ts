import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { markdownToCompileHtmlBody } from '../../electron/chm-build/md-to-html'
import { createProjectInDirectory } from '../../electron/project-bootstrap'
import { readUtf8NoBom, writeUtf8NoBom } from '../../electron/project-fs'
import {
  importResourcesToProject,
  resolveProjectResourceRef,
} from '../../electron/project-resources'
import {
  createMarkdownPage,
  createProjectFolder,
  deleteProjectTocNode,
  loadProject,
  readProjectMarkdown,
  refreshProjectToc,
  renameProjectTocNode,
  writeProjectMarkdown,
} from '../../electron/project-service'
import { makeTempDir, removeTempDir } from '../helpers/temp-dir'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeTempDir(dir)
  }
})

function newRoot(): string {
  const dir = makeTempDir('chm-project-')
  dirs.push(dir)
  return dir
}

describe('project lifecycle', () => {
  it('creates, loads, edits, and refuses a second project in the same folder', () => {
    const root = newRoot()
    expect(createProjectInDirectory(root, '产品手册')).toEqual({ ok: true })

    const loaded = loadProject(root)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.config.title).toBe('产品手册')
    expect(loaded.config.defaultPage).toBe('docs/index.md')
    expect(loaded.activeMdPath).toBe('docs/index.md')

    const markdown = readProjectMarkdown(root, 'docs/index.md')
    expect(markdown.ok).toBe(true)
    if (!markdown.ok) return
    expect(markdown.content.startsWith('# 产品手册')).toBe(true)
    expect(markdown.content.includes('\uFEFF')).toBe(false)

    const indexBytes = fs.readFileSync(path.join(root, 'docs', 'index.md'))
    expect(indexBytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(false)

    expect(writeProjectMarkdown(root, 'docs/index.md', '# 改过的首页\n')).toEqual({ ok: true })
    const reread = readProjectMarkdown(root, 'docs/index.md')
    expect(reread.ok && reread.content).toBe('# 改过的首页\n')

    expect(createProjectInDirectory(root, '再次创建').ok).toBe(false)
  })

  it('strips a UTF-8 BOM when reading and reports missing or invalid projects', () => {
    const root = newRoot()
    const file = path.join(root, 'bom.txt')
    fs.writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('正文', 'utf8')]))
    expect(readUtf8NoBom(file)).toBe('正文')

    expect(loadProject(root)).toMatchObject({ ok: false, code: 'NOT_FOUND' })
    writeUtf8NoBom(path.join(root, 'chm-assistant.chmproj'), '{ "version": 2 }\n')
    expect(loadProject(root)).toMatchObject({ ok: false, code: 'INVALID' })
  })

  it('adds a folder and page, renames it, refreshes from disk, then deletes it', () => {
    const root = newRoot()
    expect(createProjectInDirectory(root, '手册').ok).toBe(true)
    const loaded = loadProject(root)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return

    const folder = createProjectFolder(root, loaded.config, '章节/一')
    expect(folder.ok).toBe(true)
    if (!folder.ok) return
    expect(folder.dirPath).toBe('docs/章节_一')
    expect(fs.statSync(path.join(root, 'docs', '章节_一')).isDirectory()).toBe(true)

    const page = createMarkdownPage(root, folder.config, '安装说明')
    expect(page.ok).toBe(true)
    if (!page.ok) return
    expect(page.mdPath.endsWith('.md')).toBe(true)
    expect(fs.existsSync(path.join(root, page.mdPath))).toBe(true)

    const created = page.config.toc.find((node) => node.mdPath === page.mdPath)
    expect(created?.id).toBeTruthy()
    const renamed = renameProjectTocNode(root, page.config, created!.id, '安装指南')
    expect(renamed.ok).toBe(true)
    if (!renamed.ok) return
    expect(renamed.config.toc.find((node) => node.id === created!.id)?.title).toBe('安装指南')

    writeUtf8NoBom(path.join(root, 'docs', 'extra.md'), '# 磁盘上的新页\n')
    const refreshed = refreshProjectToc(root, renamed.config)
    expect(refreshed.toc.some((node) => node.mdPath === 'docs/extra.md')).toBe(true)

    const removed = deleteProjectTocNode(root, refreshed, created!.id)
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    expect(removed.deletedMdPaths).toContain(page.mdPath)
    expect(fs.existsSync(path.join(root, page.mdPath))).toBe(false)
    expect(loadProject(root).ok).toBe(true)
  })

  it('imports a resource and rewrites the markdown reference for the build', () => {
    const root = newRoot()
    expect(createProjectInDirectory(root, '带图手册').ok).toBe(true)
    const loaded = loadProject(root)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return

    const source = path.join(root, 'pic.png')
    fs.writeFileSync(source, Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    const imported = importResourcesToProject(root, loaded.config, [source])
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect(imported.paths).toEqual(['assets/pic.png'])
    expect(imported.markdownSnippets).toEqual(['![](assets/pic.png)'])
    expect(fs.existsSync(path.join(root, 'assets', 'pic.png'))).toBe(true)

    const resolved = resolveProjectResourceRef(root, 'docs/index.md', '../assets/pic.png')
    expect(resolved).toBe('assets/pic.png')
    const html = markdownToCompileHtmlBody(
      '![图](../assets/pic.png)\n',
      root,
      'docs/index.md',
      new Map([['assets/pic.png', 'assets/pic.png']]),
    )
    expect(html).toContain('src="assets/pic.png"')
  })
})
