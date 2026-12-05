import { describe, expect, it } from 'vitest'

import {
  isAbsoluteFilePath,
  isBoundedString,
  isChmInternalPath,
  isLocaleMode,
  isSafeExternalUrl,
  isSafeRelativePath,
  isSessionId,
  isThemeMode,
  isValidMovePlacement,
  isValidProjectConfig,
  isValidSourcePaths,
  isValidToc,
  isValidWorkspaceSession,
} from '../../electron/ipc-validate'

const validConfig = {
  version: 1,
  title: '帮助文档',
  language: 'zh-Hans',
  charset: 'utf-8',
  defaultPage: 'index.md',
  createdAt: '2026-01-01T00:00:00.000Z',
  toc: [{ id: 'n1', title: '首页', mdPath: 'index.md' }],
}

describe('ipc-validate', () => {
  it('accepts absolute file paths only', () => {
    expect(isAbsoluteFilePath('D:\\docs\\a.md')).toBe(true)
    expect(isAbsoluteFilePath('/home/user/a.md')).toBe(true)
    expect(isAbsoluteFilePath('\\\\server\\share\\a.md')).toBe(true)
    expect(isAbsoluteFilePath('relative/a.md')).toBe(false)
    expect(isAbsoluteFilePath('D:a.md')).toBe(false)
    expect(isAbsoluteFilePath('')).toBe(false)
  })

  it('rejects unsafe relative paths', () => {
    expect(isSafeRelativePath('docs/a.md')).toBe(true)
    expect(isSafeRelativePath('docs\\sub\\a.md')).toBe(true)
    expect(isSafeRelativePath('/abs/a.md')).toBe(false)
    expect(isSafeRelativePath('C:\\a.md')).toBe(false)
    expect(isSafeRelativePath('../a.md')).toBe(false)
    expect(isSafeRelativePath('a/../../b.md')).toBe(false)
  })

  it('validates CHM internal paths and session ids', () => {
    expect(isChmInternalPath('/docs/a.html')).toBe(true)
    expect(isChmInternalPath('/docs/../a.html')).toBe(false)
    expect(isSessionId('9d7f1c2a-1111-4c2b-8d3e-1234567890ab')).toBe(true)
    expect(isSessionId('short')).toBe(false)
    expect(isSessionId('bad id!')).toBe(false)
  })

  it('limits external urls to http(s) and mailto', () => {
    expect(isSafeExternalUrl('https://example.com/a')).toBe(true)
    expect(isSafeExternalUrl('mailto:a@b.c')).toBe(true)
    expect(isSafeExternalUrl('file:///C:/Windows')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
  })

  it('validates enums and bounded strings', () => {
    expect(isThemeMode('dark')).toBe(true)
    expect(isThemeMode('blue')).toBe(false)
    expect(isLocaleMode('zh-Hant')).toBe(true)
    expect(isLocaleMode('fr')).toBe(false)
    expect(isBoundedString('x'.repeat(10), 10)).toBe(true)
    expect(isBoundedString('x'.repeat(11), 10)).toBe(false)
    expect(isBoundedString('', 10, 1)).toBe(false)
  })

  it('validates project config and toc', () => {
    expect(isValidProjectConfig(validConfig)).toBe(true)
    expect(isValidProjectConfig({ ...validConfig, charset: 'gbk' })).toBe(false)
    expect(isValidProjectConfig({ ...validConfig, version: 2 })).toBe(false)
    expect(
      isValidProjectConfig({
        ...validConfig,
        toc: [{ id: 'n1', title: 'x', mdPath: '../escape.md' }],
      }),
    ).toBe(false)
    expect(
      isValidToc([{ id: 'n1', title: 'x', children: [{ id: 'n2', title: 'y' }] }]),
    ).toBe(true)
    let deep: { id: string; title: string; children?: unknown[] } = {
      id: 'leaf',
      title: 'leaf',
    }
    for (let i = 0; i < 20; i += 1) {
      deep = { id: `n${i}`, title: `n${i}`, children: [deep] }
    }
    expect(isValidToc([deep])).toBe(false)
  })

  it('validates move placements', () => {
    expect(isValidMovePlacement({ kind: 'before', targetId: 'a' })).toBe(true)
    expect(isValidMovePlacement({ kind: 'inside', parentId: 'a' })).toBe(true)
    expect(isValidMovePlacement({ kind: 'inside', targetId: 'a' })).toBe(false)
    expect(isValidMovePlacement({ kind: 'after' })).toBe(false)
  })

  it('validates workspace sessions and source paths', () => {
    expect(isValidWorkspaceSession(null)).toBe(true)
    expect(isValidWorkspaceSession({ tabs: [{ id: 't1' }] })).toBe(true)
    expect(isValidWorkspaceSession({ tabs: 'nope' })).toBe(false)
    expect(isValidWorkspaceSession({ blob: 'x'.repeat(1_100_000) })).toBe(false)
    expect(isValidSourcePaths(['D:\\a.png', '/home/b.png'])).toBe(true)
    expect(isValidSourcePaths(['relative.png'])).toBe(false)
    expect(isValidSourcePaths([])).toBe(false)
  })
})
