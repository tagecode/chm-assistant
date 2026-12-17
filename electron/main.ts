import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  protocol,
  shell,
} from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import Store from 'electron-store'

import { registerAppUpdate } from './app-update'
import { registerChmProtocol } from './chm-protocol'
import {
  IPC_LIMITS,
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
  isValidWorkspaceSession,
} from './ipc-validate'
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
import { chmInvertKey, withStoredChmInvert } from './reader-invert'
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
import { importChmToMarkdownProject } from './chm-import'
import {
  buildMarkdownPreviewHtml,
  compileProjectWithProgress,
  createMarkdownPage,
  createProjectFolder,
  deleteProjectTocNode,
  restoreDeletedProjectNode,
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
  ReaderPageTheme,
  RecentEntry,
  ThemeMode,
  WorkspaceSession,
} from '../src/shared/electron'
import { clampRecentMaxCount } from '../src/shared/recent'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rendererDistPath = path.join(__dirname, '../dist/index.html')

// Windows 上部分 AMD 驱动在 Chromium 探测 DirectComposition 视频叠层能力时会返回
// E_FAIL，日志形如 "AMD VideoProcessorGetOutputExtension failed: 未指定的错误 (0x80004005)"。
// 该探测只服务于视频 overlay 路径，失败时 Chromium 会自动回退到普通合成并照常渲染；
// CHM 阅读器没有视频叠层需求，因此直接关闭这条探测，避免每次启动刷出误导性的 ERROR。
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-direct-composition-video-overlays')
}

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

/**
 * 创建设置存储；配置文件损坏（非法 JSON 等）时不再让主进程崩溃：
 * 把损坏文件改名为 *.corrupt-<时间戳> 保留现场，再用默认值重建。
 */
function createSettingsStore(): Store<PersistedState> {
  try {
    return new Store<PersistedState>({ name: 'chm-assistant', defaults: storeDefaults })
  } catch (error) {
    const file = path.join(app.getPath('userData'), 'chm-assistant.json')
    console.error('[settings] 配置文件损坏，已重置:', error)
    try {
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`)
    } catch {
      /* 文件不存在或无法改名时忽略 */
    }
    return new Store<PersistedState>({ name: 'chm-assistant', defaults: storeDefaults })
  }
}

const settingsStore = createSettingsStore()

let mainWindow: BrowserWindow | null = null
/** 关窗/退出守卫：渲染进程确认后才放行，避免未保存的编辑随窗口关闭丢失。 */
let allowClose = false
let allowQuit = false
const chmSearchAbortBySession = new Map<string, AbortController>()
/** 会话内临时覆盖的正文编码（选择「自动」时清除，回退到按文件记忆/全局默认） */
const sessionEncodingOverride = new Map<string, string>()
/** 会话内临时覆盖的「反色阅读」开关（未设置时回退到按文件记忆/默认关闭） */
const sessionInvertOverride = new Map<string, boolean>()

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

function resolveSessionInvert(sessionId: string): boolean {
  const record = getSessionRecord(sessionId)
  const override = sessionInvertOverride.get(sessionId)
  if (typeof override === 'boolean') return override
  const stored = settingsStore.get('readerInvertByFile')
  if (record?.filePath && typeof stored?.[chmInvertKey(record.filePath)] === 'boolean') {
    return stored[chmInvertKey(record.filePath)]
  }
  // 没有按文件记忆时，按设置里的「阅读器页面外观」决定默认值
  const pageTheme = settingsStore.get('readerPageTheme')
  if (pageTheme === 'invert') return true
  if (pageTheme === 'light') return false
  return settingsStore.get('theme') === 'dark'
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
  const isMac = process.platform === 'darwin'
  const windowTheme = settingsStore.get('theme')
  const useDarkChrome =
    windowTheme === 'dark' || (windowTheme === 'system' && nativeTheme.shouldUseDarkColors)
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1040,
    minHeight: 720,
    title: 'CHM Assistant',
    icon: resolveWindowIcon(),
    // 自绘窗体：去掉系统标题栏，由渲染进程的 TitleBar 统一提供拖拽区与窗口按钮，
    // 让 Windows / Linux / macOS 的观感一致（macOS 保留原生红绿灯，内嵌到左上角）。
    frame: false,
    titleBarStyle: isMac ? 'hiddenInset' : undefined,
    trafficLightPosition: isMac ? { x: 16, y: 12 } : undefined,
    roundedCorners: true,
    show: false,
    autoHideMenuBar: process.platform !== 'darwin',
    backgroundColor: useDarkChrome ? '#111113' : '#f7f6f4',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow = window
  allowClose = false

  window.once('ready-to-show', () => window.show())

  window.on('close', (event) => {
    if (allowClose) return
    event.preventDefault()
    if (!window.webContents.isDestroyed()) {
      window.webContents.send('app:close-request')
    }
  })

  const sendWindowState = () => {
    if (window.isDestroyed()) return
    window.webContents.send('window:state-changed', {
      maximized: window.isMaximized(),
      fullscreen: window.isFullScreen(),
      platform: process.platform,
    })
  }
  window.on('maximize', sendWindowState)
  window.on('unmaximize', sendWindowState)
  window.on('enter-full-screen', sendWindowState)
  window.on('leave-full-screen', sendWindowState)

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

  /** 所有 project:* 负载的公共前缀：必须是带绝对 rootPath 的对象。 */
  const hasProjectRoot = (payload: unknown): payload is { rootPath: string } =>
    typeof payload === 'object' &&
    payload !== null &&
    isAbsoluteFilePath((payload as { rootPath?: unknown }).rootPath)

  const readWindowState = () => ({
    maximized: mainWindow?.isMaximized() ?? false,
    fullscreen: mainWindow?.isFullScreen() ?? false,
    platform: process.platform as 'win32' | 'darwin' | 'linux' | string,
  })

  registerHandler('window:get-state', () => readWindowState())

  registerHandler('window:minimize', () => {
    mainWindow?.minimize()
  })

  registerHandler('window:toggle-maximize', () => {
    const window = mainWindow
    if (!window) return readWindowState()
    if (window.isFullScreen()) {
      window.setFullScreen(false)
    } else if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
    return readWindowState()
  })

  registerHandler('window:close', () => {
    mainWindow?.close()
  })

  registerHandler('window:set-title', (_event, title: unknown) => {
    if (!isBoundedString(title, 200, 1)) return
    mainWindow?.setTitle(title)
  })

  registerHandler('shell:reveal', (_event, path: unknown) => {
    if (!isBoundedString(path, IPC_LIMITS.path, 1)) return
    shell.showItemInFolder(path)
  })

  registerHandler('app:confirm-close', () => {
    allowClose = true
    mainWindow?.close()
  })

  registerHandler('app:confirm-quit', () => {
    allowQuit = true
    allowClose = true
    app.quit()
  })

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
    readerPageTheme: settingsStore.get('readerPageTheme'),
    chmCompilerPath: settingsStore.get('chmCompilerPath') ?? '',
    compileTempDir: settingsStore.get('compileTempDir') ?? '',
    recentMaxCount: getRecentMaxCount(),
  }))

  registerHandler('settings:set-theme', (_event, theme: ThemeMode) => {
    if (!isThemeMode(theme)) {
      return settingsStore.get('theme')
    }
    settingsStore.set('theme', theme)
    return theme
  })

  registerHandler(
    'settings:set-reader-page-theme',
    (_event, mode: ReaderPageTheme) => {
      if (!['auto', 'light', 'invert'].includes(mode)) {
        return settingsStore.get('readerPageTheme')
      }
      settingsStore.set('readerPageTheme', mode)
      return mode
    },
  )

  registerHandler('settings:set-locale', (_event, locale: LocaleMode) => {
    if (!isLocaleMode(locale)) {
      return settingsStore.get('locale')
    }
    settingsStore.set('locale', locale)
    refreshApplicationMenu()
    return locale
  })

  registerHandler('settings:set-reader-encoding', (_event, encoding: string) => {
    if (!isChmEncodingPref(encoding)) {
      return settingsStore.get('readerEncoding')
    }
    settingsStore.set('readerEncoding', encoding)
    return encoding
  })

  registerHandler('settings:set-chm-compiler-path', (_event, compilerPath: string) => {
    if (!isBoundedString(compilerPath, IPC_LIMITS.path)) {
      return settingsStore.get('chmCompilerPath') ?? ''
    }
    settingsStore.set('chmCompilerPath', compilerPath)
    return compilerPath
  })

  registerHandler('settings:set-compile-temp-dir', (_event, dir: string) => {
    if (!isBoundedString(dir, IPC_LIMITS.path)) {
      return { ok: false as const, message: '参数无效' }
    }
    const validated = validateCompileTempDir(dir)
    if (!validated.ok) {
      return validated
    }
    settingsStore.set('compileTempDir', validated.path)
    return { ok: true as const, path: validated.path }
  })

  registerHandler('settings:set-recent-max-count', (_event, count: number) => {
    if (typeof count !== 'number' || !Number.isFinite(count)) {
      return getRecentMaxCount()
    }
    const next = clampRecentMaxCount(count)
    settingsStore.set('recentMaxCount', next)
    trimRecentList(next)
    return next
  })

  registerHandler('compiler:get-status', () =>
    getCompilerStatus(settingsStore.get('chmCompilerPath') || null),
  )

  registerHandler('shell:open-external', (_event, url: string) => {
    if (!isSafeExternalUrl(url)) {
      return
    }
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

  registerHandler(
    'recent:remove',
    (_event, entry: { path: string; type: RecentEntry['type'] }) => {
      if (!entry || typeof entry.path !== 'string') return settingsStore.get('recent')
      const next = settingsStore
        .get('recent')
        .filter((item) => !(item.path === entry.path && item.type === entry.type))
      settingsStore.set('recent', next)
      return next
    },
  )

  registerHandler('workspace:get', () => settingsStore.get('workspace'))

  registerHandler('workspace:set', (_event, session: WorkspaceSession | null) => {
    if (!isValidWorkspaceSession(session)) {
      return
    }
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
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !isAbsoluteFilePath(payload.rootPath) ||
        !isBoundedString(payload.title, IPC_LIMITS.title, 1)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      const result = createProjectInDirectory(payload.rootPath, payload.title)
      if (!result.ok) {
        return result
      }
      return { ok: true as const }
    },
  )

  registerHandler(
    'project:import-chm',
    async (_event, payload: { chmPath: string; rootPath: string }) => {
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !isAbsoluteFilePath(payload.chmPath) ||
        !isAbsoluteFilePath(payload.rootPath)
      ) {
        return { ok: false as const, code: 'FS_INVALID' as const, message: '参数无效' }
      }
      return importChmToMarkdownProject(payload.rootPath, payload.chmPath)
    },
  )

  registerHandler('chm:open-session', async (event, filePath: string) => {
    if (!isAbsoluteFilePath(filePath)) {
      return {
        ok: false as const,
        path: typeof filePath === 'string' ? filePath : '',
        code: 'FS_INVALID' as const,
      }
    }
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
    if (!isSessionId(sessionId)) {
      return
    }
    chmSearchAbortBySession.get(sessionId)?.abort()
    chmSearchAbortBySession.delete(sessionId)
    sessionEncodingOverride.delete(sessionId)
    sessionInvertOverride.delete(sessionId)
    closeChmSession(sessionId)
  })

  registerHandler('chm:get-session-encoding', (_event, sessionId: string) =>
    isSessionId(sessionId) ? resolveSessionEncoding(sessionId) : 'auto',
  )

  registerHandler(
    'chm:set-session-encoding',
    (_event, payload: { sessionId: string; encoding: string }) => {
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !isSessionId(payload.sessionId) ||
        !isChmEncodingPref(payload.encoding)
      ) {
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

  registerHandler('chm:get-session-invert', (_event, sessionId: string) =>
    isSessionId(sessionId) ? resolveSessionInvert(sessionId) : false,
  )

  registerHandler(
    'chm:set-session-invert',
    (_event, payload: { sessionId: string; enabled: boolean }) => {
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !isSessionId(payload.sessionId) ||
        typeof payload.enabled !== 'boolean'
      ) {
        return { ok: false as const, message: 'invalid payload' }
      }
      const record = getSessionRecord(payload.sessionId)
      if (!record) {
        return { ok: false as const, message: 'unknown session' }
      }
      sessionInvertOverride.set(payload.sessionId, payload.enabled)
      settingsStore.set(
        'readerInvertByFile',
        withStoredChmInvert(
          settingsStore.get('readerInvertByFile'),
          record.filePath,
          payload.enabled,
        ),
      )
      return { ok: true as const, enabled: payload.enabled }
    },
  )

  registerHandler('chm:search-cancel', (_event, sessionId: unknown) => {
    if (!isSessionId(sessionId)) return
    chmSearchAbortBySession.get(sessionId)?.abort()
    chmSearchAbortBySession.delete(sessionId)
  })

  registerHandler('chm:search', async (event, sessionId: string, query: string) => {
    if (!isSessionId(sessionId) || !isBoundedString(query, IPC_LIMITS.query, 1)) {
      return []
    }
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
    (_event, payload: { sessionId: string; internalPath: string }) => {
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !isSessionId(payload.sessionId) ||
        !isChmInternalPath(payload.internalPath)
      ) {
        return ''
      }
      return readChmPagePlainText(
        payload.sessionId,
        payload.internalPath,
        resolveSessionEncoding(payload.sessionId),
      )
    },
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

  registerHandler('project:load', (_event, rootPath: string) =>
    isAbsoluteFilePath(rootPath)
      ? loadProject(rootPath)
      : { ok: false as const, code: 'INVALID' as const, message: '参数无效' },
  )

  registerHandler(
    'project:save-config',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      if (!hasProjectRoot(payload) || !isValidProjectConfig(payload.config)) {
        return { ok: false as const, message: '参数无效' }
      }
      return saveProject(payload.rootPath, payload.config)
    },
  )

  registerHandler(
    'project:read-md',
    (_event, payload: { rootPath: string; mdPath: string }) => {
      if (!hasProjectRoot(payload) || !isSafeRelativePath(payload.mdPath)) {
        return { ok: false as const, message: '参数无效' }
      }
      return readProjectMarkdown(payload.rootPath, payload.mdPath)
    },
  )

  registerHandler(
    'project:write-md',
    (_event, payload: { rootPath: string; mdPath: string; content: string }) => {
      if (
        !hasProjectRoot(payload) ||
        !isSafeRelativePath(payload.mdPath) ||
        !isBoundedString(payload.content, IPC_LIMITS.content)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return writeProjectMarkdown(payload.rootPath, payload.mdPath, payload.content)
    },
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
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.title, IPC_LIMITS.title, 1) ||
        (payload.mdPath !== undefined && !isSafeRelativePath(payload.mdPath)) ||
        (payload.contextNodeId != null &&
          !isBoundedString(payload.contextNodeId, IPC_LIMITS.id))
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return createMarkdownPage(
        payload.rootPath,
        payload.config,
        payload.title,
        payload.mdPath,
        payload.contextNodeId,
      )
    },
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
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.folderName, IPC_LIMITS.title, 1) ||
        (payload.contextNodeId != null &&
          !isBoundedString(payload.contextNodeId, IPC_LIMITS.id))
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return createProjectFolder(
        payload.rootPath,
        payload.config,
        payload.folderName,
        payload.contextNodeId,
      )
    },
  )

  registerHandler(
    'project:refresh-toc',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      if (!hasProjectRoot(payload) || !isValidProjectConfig(payload.config)) {
        return { ok: false as const, message: '参数无效' }
      }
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
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.nodeId, IPC_LIMITS.id, 1) ||
        !isBoundedString(payload.title, IPC_LIMITS.title, 1) ||
        (payload.mdPath !== undefined && !isSafeRelativePath(payload.mdPath)) ||
        (payload.dirName !== undefined &&
          !isBoundedString(payload.dirName, IPC_LIMITS.title, 1))
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return renameProjectTocNode(
        payload.rootPath,
        payload.config,
        payload.nodeId,
        payload.title,
        payload.mdPath,
        payload.dirName,
      )
    },
  )

  registerHandler(
    'project:delete-toc-node',
    (
      _event,
      payload: { rootPath: string; config: ChmProjectConfig; nodeId: string },
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.nodeId, IPC_LIMITS.id, 1)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return deleteProjectTocNode(payload.rootPath, payload.config, payload.nodeId)
    },
  )

  registerHandler(
    'project:restore-deleted',
    (
      _event,
      payload: { rootPath: string; config: ChmProjectConfig; trashDir: string; mdPaths: string[] },
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.trashDir, IPC_LIMITS.path, 1) ||
        !Array.isArray(payload.mdPaths) ||
        payload.mdPaths.some((p) => !isBoundedString(p, IPC_LIMITS.path, 1))
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return restoreDeletedProjectNode(
        payload.rootPath,
        payload.config,
        payload.trashDir,
        payload.mdPaths,
      )
    },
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
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isBoundedString(payload.nodeId, IPC_LIMITS.id, 1) ||
        !isValidMovePlacement(payload.placement)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return moveProjectTocNode(
        payload.rootPath,
        payload.config,
        payload.nodeId,
        payload.placement,
      )
    },
  )

  registerHandler(
    'project:compile',
    async (event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      if (!hasProjectRoot(payload) || !isValidProjectConfig(payload.config)) {
        return { ok: false as const, error: '参数无效', logs: [] }
      }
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
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isSafeRelativePath(payload.mdPath) ||
        !isBoundedString(payload.content, IPC_LIMITS.content)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return buildMarkdownPreviewHtml(payload.rootPath, payload.mdPath, payload.content)
    },
  )

  registerHandler(
    'project:import-resources',
    (
      _event,
      payload: { rootPath: string; config: ChmProjectConfig; sourcePaths: string[] },
    ) => {
      if (
        !hasProjectRoot(payload) ||
        !isValidProjectConfig(payload.config) ||
        !isValidSourcePaths(payload.sourcePaths)
      ) {
        return { ok: false as const, message: '参数无效' }
      }
      return importProjectResources(payload.rootPath, payload.config, payload.sourcePaths)
    },
  )

  registerHandler(
    'project:list-assets',
    (_event, payload: { rootPath: string; config: ChmProjectConfig }) => {
      if (!hasProjectRoot(payload) || !isValidProjectConfig(payload.config)) {
        return []
      }
      return listAssets(payload.rootPath, payload.config)
    },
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

app.on('before-quit', (event) => {
  if (allowQuit) {
    closeAllChmSessions()
    return
  }
  const window = mainWindow
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
    allowQuit = true
    closeAllChmSessions()
    return
  }
  event.preventDefault()
  window.webContents.send('app:quit-request')
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
