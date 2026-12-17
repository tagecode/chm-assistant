import type {
  ChmProjectConfig,
  CompileLogLine,
  CompileProjectResult,
  ProjectLoadError,
  ProjectLoadResult,
  TocMovePlacement,
} from './project'

export type { ChmProjectConfig, CompileLogLine, CompileProjectResult, ProjectLoadResult }

export type ThemeMode = 'system' | 'light' | 'dark' | 'sepia'

/** 阅读器页面外观：跟随应用 / 浅色 / 反色 */
export type ReaderPageTheme = 'auto' | 'light' | 'invert'

/** 界面语言：system 表示跟随操作系统 */
export type LocaleMode = 'system' | 'zh-Hans' | 'zh-Hant' | 'en'

export type RecentEntryType = 'chm' | 'project'

export interface RecentEntry {
  type: RecentEntryType
  path: string
  openedAt: number
}

export type AppUpdatePhase =
  | 'idle'
  | 'dev'
  | 'portable'
  | 'checking'
  | 'current'
  | 'downloading'
  | 'ready'
  | 'error'

export interface AppUpdateStatus {
  phase: AppUpdatePhase
  version?: string
  percent?: number
  message?: string
}

export interface AppMetadata {
  name: string
  version: string
  electron: string
  chromium: string
  node: string
  platform: string
  arch: string
}

export interface ChmTocItem {
  title: string
  /** 包内路径，不含 #fragment；文件夹节点可无正文 */
  path: string
  fragment?: string
  children?: ChmTocItem[]
}

export interface ChmSearchHit {
  path: string
  title: string
  snippet: string
}

export type ChmOpenResult =
  | {
      ok: true
      path: string
      sessionId: string
      chmTitle: string
      entryInternalPath: string
      /** 默认页的 URL hash（无 # 前缀） */
      entryFragment?: string
      toc: ChmTocItem[]
      index: ChmTocItem[]
    }
  | { ok: false; path: string; code: ChmOpenErrorCode }

export type ChmOpenErrorCode =
  | 'NATIVE_MISSING'
  | 'FS_INVALID'
  | 'OPEN_FAILED'
  | 'ENUM_FAILED'

export type ChmImportErrorCode =
  | 'NATIVE_MISSING'
  | 'FS_INVALID'
  | 'OPEN_FAILED'
  | 'ENUM_FAILED'
  | 'DIR_NOT_EMPTY'
  | 'NO_PAGES'
  | 'IO_ERROR'

export type ImportChmProjectResult =
  | {
      ok: true
      projectPath: string
      title: string
      pages: number
      assets: number
      warnings: string[]
    }
  | { ok: false; code: ChmImportErrorCode; message: string }


export type CompilerMessageKey =
  | 'ok.bundled'
  | 'ok.system'
  | 'ok.settings'
  | 'missing.win'
  | 'missing.unix'
  | 'missing.custom'

export interface CompilerStatus {
  available: boolean
  kind: 'hhc' | 'chmcmd' | null
  source: 'bundled' | 'settings' | 'system' | null
  path: string | null
  bundledIncluded: boolean
  installGuideUrls: readonly string[] | null
  messageKey: CompilerMessageKey
}

export interface AppSettings {
  theme: ThemeMode
  locale: LocaleMode
  /** 阅读器默认字符集提示：auto | utf-8 | gb18030 等 */
  readerEncoding: string
  /** 阅读器页面默认外观（新打开的 CHM 生效） */
  readerPageTheme: ReaderPageTheme
  /** 自定义 CHM 编译器路径；空字符串为自动 */
  chmCompilerPath: string
  /** 含非 ASCII 项目路径时的编译中转根目录；空为系统默认 */
  compileTempDir: string
  /** 首页「最近记录」最多保留条数 */
  recentMaxCount: number
}

export type SetCompileTempDirResult =
  | { ok: true; path: string }
  | { ok: false; code: 'non_ascii' | 'invalid' }

export type ReaderSidePanel = 'toc' | 'index' | 'search' | 'bookmarks'
export type ReaderWidthMode = 'fit' | 'full'

/** 打开 CHM 的阶段（用于进度提示） */
export type ChmOpenPhase =
  | 'opening'
  | 'listing'
  | 'toc'
  | 'index'
  | 'titles'
  | 'ready'

export interface ChmSearchProgress {
  sessionId: string
  scanned: number
  total: number
}

export type SetChmSessionEncodingResult =
  | { ok: true; encoding: string }
  | { ok: false; message: string }

export type SetChmSessionInvertResult =
  | { ok: true; enabled: boolean }
  | { ok: false; message: string }

/** 无边框窗口的当前状态（用于自绘标题栏切换 最大化/还原 图标） */
export interface WindowState {
  maximized: boolean
  fullscreen: boolean
  platform: string
}

export interface PersistedReaderTab {
  kind: 'reader'
  id: string
  title: string
  path: string
  chmTitle?: string
  currentPath: string
  currentFragment?: string
  sidePanel: ReaderSidePanel
  zoomPercent: number
  widthMode: ReaderWidthMode
  scrollRatio?: number
}

export interface PersistedProjectTab {
  kind: 'project'
  id: string
  title: string
  path: string
}

export type PersistedWorkspaceTab = PersistedReaderTab | PersistedProjectTab

export interface WorkspaceSession {
  screen: 'home' | 'workspace'
  activeTabId: string | null
  tabs: PersistedWorkspaceTab[]
}

export type AppMenuAction =
  | 'new-project'
  | 'import-chm'
  | 'open-chm'
  | 'open-project'
  | 'go-home'
  | 'settings'
  | 'about'
  | 'save'
  | 'close-tab'
  | 'close-window'
  | 'command-palette'
  | 'reopen-tab'
  | 'compile'
  | 'find-next'
  | 'find-prev'
  | 'shortcuts'
  | 'reader-zoom-in'
  | 'reader-zoom-out'
  | 'reader-zoom-reset'

export interface ElectronApi {
  getAppMetadata: () => Promise<AppMetadata>
  /** 无边框窗口控制：读取状态 / 最小化 / 最大化切换 / 关闭 */
  getWindowState: () => Promise<WindowState>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<WindowState>
  closeWindow: () => Promise<void>
  /** 设置窗口标题（随活动标签变化）。 */
  setWindowTitle: (title: string) => Promise<void>
  /** 在系统文件管理器中显示指定路径。 */
  revealPath: (path: string) => Promise<void>
  onWindowStateChange: (handler: (state: WindowState) => void) => () => void
  /** 关窗守卫：主进程拦截关闭后请求渲染进程确认；确认后放行。 */
  confirmCloseWindow: () => Promise<void>
  confirmQuit: () => Promise<void>
  onCloseRequest: (handler: () => void) => () => void
  onQuitRequest: (handler: () => void) => () => void
  getPathsForFileList: (files: File[]) => Promise<string[]>
  getSettings: () => Promise<AppSettings>
  setTheme: (theme: ThemeMode) => Promise<ThemeMode>
  setLocale: (locale: LocaleMode) => Promise<LocaleMode>
  setReaderEncoding: (encoding: string) => Promise<string>
  setReaderPageTheme: (mode: ReaderPageTheme) => Promise<ReaderPageTheme>
  setChmCompilerPath: (path: string) => Promise<string>
  setCompileTempDir: (dir: string) => Promise<SetCompileTempDirResult>
  setRecentMaxCount: (count: number) => Promise<number>
  getCompilerStatus: () => Promise<CompilerStatus>
  pickCompilerDialog: () => Promise<string | null>
  pickCompileTempDirDialog: () => Promise<string | null>
  openExternalUrl: (url: string) => Promise<void>
  getRecent: () => Promise<RecentEntry[]>
  addRecent: (entry: Omit<RecentEntry, 'openedAt'>) => Promise<RecentEntry[]>
  clearRecent: () => Promise<void>
  removeRecent: (path: string, type: RecentEntry['type']) => Promise<RecentEntry[]>
  openChmDialog: () => Promise<string | null>
  openProjectDialog: () => Promise<string | null>
  importChmToMarkdownProject: (
    chmPath: string,
    rootPath: string,
  ) => Promise<ImportChmProjectResult>
  createProjectInDirectory: (
    rootPath: string,
    title: string,
  ) => Promise<{ ok: boolean; error?: string }>
  openChmSession: (filePath: string) => Promise<ChmOpenResult>
  closeChmSession: (sessionId: string) => Promise<void>
  /** 当前会话生效的正文编码（会话覆盖 → 按文件记忆 → 全局默认） */
  getChmSessionEncoding: (sessionId: string) => Promise<string>
  /** 设置会话正文编码；会同时按文件记忆，并触发正文重载 */
  setChmSessionEncoding: (
    sessionId: string,
    encoding: string,
  ) => Promise<SetChmSessionEncodingResult>
  /** 当前会话是否启用「反色阅读」（会话覆盖 → 按文件记忆 → 默认关闭） */
  getChmSessionInvert: (sessionId: string) => Promise<boolean>
  /** 设置会话「反色阅读」并记住该文件的选择 */
  setChmSessionInvert: (
    sessionId: string,
    enabled: boolean,
  ) => Promise<SetChmSessionInvertResult>
  /** 打开 CHM 的阶段进度（主进程广播） */
  onChmOpenProgress: (handler: (phase: ChmOpenPhase, filePath: string) => void) => () => void
  /** 全文搜索进度（主进程广播） */
  onChmSearchProgress: (handler: (progress: ChmSearchProgress) => void) => () => void
  /** 编译前关闭占用该路径的阅读标签（主进程广播） */
  onCloseChmForPath: (handler: (filePath: string) => void) => () => void
  searchChmSession: (
    sessionId: string,
    query: string,
  ) => Promise<ChmSearchHit[]>
  /** 取消正在进行的全文搜索。 */
  cancelChmSearch: (sessionId: string) => Promise<void>
  getWorkspaceSession: () => Promise<WorkspaceSession | null>
  setWorkspaceSession: (session: WorkspaceSession | null) => Promise<void>
  onMenuAction: (handler: (action: AppMenuAction) => void) => () => void
  loadProject: (rootPath: string) => Promise<ProjectLoadResult | ProjectLoadError>
  saveProjectConfig: (
    rootPath: string,
    config: ChmProjectConfig,
  ) => Promise<{ ok: boolean; message?: string }>
  readProjectMarkdown: (
    rootPath: string,
    mdPath: string,
  ) => Promise<{ ok: boolean; content?: string; message?: string }>
  writeProjectMarkdown: (
    rootPath: string,
    mdPath: string,
    content: string,
  ) => Promise<{ ok: boolean; message?: string }>
  createProjectPage: (
    rootPath: string,
    config: ChmProjectConfig,
    title: string,
    mdPath?: string,
    contextNodeId?: string | null,
  ) => Promise<
    | { ok: true; config: ChmProjectConfig; mdPath: string }
    | { ok: false; message: string }
  >
  createProjectFolder: (
    rootPath: string,
    config: ChmProjectConfig,
    folderName: string,
    contextNodeId?: string | null,
  ) => Promise<
    | { ok: true; config: ChmProjectConfig; dirPath: string }
    | { ok: false; message: string }
  >
  refreshProjectToc: (
    rootPath: string,
    config: ChmProjectConfig,
  ) => Promise<{ ok: true; config: ChmProjectConfig }>
  compileProject: (
    rootPath: string,
    config: ChmProjectConfig,
  ) => Promise<CompileProjectResult>
  onCompileLog: (handler: (line: CompileLogLine) => void) => () => void
  previewProjectMarkdown: (
    rootPath: string,
    mdPath: string,
    content: string,
  ) => Promise<string>
  openImportResourcesDialog: () => Promise<string[]>
  importProjectResources: (
    rootPath: string,
    config: ChmProjectConfig,
    sourcePaths: string[],
  ) => Promise<
    | { ok: true; paths: string[]; markdownSnippets: string[] }
    | { ok: false; message: string }
  >
  listProjectAssets: (rootPath: string, config: ChmProjectConfig) => Promise<string[]>
  renameProjectTocNode: (
    rootPath: string,
    config: ChmProjectConfig,
    nodeId: string,
    title: string,
    mdPath?: string,
    dirName?: string,
  ) => Promise<
    | { ok: true; config: ChmProjectConfig }
    | { ok: false; message: string }
  >
  deleteProjectTocNode: (
    rootPath: string,
    config: ChmProjectConfig,
    nodeId: string,
  ) => Promise<
    | { ok: true; config: ChmProjectConfig; deletedMdPaths: string[]; trashDir?: string }
    | { ok: false; message: string }
  >
  restoreDeletedProjectNode: (
    rootPath: string,
    config: ChmProjectConfig,
    trashDir: string,
    mdPaths: string[],
  ) => Promise<{ ok: true; config: ChmProjectConfig } | { ok: false; message: string }>
  moveProjectTocNode: (
    rootPath: string,
    config: ChmProjectConfig,
    nodeId: string,
    placement: TocMovePlacement,
  ) => Promise<
    | { ok: true; config: ChmProjectConfig }
    | { ok: false; message: string }
  >
  readChmPagePlainText: (
    sessionId: string,
    internalPath: string,
  ) => Promise<{ ok: true; text: string } | { ok: false; message: string }>
  openNoticesFile: () => Promise<{ ok: true; path: string } | { ok: false; message: string }>
  getUpdateStatus: () => Promise<AppUpdateStatus>
  checkForUpdates: () => Promise<AppUpdateStatus>
  installUpdate: () => Promise<AppUpdateStatus>
  onUpdateStatus: (handler: (status: AppUpdateStatus) => void) => () => void
}
