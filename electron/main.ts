import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import Store from 'electron-store'

import { registerAppUpdate } from './app-update'
import { registerChmProtocol } from './chm-protocol'
import {
  closeChmSession,
  closeAllChmSessions,
  getSessionRecord,
  openChmSession,
  readChmPagePlainText,
} from './chm-reader-service'
import {
  isChmEncodingPref,
  resolveEffectiveChmEncoding,
  withStoredChmEncoding,
} from './reader-encoding'
import { searchChmSessionAsync } from './chm-search'
import { getCompilerStatus } from './compiler-resolve'
import {
  getDialogLabels,
  rebuildApplicationMenu,
  sendAppMenuAction,
  type AppMenuAction,
} from './app-menu'
import { validateCompileTempDir } from './chm-build/compile-paths'
import { resolveProjectChmOutputPath } from './chm-build/compile-project'
import { createProjectInDirectory } from './project-bootstrap'
import {
  buildMarkdownPreviewHtml,
  compileProjectWithProgress,
  createMarkdownPage,
  createProjectFolder,
  deleteProjectTocNode,
  moveProjectTocNode,
  importProjectResources,
  listAssets,
  loadProject,
  readProjectMarkdown,
  refreshProjectToc,
  renameProjectTocNode,
  saveProject,
  writeProjectMarkdown,
} from './project-service'
import type { ChmProjectConfig, CompileLogLine, TocMovePlacement } from '../src/shared/project'
import { storeDefaults, type PersistedState } from './store-schema'
import type {
  LocaleMode,
  RecentEntry,
  ThemeMode,
  WorkspaceSession,
} from '../src/shared/electron'
import { clampRecentMaxCount } from '../src/shared/recent'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rendererDistPath = path.join(__dirname, '../dist/index.html')

function resolveWindowIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.png'),
    path.join(process.cwd(), 'build/icon.png'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return undefined
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'chm',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

const settingsStore = new Store<PersistedState>({
  name: 'chm-assistant',
  defaults: storeDefaults,
})

let mainWindow: BrowserWindow | null = null
const chmSearchAbortBySession = new Map<string, AbortController>()
/** 会话内临时覆盖的正文编码（选择「自动」时清除，回退到按文件记忆/全局默认） */
const sessionEncodingOverride = new Map<string, string>()

function resolveFileEncoding(filePath: string): string {
  return resolveEffectiveChmEncoding(
    { stored: settingsStore.get('readerEncodingByFile'), filePath },
    settingsStore.get('readerEncoding'),
  )
}

function resolveSessionEncoding(sessionId: string): string {
  const record = getSessionRecord(sessionId)
  return resolveEffectiveChmEncoding(
    {
      sessionOverride: sessionEncodingOverride.get(sessionId),
      stored: settingsStore.get('readerEncodingByFile'),
      filePath: record?.filePath,
    },
    settingsStore.get('readerEncoding'),
  )
}

function getRecentMaxCount(): number {
  return clampRecentMaxCount(settingsStore.get('recentMaxCount'))
}

function trimRecentList(max = getRecentMaxCount()): void {
  const recent = settingsStore.get('recent')
  if (recent.length > max) {
    settingsStore.set('recent', recent.slice(0, max))
  }
}

function pushRecent(entry: Omit<RecentEntry, 'openedAt'>): RecentEntry[] {
  const recent = [...settingsStore.get('recent')]
  const next = recent.filter(
    (item) => !(item.path === entry.path && item.type === entry.type),
  )
  next.unshift({ ...entry, openedAt: Date.now() })
  settingsStore.set('recent', next.slice(0, getRecentMaxCount()))
  return settingsStore.get('recent')
}

function sendMenuAction(action: AppMenuAction) {
  sendAppMenuAction(() => mainWindow, action)
}

function refreshApplicationMenu() {
  rebuildApplicationMenu(settingsStore.get('locale'), sendMenuAction)
}

function createMainWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1040,
    minHeight: 720,
    title: 'CHM Assistant',
    icon: resolveWindowIcon(),
    autoHideMenuBar: process.platform !== 'darwin' && app.isPackaged,
    backgroundColor: '#2a1f18',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow = window

  if (process.env.VITE_DEV_SERVER_URL) {
    void window.loadURL(process.env.VITE_DEV_SERVER_URL)
    window.webContents.openDevTools({ mode: 'detach' })
    return window
  }

  void window.loadFile(rendererDistPath)
  return window
}

function registerIpcHandlers() {
  /**
   * 统一包一层 sender 校验：只接受主窗口主框架的调用。
   * 渲染进程被注入内容（例如恶意 CHM 页面）时无法伪造 IPC。
   */
  const registerHandler: typeof ipcMain.handle = ((channel, listener) =>
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      const trusted =
        mainWindow != null &&
        !mainWindow.isDestroyed() &&
        event.sender === mainWindow.webContents &&
        event.senderFrame === mainWindow.webContents.mainFrame
      if (!trusted) {
        throw new Error('UNTRUSTED_IPC_SENDER')
      }
      return (
        listener as unknown as (
          event: IpcMainInvokeEvent,
          ...args: unknown[]
        ) => unknown
      )(event, ...args)
    })) as typeof ipcMain.handle

  registerHandler('app:get-metadata', () => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  }))

  registerHandler('settings:get', () => ({
    theme: settingsStore.get('theme'),
    locale: settingsStore.get('locale'),
    readerEncoding: settingsStore.get('readerEncoding'),
    chmCompilerPath: settingsStore.get('chmCompilerPath') ?? '',
    compileTempDir: settingsStore.get('compileTempDir') ?? '',
    recentMaxCount: getRecentMaxCount(),
  }))

  registerHandler('settings:set-theme', (_event, theme: ThemeMode) => {
    settingsStore.set('theme', theme)
    return theme
  })

  registerHandler('settings:set-locale', (_event, locale: LocaleMode) => {
    settingsStore.set('locale', locale)
    refreshApplicationMenu()
    return locale
  })

  registerHandler('settings:set-reader-encoding', (_event, encoding: string) => {
    settingsStore.set('readerEncoding', encoding)
    return encoding
  })

  registerHandler('settings:set-chm-compiler-path', (_event, compilerPath: string) => {
    settingsStore.set('chmCompilerPath', compilerPath)
    return compilerPath
  })

  registerHandler('settings:set-compile-temp-dir', (_event, dir: string) => {
    const validated = validateCompileTempDir(dir)
    if (!validated.ok) {
      return validated
    }
    settingsStore.set('compileTempDir', validated.path)
    return { ok: true as const, path: validated.path }
  })

  registerHandler('settings:set-recent-max-count', (_event, count: number) => {
    const next = clampRecentMaxCount(count)
    settingsStore.set('recentMaxCount', next)
    trimRecentList(next)
    return next
  })

  registerHandler('compiler:get-status', () =>
    getCompilerStatus(settingsStore.get('chmCompilerPath') || null),
  )

  registerHandler('shell:open-external', (_event, url: string) => {
    void shell.openExternal(url)
  })

  registerHandler('dialog:pick-compiler', async (event) => {
    const win =
      BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow()
    if (!win) {
      return null
    }
    const isWin = process.platform === 'win32'
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: isWin ? '选择 hhc.exe' : '选择 chmcmd',
      properties: ['openFile'],
      filters: isWin
        ? [{ name: 'HTML Help Compiler', extensions: ['exe'] }]
        : [{ name: 'chmcmd', extensions: ['*'] }],
    })
    if (canceled || filePaths.length === 0) {
      return null
    }
    return filePaths[0] ?? null
  })

  registerHandler('dialog:pick-compile-temp-dir', async (event) => {
    const win =
      BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow()
    if (!win) {
      return null
    }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '选择编译临时目录',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (canceled || filePaths.length === 0) {
      return null
    }
    const picked = filePaths[0] ?? ''
    const validated = validateCompileTempDir(picked)
    if (!validated.ok) {
      await dialog.showMessageBox(win, {
        type: 'warning',
        title: '无法使用该目录',
        message:
          validated.code === 'non_ascii'
            ? '编译临时目录的路径不能包含中文等非 ASCII 字符，请选择纯英文路径（例如 C:\\Temp）。'
            : '路径无效，请重新选择。',
      })
      return null
    }
    return validated.path
  })

  registerHandler('recent:get', () => {
    trimRecentList()
    return settingsStore.get('recent')
  })

  registerHandler(
    'recent:add',
    (_event, entry: Omit<RecentEntry, 'openedAt'>) => pushRecent(entry),
  )

  registerHandler('recent:clear', () => {
    settingsStore.set('recent', [])
  })

  registerHandler('workspace:get', () => settingsStore.get('workspace'))

  registerHandler('workspace:set', (_event, session: WorkspaceSession | null) => {
    settingsStore.set('workspace', session)
  })

  registerHandler('dialog:open-chm', async (event) => {
    const win =
      BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow()
    if (!win) {
      return null
    }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: getDialogLabels(settingsStore.get('locale')).openChm,
      properties: ['openFile'],
      filters: [{ name: 'CHM', extensions: ['chm'] }],
    })
    if (canceled || filePaths.length === 0) {
      return null
    }
    return filePaths[0] ?? null
  })

  registerHandler('dialog:open-project', async (event) => {
    const win =
      BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow()
    if (!win) {
      return null
    }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: getDialogLabels(settingsStore.get('locale')).openProject,
      properties: ['openDirectory', 'createDirectory'],
    })
    if (canceled || filePaths.length === 0) {
      return null
    }
    return filePaths[0] ?? null
  })

  registerHandler(
    'project:create',
    (_event, payload: { rootPath: string; title: string }) => {
      const result = createProjectInDirectory(payload.rootPath, payload.title)
      if (!result.ok) {
        return result
      }
      return { ok: true as const }
    },
  )

  registerHandler('chm:open-session', async (event, filePath: string) => {
    const sender = event.sender
    return openChmSession(filePath, resolveFileEncoding(filePath), {
      onPhase: (phase) => {
        if (!sender.isDestroyed()) {
          sender.send('chm:open-progress', phase, filePath)
        }
      },
    })
  })

  registerHandler('chm:close-session', (_event, sessionId: string) => {
    chmSearchAbortBySession.get(sessionId)?.abort()
    chmSearchAbortBySession.delete(sessionId)
    sessionEncodingOverride.delete(sessionId)
    closeChmSession(sessionId)
  })

  registerHandler('chm:get-session-encoding', (_event, sessionId: string) =>
    resolveSessionEncoding(sessionId),
  )

  registerHandler(
    'chm:set-session-encoding',
    (_event, payload: { sessionId: string; encoding: string }) => {
      if (!isChmEncodingPref(payload.encoding)) {
        return { ok: false as const, message: 'unsupported encoding' }
      }
      const record = getSessionRecord(payload.sessionId)
      if (!record) {
        return { ok: false as const, message: 'unknown session' }
      }
      if (payload.encoding === 'auto') {
        sessionEncodingOverride.delete(payload.sessionId)
      } else {
        sessionEncodingOverride.set(payload.sessionId, payload.encoding)
      }
      const next = withStoredChmEncoding(
        settingsStore.get('readerEncodingByFile'),
        record.filePath,
        payload.encoding,
      )
      settingsStore.set('readerEncodingByFile', next)
      return { ok: true as const, encoding: payload.encoding }
    },
  )

  registerHandler('chm:search', async (event, sessionId: string, query: string) => {
    chmSearchAbortBySession.get(sessionId)?.abort()
    const ac = new AbortController()
    chmSearchAbortBySession.set(sessionId, ac)
    const sender = event.sender
    try {
      return await searchChmSessionAsync(sessionId, query, resolveSessionEncoding(sessionId), {
        signal: ac.signal,
        onProgress: ({ scanned, total }) => {
          if (!sender.isDestroyed()) {
            sender.send('chm:search-progress', { sessionId, scanned, total })
          }
        },
      })
    } finally {
      if (chmSearchAbortBySession.get(sessionId) === ac) {
        chmSearchAbortBySession.delete(sessionId)
      }
    }
  })

  registerHandler(
    'chm:plain-text',
    (_event, payload: { sessionId: string; internalPath: string }) =>
      readChmPagePlainText(
        payload.sessionId,
        payload.internalPath,
        resolveSessionEncoding(payload.sessionId),
      ),
  )

  registerHandler('app:open-notices', async () => {
    // 打包后 app.asar 内的文件无法交给系统默认程序打开，NOTICES 通过
    // extraResources 复制到 resources/NOTICES.md，优先用它。
    const candidates = [
      path.join(process.resourcesPath, 'NOTICES.md'),
      path.join(app.getAppPath(), 'dist', 'NOTICES.md'),
      path.join(app.getAppPath(), 'public', 'NOTICES.md'),
    ]
    const noticesPath = candidates.find((p) => fs.existsSync(p))
    if (!noticesPath) {
      return { ok: false as const, message: 'NOTICES.md not found' }
    }
    const err = await shell.openPath(noticesPath)
    if (err) {
      return { ok: false as const, message: err }
    }
    return { ok: true as const, path: noticesPath }
  })

  registerHandler('project:load', (_event, rootPath: string) => loadProject(rootPath))

  registerHandler(
    'project:save-config',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) =>
      saveProject(payload.rootPath, payload.config),
  )

  registerHandler(
    'project:read-md',
    (_event, payload: { rootPath: string; mdPath: string }) =>
      readProjectMarkdown(payload.rootPath, payload.mdPath),
  )

  registerHandler(
    'project:write-md',
    (_event, payload: { rootPath: string; mdPath: string; content: string }) =>
      writeProjectMarkdown(payload.rootPath, payload.mdPath, payload.content),
  )

  registerHandler(
    'project:create-page',
    (
      _event,
      payload: {
        rootPath: string
        config: ChmProjectConfig
        title: string
        mdPath?: string
        contextNodeId?: string | null
      },
    ) =>
      createMarkdownPage(
        payload.rootPath,
        payload.config,
        payload.title,
        payload.mdPath,
        payload.contextNodeId,
      ),
  )

  registerHandler(
    'project:create-folder',
    (
      _event,
      payload: {
        rootPath: string
        config: ChmProjectConfig
        folderName: string
        contextNodeId?: string | null
      },
    ) =>
      createProjectFolder(
        payload.rootPath,
        payload.config,
        payload.folderName,
        payload.contextNodeId,
      ),
  )

  registerHandler(
    'project:refresh-toc',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      const next = refreshProjectToc(payload.rootPath, payload.config)
      return { ok: true as const, config: next }
    },
  )

  registerHandler(
    'project:rename-toc-node',
    (
      _event,
      payload: {
        rootPath: string
        config: ChmProjectConfig
        nodeId: string
        title: string
        mdPath?: string
        dirName?: string
      },
    ) =>
      renameProjectTocNode(
        payload.rootPath,
        payload.config,
        payload.nodeId,
        payload.title,
        payload.mdPath,
        payload.dirName,
      ),
  )

  registerHandler(
    'project:delete-toc-node',
    (
      _event,
      payload: { rootPath: string; config: ChmProjectConfig; nodeId: string },
    ) => deleteProjectTocNode(payload.rootPath, payload.config, payload.nodeId),
  )

  registerHandler(
    'project:move-toc-node',
    (
      _event,
      payload: {
        rootPath: string
        config: ChmProjectConfig
        nodeId: string
        placement: TocMovePlacement
      },
    ) =>
      moveProjectTocNode(
        payload.rootPath,
        payload.config,
        payload.nodeId,
        payload.placement,
      ),
  )

  registerHandler(
    'project:compile',
    async (event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      const sender = event.sender
      const chmPath = resolveProjectChmOutputPath(payload.rootPath, payload.config)
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('chm:close-for-path', chmPath)
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 150))

      const onProgress = (line: CompileLogLine) => {
        sender.send('project:compile-log', line)
      }
      const compilerPath = settingsStore.get('chmCompilerPath') || null
      const compileTempDir = settingsStore.get('compileTempDir') || null
      return compileProjectWithProgress(
        payload.rootPath,
        payload.config,
        compilerPath,
        onProgress,
        compileTempDir,
      )
    },
  )

  registerHandler(
    'project:preview-html',
    (
      _event,
      payload: { rootPath: string; mdPath: string; content: string },
    ) => buildMarkdownPreviewHtml(payload.rootPath, payload.mdPath, payload.content),
  )

  registerHandler(
    'project:import-resources',
    (
      _event,
      payload: { rootPath: string; config: ChmProjectConfig; sourcePaths: string[] },
    ) => importProjectResources(payload.rootPath, payload.config, payload.sourcePaths),
  )

  registerHandler(
    'project:list-assets',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) =>
      listAssets(payload.rootPath, payload.config),
  )

  registerHandler('dialog:import-resources', async (event) => {
    const win =
      BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow()
    if (!win) {
      return [] as string[]
    }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '导入资源',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Images & files',
          extensions: [
            'png',
            'jpg',
            'jpeg',
            'gif',
            'webp',
            'svg',
            'bmp',
            'pdf',
            'zip',
          ],
        },
        { name: 'All', extensions: ['*'] },
      ],
    })
    if (canceled) {
      return []
    }
    return filePaths
  })
}

app.whenReady().then(() => {
  registerChmProtocol((sessionId) => resolveSessionEncoding(sessionId))
  registerIpcHandlers()
  registerAppUpdate(() => mainWindow)
  refreshApplicationMenu()
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('before-quit', () => {
  closeAllChmSessions()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
