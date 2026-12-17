import { app, BrowserWindow, Menu } from 'electron'

import type { LocaleMode } from '../src/shared/electron'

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
  | 'reopen-tab'
  | 'close-window'
  | 'command-palette'
  | 'compile'
  | 'find-next'
  | 'find-prev'
  | 'shortcuts'
  | 'reader-zoom-in'
  | 'reader-zoom-out'
  | 'reader-zoom-reset'

type MenuLocale = 'zh-Hans' | 'zh-Hant' | 'en'

type MenuLabels = {
  file: string
  newProject: string
  importChm: string
  openChm: string
  openProject: string
  goHome: string
  edit: string
  view: string
  window: string
  reload: string
  devTools: string
  zoomIn: string
  zoomOut: string
  resetZoom: string
  fullscreen: string
  save: string
  findNext: string
  findPrev: string
  closeTab: string
  closeWindow: string
  commandPalette: string
  reopenTab: string
  compile: string
  shortcuts: string
  help: string
  settings: string
  about: string
}

type DialogLabels = {
  openChm: string
  openProject: string
}

const MENU_LABELS: Record<MenuLocale, MenuLabels> = {
  'zh-Hans': {
    file: '文件',
    newProject: '新建创作项目…',
    importChm: '从 CHM 导入项目…',
    openChm: '打开 CHM…',
    openProject: '打开创作项目…',
    goHome: '返回首页',
    edit: '编辑',
    view: '视图',
    window: '窗口',
    reload: '重新加载',
    devTools: '开发者工具',
    zoomIn: '放大',
    zoomOut: '缩小',
    resetZoom: '重置缩放',
    fullscreen: '全屏',
    save: '保存',
    findNext: '查找下一个',
    findPrev: '查找上一个',
    closeTab: '关闭标签',
    closeWindow: '关闭窗口',
    commandPalette: '命令面板',
    reopenTab: '重新打开关闭的标签',
    compile: '编译 CHM',
    shortcuts: '键盘快捷键',
    help: '帮助',
    settings: '设置',
    about: '关于 CHM 助手',
  },
  'zh-Hant': {
    file: '檔案',
    newProject: '新增創作專案…',
    importChm: '從 CHM 匯入專案…',
    openChm: '開啟 CHM…',
    openProject: '開啟創作專案…',
    goHome: '返回首頁',
    edit: '編輯',
    view: '檢視',
    window: '視窗',
    reload: '重新載入',
    devTools: '開發者工具',
    zoomIn: '放大',
    zoomOut: '縮小',
    resetZoom: '重設縮放',
    fullscreen: '全螢幕',
    save: '儲存',
    findNext: '尋找下一個',
    findPrev: '尋找上一個',
    closeTab: '關閉分頁',
    closeWindow: '關閉視窗',
    commandPalette: '命令面板',
    reopenTab: '重新開啟已關閉的標籤',
    compile: '編譯 CHM',
    shortcuts: '快速鍵',
    help: '說明',
    settings: '設定',
    about: '關於 CHM 助手',
  },
  en: {
    file: 'File',
    newProject: 'New Project…',
    importChm: 'Import Project from CHM…',
    openChm: 'Open CHM…',
    openProject: 'Open Project…',
    goHome: 'Home',
    edit: 'Edit',
    view: 'View',
    window: 'Window',
    reload: 'Reload',
    devTools: 'Developer Tools',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    resetZoom: 'Reset Zoom',
    fullscreen: 'Toggle Full Screen',
    save: 'Save',
    findNext: 'Find Next',
    findPrev: 'Find Previous',
    closeTab: 'Close Tab',
    closeWindow: 'Close Window',
    commandPalette: 'Command Palette',
    reopenTab: 'Reopen Closed Tab',
    compile: 'Compile CHM',
    shortcuts: 'Keyboard Shortcuts',
    help: 'Help',
    settings: 'Settings',
    about: 'About CHM Assistant',
  },
}

const DIALOG_LABELS: Record<MenuLocale, DialogLabels> = {
  'zh-Hans': {
    openChm: '打开 CHM 文件',
    openProject: '打开创作项目目录',
  },
  'zh-Hant': {
    openChm: '開啟 CHM 檔案',
    openProject: '開啟創作專案目錄',
  },
  en: {
    openChm: 'Open CHM file',
    openProject: 'Open project folder',
  },
}

function resolveMenuLocale(mode: LocaleMode): MenuLocale {
  if (mode !== 'system') {
    return mode
  }
  const tag = app.getLocale().toLowerCase()
  if (tag.startsWith('zh-tw') || tag.startsWith('zh-hk') || tag.startsWith('zh-mo')) {
    return 'zh-Hant'
  }
  if (tag.startsWith('zh')) {
    return 'zh-Hans'
  }
  return 'en'
}

export function getDialogLabels(localeMode: LocaleMode): DialogLabels {
  return DIALOG_LABELS[resolveMenuLocale(localeMode)]
}

export function rebuildApplicationMenu(
  localeMode: LocaleMode,
  sendAction: (action: AppMenuAction) => void,
): void {
  const isMac = process.platform === 'darwin'
  const labels = MENU_LABELS[resolveMenuLocale(localeMode)]
  const showDevItems = !app.isPackaged

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              {
                label: labels.about,
                click: () => sendAction('about'),
              },
              { type: 'separator' as const },
              {
                label: labels.settings,
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('settings'),
              },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: labels.file,
      submenu: [
        {
          label: labels.newProject,
          accelerator: 'CmdOrCtrl+N',
          click: () => sendAction('new-project'),
        },
        {
          label: labels.importChm,
          click: () => sendAction('import-chm'),
        },
        {
          label: labels.openProject,
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendAction('open-project'),
        },
        {
          label: labels.openChm,
          accelerator: 'CmdOrCtrl+O',
          click: () => sendAction('open-chm'),
        },
        { type: 'separator' },
        {
          label: labels.save,
          accelerator: 'CmdOrCtrl+S',
          click: () => sendAction('save'),
        },
        {
          label: labels.compile,
          accelerator: 'CmdOrCtrl+Enter',
          click: () => sendAction('compile'),
        },
        {
          label: labels.closeTab,
          accelerator: 'CmdOrCtrl+W',
          click: () => sendAction('close-tab'),
        },
        {
          label: labels.reopenTab,
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => sendAction('reopen-tab'),
        },
        {
          label: labels.commandPalette,
          accelerator: 'CmdOrCtrl+K',
          click: () => sendAction('command-palette'),
        },
        { type: 'separator' },
        {
          label: labels.goHome,
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => sendAction('go-home'),
        },
        { type: 'separator' },
        {
          label: labels.closeWindow,
          accelerator: 'CmdOrCtrl+Shift+W',
          click: () => sendAction('close-window'),
        },
        ...(isMac ? [] : [{ role: 'quit' as const }]),
      ],
    },
    {
      label: labels.edit,
      submenu: [
        { role: 'undo' as const },
        { role: 'redo' as const },
        { type: 'separator' as const },
        { role: 'cut' as const },
        { role: 'copy' as const },
        { role: 'paste' as const },
        { role: 'selectAll' as const },
        { type: 'separator' as const },
        {
          label: labels.findNext,
          accelerator: 'CmdOrCtrl+G',
          click: () => sendAction('find-next'),
        },
        {
          label: labels.findPrev,
          accelerator: 'CmdOrCtrl+Shift+G',
          click: () => sendAction('find-prev'),
        },
      ],
    },
    {
      label: labels.view,
      submenu: [
        ...(showDevItems
          ? ([
              {
                label: labels.reload,
                accelerator: 'CmdOrCtrl+R',
                role: 'reload' as const,
              },
              {
                label: labels.devTools,
                accelerator: 'CmdOrCtrl+Shift+I',
                role: 'toggleDevTools' as const,
              },
              { type: 'separator' as const },
            ] satisfies Electron.MenuItemConstructorOptions[])
          : []),
        {
          label: labels.resetZoom,
          accelerator: 'CmdOrCtrl+0',
          click: () => sendAction('reader-zoom-reset'),
        },
        {
          label: labels.zoomIn,
          accelerator: 'CmdOrCtrl+=',
          click: () => sendAction('reader-zoom-in'),
        },
        {
          label: labels.zoomOut,
          accelerator: 'CmdOrCtrl+-',
          click: () => sendAction('reader-zoom-out'),
        },
        { type: 'separator' as const },
        { label: labels.fullscreen, role: 'togglefullscreen' as const },
        { type: 'separator' as const },
        {
          label: labels.shortcuts,
          accelerator: 'CmdOrCtrl+/',
          click: () => sendAction('shortcuts'),
        },
      ],
    },
    ...(!isMac
      ? [
          {
            label: labels.window,
            submenu: [
              { role: 'minimize' as const },
              {
                label: labels.closeWindow,
                click: () => sendAction('close-window'),
              },
            ],
          },
          {
            label: labels.help,
            submenu: [
              {
                label: labels.settings,
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('settings'),
              },
              { type: 'separator' as const },
              {
                label: labels.about,
                click: () => sendAction('about'),
              },
            ],
          },
        ]
      : []),
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

export function sendAppMenuAction(
  getWindow: () => BrowserWindow | null,
  action: AppMenuAction,
): void {
  getWindow()?.webContents.send('menu:action', action)
}
