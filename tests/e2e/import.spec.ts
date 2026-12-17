import { expect, test } from './fixtures'

test.describe('从 CHM 导入项目', () => {
  test('选择 CHM 与空目录后导入并打开新标签', async ({ page }) => {
    await page.addInitScript(() => {
      const settings = {
        theme: 'light',
        locale: 'zh-Hans',
        readerEncoding: 'auto',
        readerPageTheme: 'auto',
        chmCompilerPath: '',
        compileTempDir: '',
        recentMaxCount: 24,
      }
      let recents = []
      const explicit = {
        getAppMetadata: async () => ({
          platform: 'darwin',
          arch: 'x64',
          version: '0.3.0',
          electron: '41.2.0',
          node: '22',
          chrome: '142',
          userDataDir: '/tmp/chm-mock',
        }),
        getWindowState: async () => ({ maximized: false, fullscreen: false }),
        toggleMaximizeWindow: async () => ({ maximized: false }),
        getSettings: async () => settings,
        getRecent: async () => recents,
        addRecent: async (entry) => {
          recents = [{ ...entry, openedAt: new Date().toISOString() }, ...recents]
          return recents
        },
        clearRecent: async () => {
          recents = []
        },
        removeRecent: async () => recents,
        getWorkspaceSession: async () => ({ screen: 'home', activeTabId: null, tabs: [] }),
        loadProject: async (rootPath) => ({
          ok: true,
          rootPath,
          config: {
            version: 1,
            title: '导入样例',
            defaultPage: 'docs/index.md',
            language: 'zh-Hans',
            charset: 'utf-8',
            docsDir: 'docs',
            assetsDir: 'assets',
            toc: [],
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          activeMdPath: null,
        }),
        getCompilerStatus: async () => ({ available: true }),
        openChmDialog: async () => '/fake/sample.chm',
        openProjectDialog: async () => '/fake/imported-project',
        importChmToMarkdownProject: async () => ({
          ok: true,
          projectPath: '/fake/imported-project',
          title: '导入样例',
          pages: 5,
          assets: 0,
          warnings: [],
        }),
      }
      window.electronAPI = new Proxy(explicit, {
        get(target, key) {
          if (key in target) return target[key]
          if (typeof key === 'string' && key.startsWith('on')) return () => () => {}
          return async () => undefined
        },
      })
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
    await page.getByRole('button', { name: '从 CHM 导入项目' }).click()
    await expect(page.getByRole('tab', { name: /导入样例/ })).toBeVisible({ timeout: 10000 })
    await expect(page.getByText('已导入 5 个页面')).toBeVisible()
  })
})
