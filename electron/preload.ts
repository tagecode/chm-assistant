import { contextBridge, ipcRenderer, webUtils } from 'electron'

import type { CompileLogLine } from '../src/shared/project'
import type {
  AppMenuAction,
  AppUpdateStatus,
  ChmOpenPhase,
  ChmSearchProgress,
  ElectronApi,
  WindowState,
} from '../src/shared/electron'

const electronApi: ElectronApi = {
  getAppMetadata: () => ipcRenderer.invoke('app:get-metadata'),
  getWindowState: () => ipcRenderer.invoke('window:get-state'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  setWindowTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  revealPath: (path) => ipcRenderer.invoke('shell:reveal', path),
  confirmCloseWindow: () => ipcRenderer.invoke('app:confirm-close'),
  confirmQuit: () => ipcRenderer.invoke('app:confirm-quit'),
  onCloseRequest: (handler) => {
    const listener = () => handler()
    ipcRenderer.on('app:close-request', listener)
    return () => {
      ipcRenderer.removeListener('app:close-request', listener)
    }
  },
  onQuitRequest: (handler) => {
    const listener = () => handler()
    ipcRenderer.on('app:quit-request', listener)
    return () => {
      ipcRenderer.removeListener('app:quit-request', listener)
    }
  },
  onWindowStateChange: (handler) => {
    const listener = (_event: unknown, state: WindowState) => handler(state)
    ipcRenderer.on('window:state-changed', listener)
    return () => {
      ipcRenderer.removeListener('window:state-changed', listener)
    }
  },
  getPathsForFileList: (files: File[]) =>
    Promise.resolve(files.map((file) => webUtils.getPathForFile(file))),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setTheme: (theme) => ipcRenderer.invoke('settings:set-theme', theme),
  setLocale: (locale) => ipcRenderer.invoke('settings:set-locale', locale),
  setReaderPageTheme: (mode) =>
    ipcRenderer.invoke('settings:set-reader-page-theme', mode),
  setReaderEncoding: (encoding) =>
    ipcRenderer.invoke('settings:set-reader-encoding', encoding),
  setChmCompilerPath: (compilerPath) =>
    ipcRenderer.invoke('settings:set-chm-compiler-path', compilerPath),
  setCompileTempDir: (dir) => ipcRenderer.invoke('settings:set-compile-temp-dir', dir),
  setRecentMaxCount: (count) => ipcRenderer.invoke('settings:set-recent-max-count', count),
  getCompilerStatus: () => ipcRenderer.invoke('compiler:get-status'),
  pickCompilerDialog: () => ipcRenderer.invoke('dialog:pick-compiler'),
  pickCompileTempDirDialog: () => ipcRenderer.invoke('dialog:pick-compile-temp-dir'),
  openExternalUrl: (url) => ipcRenderer.invoke('shell:open-external', url),
  getRecent: () => ipcRenderer.invoke('recent:get'),
  addRecent: (entry) => ipcRenderer.invoke('recent:add', entry),
  clearRecent: () => ipcRenderer.invoke('recent:clear'),
  removeRecent: (path, type) => ipcRenderer.invoke('recent:remove', { path, type }),
  openChmDialog: () => ipcRenderer.invoke('dialog:open-chm'),
  openProjectDialog: () => ipcRenderer.invoke('dialog:open-project'),
  importChmToMarkdownProject: (chmPath, rootPath) =>
    ipcRenderer.invoke('project:import-chm', { chmPath, rootPath }),
  createProjectInDirectory: (rootPath, title) =>
    ipcRenderer.invoke('project:create', { rootPath, title }),
  openChmSession: (filePath) => ipcRenderer.invoke('chm:open-session', filePath),
  closeChmSession: (sessionId) => ipcRenderer.invoke('chm:close-session', sessionId),
  getChmSessionEncoding: (sessionId) =>
    ipcRenderer.invoke('chm:get-session-encoding', sessionId),
  setChmSessionEncoding: (sessionId, encoding) =>
    ipcRenderer.invoke('chm:set-session-encoding', { sessionId, encoding }),
  getChmSessionInvert: (sessionId) => ipcRenderer.invoke('chm:get-session-invert', sessionId),
  setChmSessionInvert: (sessionId, enabled) =>
    ipcRenderer.invoke('chm:set-session-invert', { sessionId, enabled }),
  onChmOpenProgress: (handler) => {
    const listener = (_e: unknown, phase: ChmOpenPhase, filePath: string) =>
      handler(phase, filePath)
    ipcRenderer.on('chm:open-progress', listener)
    return () => {
      ipcRenderer.removeListener('chm:open-progress', listener)
    }
  },
  onChmSearchProgress: (handler) => {
    const listener = (_e: unknown, progress: ChmSearchProgress) => handler(progress)
    ipcRenderer.on('chm:search-progress', listener)
    return () => {
      ipcRenderer.removeListener('chm:search-progress', listener)
    }
  },
  onCloseChmForPath: (handler) => {
    const listener = (_e: unknown, filePath: string) => handler(filePath)
    ipcRenderer.on('chm:close-for-path', listener)
    return () => {
      ipcRenderer.removeListener('chm:close-for-path', listener)
    }
  },
  searchChmSession: (sessionId, query) =>
    ipcRenderer.invoke('chm:search', sessionId, query),
  cancelChmSearch: (sessionId) =>
    ipcRenderer.invoke('chm:search-cancel', sessionId) as Promise<void>,
  getWorkspaceSession: () => ipcRenderer.invoke('workspace:get'),
  setWorkspaceSession: (session) => ipcRenderer.invoke('workspace:set', session),
  onMenuAction: (handler) => {
    const listener = (_e: unknown, action: AppMenuAction) => handler(action)
    ipcRenderer.on('menu:action', listener)
    return () => {
      ipcRenderer.removeListener('menu:action', listener)
    }
  },
  loadProject: (rootPath) => ipcRenderer.invoke('project:load', rootPath),
  saveProjectConfig: (rootPath, config) =>
    ipcRenderer.invoke('project:save-config', { rootPath, config }),
  readProjectMarkdown: (rootPath, mdPath) =>
    ipcRenderer.invoke('project:read-md', { rootPath, mdPath }),
  writeProjectMarkdown: (rootPath, mdPath, content) =>
    ipcRenderer.invoke('project:write-md', { rootPath, mdPath, content }),
  createProjectPage: (rootPath, config, title, mdPath, contextNodeId) =>
    ipcRenderer.invoke('project:create-page', {
      rootPath,
      config,
      title,
      mdPath,
      contextNodeId,
    }),
  createProjectFolder: (rootPath, config, folderName, contextNodeId) =>
    ipcRenderer.invoke('project:create-folder', {
      rootPath,
      config,
      folderName,
      contextNodeId,
    }),
  refreshProjectToc: (rootPath, config) =>
    ipcRenderer.invoke('project:refresh-toc', { rootPath, config }),
  compileProject: (rootPath, config) =>
    ipcRenderer.invoke('project:compile', { rootPath, config }),
  onCompileLog: (handler) => {
    const listener = (_e: unknown, line: CompileLogLine) => handler(line)
    ipcRenderer.on('project:compile-log', listener)
    return () => {
      ipcRenderer.removeListener('project:compile-log', listener)
    }
  },
  previewProjectMarkdown: (rootPath, mdPath, content) =>
    ipcRenderer.invoke('project:preview-html', { rootPath, mdPath, content }),
  openImportResourcesDialog: () => ipcRenderer.invoke('dialog:import-resources'),
  importProjectResources: (rootPath, config, sourcePaths) =>
    ipcRenderer.invoke('project:import-resources', { rootPath, config, sourcePaths }),
  listProjectAssets: (rootPath, config) =>
    ipcRenderer.invoke('project:list-assets', { rootPath, config }),
  renameProjectTocNode: (rootPath, config, nodeId, title, mdPath, dirName) =>
    ipcRenderer.invoke('project:rename-toc-node', {
      rootPath,
      config,
      nodeId,
      title,
      mdPath,
      dirName,
    }),
  deleteProjectTocNode: (rootPath, config, nodeId) =>
    ipcRenderer.invoke('project:delete-toc-node', { rootPath, config, nodeId }),
  restoreDeletedProjectNode: (rootPath, config, trashDir, mdPaths) =>
    ipcRenderer.invoke('project:restore-deleted', { rootPath, config, trashDir, mdPaths }),
  moveProjectTocNode: (rootPath, config, nodeId, placement) =>
    ipcRenderer.invoke('project:move-toc-node', {
      rootPath,
      config,
      nodeId,
      placement,
    }),
  readChmPagePlainText: (sessionId, internalPath) =>
    ipcRenderer.invoke('chm:plain-text', { sessionId, internalPath }),
  openNoticesFile: () => ipcRenderer.invoke('app:open-notices'),
  getUpdateStatus: () => ipcRenderer.invoke('update:get-status'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (handler: (status: AppUpdateStatus) => void) => {
    const listener = (_event: unknown, status: AppUpdateStatus) => handler(status)
    ipcRenderer.on('update:status', listener)
    return () => {
      ipcRenderer.removeListener('update:status', listener)
    }
  },
}

contextBridge.exposeInMainWorld('electronAPI', electronApi)
