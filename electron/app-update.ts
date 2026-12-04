import { app, BrowserWindow, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'

import type { AppUpdateStatus } from '../src/shared/electron'

let status: AppUpdateStatus = { phase: 'idle' }
let getWindow: () => BrowserWindow | null = () => null
let checking = false

function isPortableBuild(): boolean {
  return Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR)
}

function emit(next: AppUpdateStatus) {
  status = next
  const win = getWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('update:status', status)
  }
}

async function checkForUpdates(): Promise<AppUpdateStatus> {
  if (!app.isPackaged) {
    emit({ phase: 'dev' })
    return status
  }
  if (isPortableBuild()) {
    emit({ phase: 'portable' })
    return status
  }
  if (checking || status.phase === 'downloading') return status
  checking = true
  try {
    await autoUpdater.checkForUpdates()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (status.phase !== 'error') emit({ phase: 'error', message })
  } finally {
    checking = false
  }
  return status
}

export function registerAppUpdate(windowGetter: () => BrowserWindow | null) {
  getWindow = windowGetter

  ipcMain.handle('update:get-status', () => status)
  ipcMain.handle('update:check', () => checkForUpdates())
  ipcMain.handle('update:install', () => {
    if (status.phase !== 'ready') return status
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true)
    })
    return status
  })

  if (!app.isPackaged) {
    emit({ phase: 'dev' })
    return
  }
  if (isPortableBuild()) {
    emit({ phase: 'portable' })
    return
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false

  autoUpdater.on('checking-for-update', () => {
    emit({ phase: 'checking' })
  })
  autoUpdater.on('update-available', (info) => {
    emit({ phase: 'downloading', version: info.version, percent: 0 })
  })
  autoUpdater.on('update-not-available', (info) => {
    emit({ phase: 'current', version: info.version || app.getVersion() })
  })
  autoUpdater.on('download-progress', (progress) => {
    emit({
      phase: 'downloading',
      version: status.version,
      percent: Math.round(progress.percent),
    })
  })
  autoUpdater.on('update-downloaded', (info) => {
    emit({ phase: 'ready', version: info.version })
  })
  autoUpdater.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error)
    emit({ phase: 'error', message })
  })

  setTimeout(() => {
    void checkForUpdates()
  }, 5000)
}
