import { describe, expect, it, vi } from 'vitest'

import { buildChmPageUrl } from '@/lib/chm-url'
import {
  collectPageAnchors,
  parseTocSyncActive,
  TOC_SYNC_ACTIVE_CHANNEL,
} from '@/lib/chm-toc-sync'
import {
  clearFindInChmIframe,
  findInChmIframe,
  previewFindInChmIframe,
} from '@/lib/find-in-chm-iframe'
import { buildWorkspaceSession } from '@/lib/reader-persist'
import { findTocBreadcrumb, isProjectDocsRootNode } from '@/lib/toc-utils'
import {
  dedupeWorkspaceTabs,
  findTabByPath,
  formatWorkspaceTabLabel,
  normalizeWorkspacePath,
} from '@/lib/workspace-tabs'
import type { ChmTocItem } from '@/shared/electron'
import type { WorkspaceTab } from '@/types/workspace'

function readerTab(path: string, id: string, sessionId = id): WorkspaceTab {
  return {
    id,
    kind: 'reader',
    title: '手册',
    path,
    sessionId,
    entryInternalPath: '/index.html',
    entryFragment: 'top',
    toc: [],
    index: [],
  }
}

describe('workspace tabs', () => {
  it('normalizes separators and case on Windows and macOS', () => {
    expect(normalizeWorkspacePath('C:\\Docs\\A.chm\\', 'win32')).toBe('c:/docs/a.chm')
    expect(normalizeWorkspacePath('/Docs/A.chm/', 'darwin')).toBe('/docs/a.chm')
    expect(normalizeWorkspacePath('/Docs/A.chm/', 'linux')).toBe('/Docs/A.chm')
  })

  it('finds an already open tab by kind and path', () => {
    const tabs = [readerTab('C:\\a.chm', '1'), readerTab('D:\\b.chm', '2')]
    expect(findTabByPath(tabs, 'reader', 'c:/A.chm', 'win32')?.id).toBe('1')
    expect(findTabByPath(tabs, 'project', 'c:/A.chm', 'win32')).toBeUndefined()
  })

  it('labels reader tabs with the file name and project tabs with the title', () => {
    expect(formatWorkspaceTabLabel(readerTab('C:\\books\\guide.chm', '1'))).toBe('guide.chm')
    const project: WorkspaceTab = {
      id: 'p',
      kind: 'project',
      title: '  产品帮助  ',
      path: 'D:\\work\\help',
    }
    expect(formatWorkspaceTabLabel(project)).toBe('产品帮助')
    expect(formatWorkspaceTabLabel({ ...project, title: '   ' })).toBe('help')
  })

  it('drops duplicate restored tabs and closes the extra CHM session', () => {
    const close = vi.fn()
    const tabs = [
      readerTab('C:\\a.chm', 'keep', 's-keep'),
      readerTab('c:/a.chm', 'drop', 's-drop'),
    ]
    const out = dedupeWorkspaceTabs(tabs, 'win32', close)
    expect(out.map((t) => t.id)).toEqual(['keep'])
    expect(close).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledWith('s-drop')
  })
})

describe('workspace session persistence', () => {
  it('persists reader UI and falls back when it is missing', () => {
    const withUi = readerTab('C:\\a.chm', 'r1')
    withUi.kind = 'reader'
    if (withUi.kind === 'reader') {
      withUi.readerUi = {
        currentPath: '/ch/1.html',
        currentFragment: 's',
        sidePanel: 'search',
        zoomPercent: 125,
        widthMode: 'fit',
        scrollRatio: 0.4,
      }
    }
    const project: WorkspaceTab = {
      id: 'p1',
      kind: 'project',
      title: '项目',
      path: 'D:\\proj',
    }
    const session = buildWorkspaceSession('workspace', 'r1', [withUi, project, readerTab('D:\\b.chm', 'r2')])
    expect(session.screen).toBe('workspace')
    expect(session.activeTabId).toBe('r1')
    expect(session.tabs[0]).toMatchObject({
      kind: 'reader',
      currentPath: '/ch/1.html',
      sidePanel: 'search',
      zoomPercent: 125,
      widthMode: 'fit',
      scrollRatio: 0.4,
    })
    expect(session.tabs[1]).toEqual({
      kind: 'project',
      id: 'p1',
      title: '项目',
      path: 'D:\\proj',
    })
    expect(session.tabs[2]).toMatchObject({
      kind: 'reader',
      currentPath: '/index.html',
      currentFragment: 'top',
      sidePanel: 'toc',
      zoomPercent: 100,
      widthMode: 'full',
    })
  })
})

describe('toc helpers', () => {
  const toc: ChmTocItem[] = [
    {
      title: '入门',
      path: '/intro.html',
      children: [
        { title: '安装', path: '/intro.html', fragment: 'install' },
        { title: '空文件夹', path: '' },
      ],
    },
  ]

  it('recognizes the docs root folder and ignores pages', () => {
    expect(
      isProjectDocsRootNode({ id: '1', title: 'docs', dirPath: 'docs' }, { docsDir: 'docs' }),
    ).toBe(true)
    expect(
      isProjectDocsRootNode(
        { id: '2', title: '首页', dirPath: 'docs', mdPath: 'docs/index.md' },
        { docsDir: 'docs' },
      ),
    ).toBe(false)
  })

  it('builds a breadcrumb for the current page and fragment', () => {
    expect(findTocBreadcrumb(toc, '/intro.html', 'install').map((n) => n.title)).toEqual([
      '入门',
      '安装',
    ])
    expect(findTocBreadcrumb(toc, '/missing.html', '')).toEqual([])
    expect(findTocBreadcrumb(toc, '/intro.html', '').map((n) => n.title)).toEqual(['入门'])
  })

  it('collects unique anchors on the current page', () => {
    expect(collectPageAnchors(toc, '/intro.html')).toEqual(['install'])
    expect(collectPageAnchors(toc, '/other.html')).toEqual([])
  })
})

describe('chm page url and toc sync messages', () => {
  it('builds a chm: url with a fragment', () => {
    const sessionId = 'a'.repeat(32)
    const href = buildChmPageUrl(sessionId, 'docs/a.html', 'sec')
    expect(href.startsWith(`chm://${sessionId}/docs/a.html`)).toBe(true)
    expect(href.endsWith('#sec')).toBe(true)
    expect(buildChmPageUrl(sessionId, '/already.html')).not.toContain('#')
  })

  it('parses only toc-active messages', () => {
    expect(
      parseTocSyncActive({
        channel: TOC_SYNC_ACTIVE_CHANNEL,
        anchor: 'a',
        scrollRatio: 0.42,
      }),
    ).toEqual({ anchor: 'a', scrollRatio: 0.42 })
    expect(
      parseTocSyncActive({ channel: TOC_SYNC_ACTIVE_CHANNEL, anchor: 'a' }),
    ).toEqual({ anchor: 'a', scrollRatio: null })
    expect(parseTocSyncActive({ channel: TOC_SYNC_ACTIVE_CHANNEL })).toEqual({
      anchor: null,
      scrollRatio: null,
    })
    expect(parseTocSyncActive({ channel: 'other', anchor: 'a' })).toBeNull()
    expect(parseTocSyncActive(null)).toBeNull()
  })
})

describe('in-page find bridge', () => {
  function fakeFrame() {
    const messages: unknown[] = []
    const iframe = {
      focus: () => undefined,
      contentWindow: {
        focus: () => undefined,
        postMessage: (data: unknown) => {
          messages.push(data)
        },
      },
    }
    return { iframe: iframe as unknown as HTMLIFrameElement, messages }
  }

  it('posts a find request and ignores a blank query', () => {
    const { iframe, messages } = fakeFrame()
    findInChmIframe(iframe, '  你好  ', true)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      channel: 'chm-assistant-find',
      query: '你好',
      forward: true,
    })
    findInChmIframe(iframe, '   ', true)
    expect(messages).toHaveLength(1)
  })

  it('posts preview and clear messages', () => {
    const { iframe, messages } = fakeFrame()
    previewFindInChmIframe(iframe, 'kw')
    clearFindInChmIframe(iframe)
    expect(messages).toEqual([
      { channel: 'chm-assistant-find-preview', query: 'kw' },
      { channel: 'chm-assistant-find-clear' },
    ])
    previewFindInChmIframe(null, 'kw')
    clearFindInChmIframe(null)
  })
})
