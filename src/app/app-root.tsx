import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Copy,
  FolderKanban,
  FolderOpen,
  House,
  Info,
  List,
  Settings2,
} from 'lucide-react'
import type {
  AppMetadata,
  ChmOpenErrorCode,
  ChmOpenPhase,
  LocaleMode,
  PersistedWorkspaceTab,
  ReaderPageTheme,
  RecentEntry,
  ThemeMode,
} from '@/shared/electron'
import type { MessageKey } from '@/i18n/zh-Hans'
import type { ReaderUiState, WorkspaceTab } from '@/types/workspace'
import { useAppDialog } from '@/components/app-dialog'
import { AppDialogProvider } from '@/components/app-dialog-provider'
import {
  CommandPalette,
  type CommandPaletteItem,
} from '@/components/command-palette'
import { ShortcutHelpDialog } from '@/components/shortcut-help-dialog'
import { ToastProvider } from '@/components/toast'
import { useToast } from '@/components/toast-context'
import { I18nProvider, useI18n } from '@/i18n/i18n-context'
import { applyTheme } from '@/lib/theme'
import { APP_VERSION } from '@/lib/app-version'
import { buildWorkspaceSession } from '@/lib/reader-persist'
import {
  dedupeWorkspaceTabs,
  findTabByPath,
  formatWorkspaceTabLabel,
} from '@/lib/workspace-tabs'
import { Button } from '@/components/ui/button'
import { AppTitleBar } from '@/components/app-title-bar'
import { ChmOpeningOverlay } from '@/components/chm-loading-panel'
import {
  UnsavedChangesDialog,
} from '@/components/unsaved-changes-dialog'
import { HomeView } from '@/views/home-view'
import { ReaderView } from '@/views/reader-view'
import { ComposerView, type ComposerTabHandle } from '@/views/composer-view'
import { SettingsView } from '@/views/settings-view'
import { RECENT_MAX_COUNT_DEFAULT } from '@/shared/recent'
import { AboutView } from '@/views/about-view'
import { cn } from '@/lib/utils'

const CHM_OPEN_ERR: Record<ChmOpenErrorCode, MessageKey> = {
  NATIVE_MISSING: 'reader.error.nativeMissing',
  FS_INVALID: 'reader.error.fsInvalid',
  OPEN_FAILED: 'reader.error.openFailed',
  ENUM_FAILED: 'reader.error.enumFailed',
}

const CHM_PHASE_KEY: Record<ChmOpenPhase, MessageKey> = {
  opening: 'reader.openingPhase.opening',
  listing: 'reader.openingPhase.listing',
  toc: 'reader.openingPhase.toc',
  index: 'reader.openingPhase.index',
  titles: 'reader.openingPhase.titles',
  ready: 'reader.openingPhase.ready',
}

const browserMetadata: AppMetadata = {
  name: 'CHM Assistant',
  version: APP_VERSION,
  electron: 'browser',
  chromium: 'n/a',
  node: 'n/a',
  platform: 'web',
  arch: 'n/a',
}

type Overlay = null | 'settings' | 'about'

async function restoreTab(
  p: PersistedWorkspaceTab,
): Promise<WorkspaceTab | null> {
  const api = window.electronAPI
  if (!api) return null
  if (p.kind === 'project') {
    return { id: p.id, kind: 'project', title: p.title, path: p.path }
  }
  const opened = await api.openChmSession(p.path)
  if (!opened.ok) return null
  return {
    id: p.id,
    kind: 'reader',
    title: opened.chmTitle || p.title,
    path: opened.path,
    chmTitle: opened.chmTitle,
    sessionId: opened.sessionId,
    entryInternalPath: opened.entryInternalPath,
    entryFragment: opened.entryFragment,
    toc: opened.toc,
    index: opened.index,
    readerUi: {
      currentPath: p.currentPath,
      currentFragment: p.currentFragment,
      sidePanel: p.sidePanel,
      zoomPercent: p.zoomPercent,
      widthMode: p.widthMode,
      scrollRatio: p.scrollRatio,
    },
  }
}

function AppInner() {
  const { t, setLocaleMode, localeMode } = useI18n()
  const dialog = useAppDialog()
  const toast = useToast()
  const [screen, setScreen] = useState<'home' | 'workspace'>('home')
  const [tabs, setTabs] = useState<WorkspaceTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [recents, setRecents] = useState<RecentEntry[]>([])
  const [overlay, setOverlay] = useState<Overlay>(null)
  const overlayTriggerRef = useRef<HTMLElement | null>(null)
  const [metadata, setMetadata] = useState<AppMetadata>(browserMetadata)
  const [theme, setTheme] = useState<ThemeMode>('system')
  const [readerEncoding, setReaderEncoding] = useState('auto')
  const [readerPageTheme, setReaderPageTheme] = useState<ReaderPageTheme>('auto')
  const [chmCompilerPath, setChmCompilerPath] = useState('')
  const [compileTempDir, setCompileTempDir] = useState('')
  const [recentMaxCount, setRecentMaxCount] = useState(RECENT_MAX_COUNT_DEFAULT)
  const [homePendingAction, setHomePendingAction] = useState<
    'new-project' | 'import-chm' | null
  >(null)
  const [bootstrapped, setBootstrapped] = useState(false)
  const [closeTabPrompt, setCloseTabPrompt] = useState<{ tabId: string } | null>(null)
  const [dirtyTabIds, setDirtyTabIds] = useState<ReadonlySet<string>>(new Set())
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false)
  const openOverlay = useCallback((next: Exclude<Overlay, null>) => {
    const active = document.activeElement
    overlayTriggerRef.current = active instanceof HTMLElement ? active : null
    setOverlay(next)
  }, [])

  const closeOverlay = useCallback(() => {
    setOverlay(null)
    requestAnimationFrame(() => overlayTriggerRef.current?.focus())
  }, [])

  const [exitPrompt, setExitPrompt] = useState<{
    mode: 'close' | 'quit'
    tabIds: string[]
  } | null>(null)
  const [chmOpening, setChmOpening] = useState<{
    filePath: string
    waitingTabId?: string
    phase?: ChmOpenPhase
  } | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const composerHandles = useRef<Map<string, ComposerTabHandle>>(new Map())
  const closeTabRef = useRef<(tabId: string) => void | Promise<void>>(() => {})
  const requestExitRef = useRef<(mode: 'close' | 'quit') => void>(() => {})
  const reopenTabRef = useRef<() => void>(() => {})
  const tabsRef = useRef<WorkspaceTab[]>([])
  const chmOpeningWaitRef = useRef<string | null>(null)
  const chmOpeningResolveRef = useRef<(() => void) | null>(null)
  const chmOpeningSessionRef = useRef<string | null>(null)
  const chmOpeningSeqRef = useRef(0)
  // 已关闭标签的栈（最多 10 个），供 Cmd+Shift+T 重新打开。
  const closedTabsRef = useRef<PersistedWorkspaceTab[]>([])
  const tabStripRef = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)
  const [tabMenu, setTabMenu] = useState<{ tabId: string; x: number; y: number } | null>(null)
  const [overflowMenu, setOverflowMenu] = useState<{ x: number; y: number } | null>(null)

  const activeTab = tabs.find((x) => x.id === activeTabId) ?? null

  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  // 窗口标题跟随活动标签，任务栏/窗口切换器里能辨认当前文档。
  const windowTitle =
    screen === 'workspace' && activeTab ? `${activeTab.title} — CHM 助手` : 'CHM 助手'

  useEffect(() => {
    void window.electronAPI?.setWindowTitle(windowTitle)
  }, [windowTitle])

  const persistWorkspace = useCallback(
    (nextScreen: typeof screen, nextTabs: WorkspaceTab[], nextActiveId: string | null) => {
      const api = window.electronAPI
      if (!api) return
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        const session = buildWorkspaceSession(nextScreen, nextActiveId, nextTabs)
        void api.setWorkspaceSession(session)
      }, 400)
    },
    [],
  )

  useEffect(() => {
    void (async () => {
      const api = window.electronAPI
      if (!api) {
        applyTheme('system')
        setBootstrapped(true)
        return
      }
      const [m, r, s, ws] = await Promise.all([
        api.getAppMetadata(),
        api.getRecent(),
        api.getSettings(),
        api.getWorkspaceSession(),
      ])
      setMetadata(m)
      setRecents(r)
      setTheme(s.theme)
      setReaderEncoding(s.readerEncoding)
      setReaderPageTheme(s.readerPageTheme)
      setChmCompilerPath(s.chmCompilerPath ?? '')
      setCompileTempDir(s.compileTempDir ?? '')
      setRecentMaxCount(s.recentMaxCount)
      setLocaleMode(s.locale)
      applyTheme(s.theme)

      if (ws?.tabs?.length) {
        const restored: WorkspaceTab[] = []
        for (const p of ws.tabs) {
          const tab = await restoreTab(p)
          if (tab) restored.push(tab)
        }
        if (restored.length > 0) {
          const platform = m.platform
          const deduped = dedupeWorkspaceTabs(restored, platform, (sessionId) => {
            void api.closeChmSession(sessionId)
          })
          setTabs(deduped)
          const aid =
            ws.activeTabId && deduped.some((x) => x.id === ws.activeTabId)
              ? ws.activeTabId
              : deduped[deduped.length - 1]?.id ?? null
          setActiveTabId(aid)
          setScreen(ws.screen === 'workspace' ? 'workspace' : 'home')
        }
      }
      setBootstrapped(true)
    })()
  }, [setLocaleMode])

  useEffect(() => {
    if (!bootstrapped) return
    persistWorkspace(screen, tabs, activeTabId)
  }, [screen, tabs, activeTabId, bootstrapped, persistWorkspace])

  useEffect(() => {
    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    return api.onChmOpenProgress((phase) => {
      setChmOpening((prev) => (prev ? { ...prev, phase } : prev))
    })
  }, [])

  const refreshRecent = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    setRecents(await api.getRecent())
  }, [])

  const activateOrOpenTab = useCallback(
    (tab: WorkspaceTab) => {
      const platform = metadata.platform
      setTabs((prev) => {
        const existing = findTabByPath(prev, tab.kind, tab.path, platform)
        if (existing) {
          if (
            tab.kind === 'reader' &&
            existing.kind === 'reader' &&
            tab.sessionId !== existing.sessionId
          ) {
            void window.electronAPI?.closeChmSession(tab.sessionId)
          }
          setActiveTabId(existing.id)
          return prev
        }
        setActiveTabId(tab.id)
        return [...prev, tab]
      })
      setScreen('workspace')
    },
    [metadata.platform],
  )

  const openReaderTab = useCallback(
    (tab: WorkspaceTab) => {
      activateOrOpenTab(tab)
    },
    [activateOrOpenTab],
  )

  const openProjectTab = useCallback(
    (tab: WorkspaceTab) => {
      activateOrOpenTab(tab)
    },
    [activateOrOpenTab],
  )

  const openChmFromPath = useCallback(
    async (filePath: string) => {
      const api = window.electronAPI
      if (!api) return
      const seq = ++chmOpeningSeqRef.current
      const platform = metadata.platform
      const existing = findTabByPath(tabsRef.current, 'reader', filePath, platform)
      if (existing) {
        setActiveTabId(existing.id)
        setScreen('workspace')
        return
      }

      const displayName = filePath.split(/[/\\]/).pop() || filePath
      setChmOpening({ filePath: displayName, phase: 'opening' })
      try {
        const opened = await api.openChmSession(filePath)
        if (seq !== chmOpeningSeqRef.current) {
          if (opened.ok) void api.closeChmSession(opened.sessionId)
          return
        }
        if (!opened.ok) {
          await dialog.showAlert({
            titleKey: 'dialog.errorTitle',
            detail: t(CHM_OPEN_ERR[opened.code]),
          })
          return
        }

        chmOpeningSessionRef.current = opened.sessionId
        const tabId = crypto.randomUUID()
        chmOpeningWaitRef.current = tabId
        setChmOpening((prev) => (prev ? { ...prev, waitingTabId: tabId } : prev))

        await api.addRecent({ type: 'chm', path: opened.path })
        await refreshRecent()
        openReaderTab({
          id: tabId,
          kind: 'reader',
          title: opened.path.split(/[/\\]/).pop() || 'file.chm',
          path: opened.path,
          chmTitle: opened.chmTitle,
          sessionId: opened.sessionId,
          entryInternalPath: opened.entryInternalPath,
          entryFragment: opened.entryFragment,
          toc: opened.toc,
          index: opened.index,
        })

        await new Promise<void>((resolve) => {
          chmOpeningResolveRef.current = resolve
          window.setTimeout(resolve, 20_000)
        })
      } finally {
        chmOpeningWaitRef.current = null
        chmOpeningResolveRef.current = null
        chmOpeningSessionRef.current = null
        if (seq === chmOpeningSeqRef.current) setChmOpening(null)
      }
    },
    [dialog, metadata.platform, openReaderTab, refreshRecent, t],
  )

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    return api.onMenuAction((action) => {
      void (async () => {
        switch (action) {
          case 'new-project':
            closeOverlay()
            setScreen('home')
            setHomePendingAction('new-project')
            break
          case 'import-chm':
            closeOverlay()
            setScreen('home')
            setHomePendingAction('import-chm')
            break
          case 'open-chm': {
            const picked = await api.openChmDialog()
            if (picked) {
              await openChmFromPath(picked)
            }
            break
          }
          case 'open-project': {
            const dir = await api.openProjectDialog()
            if (!dir) return
            await api.addRecent({ type: 'project', path: dir })
            await refreshRecent()
            const title = dir.split(/[/\\]/).pop() ?? 'Project'
            openProjectTab({
              id: crypto.randomUUID(),
              kind: 'project',
              title,
              path: dir,
            })
            break
          }
          case 'go-home':
            closeOverlay()
            setScreen('home')
            break
          case 'settings':
            openOverlay('settings')
            break
          case 'about':
            openOverlay('about')
            break
          case 'save': {
            const tab = tabsRef.current.find((x) => x.id === activeTabId)
            if (tab?.kind === 'project') {
              await composerHandles.current.get(tab.id)?.save()
            }
            break
          }
          case 'close-tab':
            if (activeTabId) {
              await closeTabRef.current(activeTabId)
            }
            break
          case 'reopen-tab':
            reopenTabRef.current()
            break
          case 'command-palette':
            setPaletteOpen(true)
            break
          case 'close-window':
            requestExitRef.current('close')
            break
          case 'compile': {
            const tab = tabsRef.current.find((x) => x.id === activeTabId)
            if (tab?.kind === 'project') {
              void composerHandles.current.get(tab.id)?.compile()
            }
            break
          }
          case 'shortcuts':
            setShortcutHelpOpen(true)
            break
          case 'find-next':
          case 'find-prev':
            window.dispatchEvent(
              new CustomEvent('chm:reader-find', {
                detail: action === 'find-next' ? 'next' : 'prev',
              }),
            )
            break
          case 'reader-zoom-in':
          case 'reader-zoom-out':
          case 'reader-zoom-reset':
            window.dispatchEvent(
              new CustomEvent('chm:reader-zoom', {
                detail: action === 'reader-zoom-in' ? 'in' : action === 'reader-zoom-out' ? 'out' : 'reset',
              }),
            )
            break
        }
      })()
    })
  }, [activeTabId, closeOverlay, openChmFromPath, openOverlay, openProjectTab, refreshRecent])

  const cancelChmOpening = useCallback(() => {
    chmOpeningSeqRef.current += 1
    chmOpeningWaitRef.current = null
    chmOpeningResolveRef.current?.()
    chmOpeningResolveRef.current = null
    const sessionId = chmOpeningSessionRef.current
    chmOpeningSessionRef.current = null
    if (sessionId) void window.electronAPI?.closeChmSession(sessionId)
    setChmOpening(null)
  }, [])

  const handleReaderInitialPageReady = useCallback((tabId: string) => {
    if (chmOpeningWaitRef.current !== tabId) return
    chmOpeningWaitRef.current = null
    chmOpeningResolveRef.current?.()
    chmOpeningResolveRef.current = null
  }, [])

  const handleProjectTabTitle = useCallback((tabId: string, title: string) => {
    setTabs((prev) =>
      prev.map((x) => (x.id === tabId && x.kind === 'project' ? { ...x, title } : x)),
    )
  }, [])

  const registerComposerHandle = useCallback(
    (tabId: string, handle: ComposerTabHandle | null) => {
      if (handle) {
        composerHandles.current.set(tabId, handle)
        return
      }
      composerHandles.current.delete(tabId)
      setDirtyTabIds((prev) => {
        if (!prev.has(tabId)) return prev
        const next = new Set(prev)
        next.delete(tabId)
        return next
      })
    },
    [],
  )

  const handleComposerDirtyChange = useCallback((tabId: string, dirty: boolean) => {
    setDirtyTabIds((prev) => {
      if (prev.has(tabId) === dirty) return prev
      const next = new Set(prev)
      if (dirty) next.add(tabId)
      else next.delete(tabId)
      return next
    })
  }, [])

  const performCloseTab = useCallback((id: string) => {
    const victim = tabsRef.current.find((x) => x.id === id)
    if (victim) {
      const snapshot = buildWorkspaceSession('workspace', victim.id, [victim]).tabs[0]
      if (snapshot) {
        closedTabsRef.current = [snapshot, ...closedTabsRef.current].slice(0, 10)
      }
    }
    setTabs((prev) => {
      const v = prev.find((x) => x.id === id)
      if (v?.kind === 'reader') {
        void window.electronAPI?.closeChmSession(v.sessionId)
      }
      composerHandles.current.delete(id)
      setDirtyTabIds((prev) => {
        if (!prev.has(id)) return prev
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      const next = prev.filter((x) => x.id !== id)
      setActiveTabId((cur) => {
        if (cur !== id) return cur
        return next[next.length - 1]?.id ?? null
      })
      if (next.length === 0) {
        setScreen('home')
      }
      return next
    })
  }, [])

  const closeReaderTabsForChmPath = useCallback(
    (filePath: string) => {
      const platform = metadata.platform
      setTabs((prev) => {
        const removing = prev.filter(
          (t) =>
            t.kind === 'reader' &&
            findTabByPath([t], 'reader', filePath, platform) != null,
        )
        if (removing.length === 0) {
          return prev
        }
        for (const tab of removing) {
          if (tab.kind === 'reader') {
            void window.electronAPI?.closeChmSession(tab.sessionId)
          }
        }
        const removeIds = new Set(removing.map((t) => t.id))
        const next = prev.filter((t) => !removeIds.has(t.id))
        setActiveTabId((cur) => {
          if (cur && removeIds.has(cur)) {
            return next[next.length - 1]?.id ?? null
          }
          return cur
        })
        if (next.length === 0) {
          setScreen('home')
        }
        return next
      })
    },
    [metadata.platform],
  )

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    return api.onCloseChmForPath((filePath) => {
      closeReaderTabsForChmPath(filePath)
    })
  }, [closeReaderTabsForChmPath])

  const requestCloseTab = useCallback(
    (id: string) => {
      const victim = tabs.find((x) => x.id === id)
      if (!victim) return
      if (victim.kind === 'reader') {
        performCloseTab(id)
        return
      }
      const composer = composerHandles.current.get(id)
      if (composer?.isDirty()) {
        setCloseTabPrompt({ tabId: id })
        return
      }
      performCloseTab(id)
    },
    [tabs, performCloseTab],
  )

  const completeUnsavedClosePrompt = useCallback(
    async (action: 'cancel' | 'discard' | 'save') => {
      if (!closeTabPrompt) return
      const tabId = closeTabPrompt.tabId
      if (action === 'cancel') {
        setCloseTabPrompt(null)
        return
      }
      if (action === 'save') {
        const composer = composerHandles.current.get(tabId)
        const ok = await composer?.save()
        if (!ok) return
      }
      setCloseTabPrompt(null)
      performCloseTab(tabId)
    },
    [closeTabPrompt, performCloseTab],
  )

  const closeTab = requestCloseTab
  closeTabRef.current = closeTab

  const reopenClosedTab = useCallback(async () => {
    const snapshot = closedTabsRef.current.shift()
    if (!snapshot) {
      toast.showToast({ message: t('workspace.tabs.reopenEmpty') })
      return
    }
    const restored = await restoreTab(snapshot)
    if (!restored) {
      toast.showToast({ message: t('workspace.tabs.reopenFailed'), variant: 'error' })
      return
    }
    setTabs((prev) => (prev.some((x) => x.id === restored.id) ? prev : [...prev, restored]))
    setActiveTabId(restored.id)
    setScreen('workspace')
  }, [t, toast])

  reopenTabRef.current = () => void reopenClosedTab()

  // 批量关闭：任一标签有未保存更改时整体拒绝，避免静默丢稿。
  const closeManyTabs = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return
      if (ids.some((id) => composerHandles.current.get(id)?.isDirty())) {
        toast.showToast({ message: t('workspace.tabs.closeDirtyBlocked'), variant: 'error' })
        return
      }
      for (const id of ids) performCloseTab(id)
    },
    [performCloseTab, t, toast],
  )

  const renderTabMenuItems = (tabId: string) => {
    const tab = tabs.find((x) => x.id === tabId)
    if (!tab) return null
    const index = tabs.findIndex((x) => x.id === tabId)
    const run = (fn: () => void) => () => {
      setTabMenu(null)
      fn()
    }
    const items = [
      { label: t('workspace.tabs.close'), icon: <List className="size-3.5" aria-hidden />, action: run(() => void closeTab(tab.id)), disabled: false },
      { label: t('workspace.tabs.closeOthers'), icon: null, action: run(() => closeManyTabs(tabs.filter((x) => x.id !== tab.id).map((x) => x.id))), disabled: tabs.length < 2 },
      { label: t('workspace.tabs.closeRight'), icon: null, action: run(() => closeManyTabs(tabs.slice(index + 1).map((x) => x.id))), disabled: index === tabs.length - 1 },
      { label: t('workspace.tabs.closeAll'), icon: null, action: run(() => closeManyTabs(tabs.map((x) => x.id))), disabled: false },
      { label: t('workspace.tabs.copyPath'), icon: <Copy className="size-3.5" aria-hidden />, action: run(() => { void navigator.clipboard.writeText(tab.path).then(() => toast.showToast({ message: t('workspace.tabs.copyPathDone') })).catch(() => {}) }), disabled: false },
      { label: t('workspace.tabs.reveal'), icon: <FolderOpen className="size-3.5" aria-hidden />, action: run(() => void window.electronAPI?.revealPath(tab.path)), disabled: !window.electronAPI },
    ]
    return items.map((item) => (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        disabled={item.disabled}
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
        onClick={item.action}
      >
        {item.icon}
        {item.label}
      </button>
    ))
  }

  const confirmExit = useCallback(async (mode: 'close' | 'quit') => {
    const api = window.electronAPI
    if (!api) return
    if (mode === 'quit') {
      await api.confirmQuit()
    } else {
      await api.confirmCloseWindow()
    }
  }, [])

  const requestExit = useCallback(
    (mode: 'close' | 'quit') => {
      const dirtyIds = tabsRef.current
        .filter((tab) => composerHandles.current.get(tab.id)?.isDirty())
        .map((tab) => tab.id)
      if (dirtyIds.length === 0) {
        void confirmExit(mode)
        return
      }
      setExitPrompt({ mode, tabIds: dirtyIds })
    },
    [confirmExit],
  )

  const completeExitPrompt = useCallback(
    async (action: 'cancel' | 'discard' | 'save') => {
      if (!exitPrompt) return
      if (action === 'cancel') {
        setExitPrompt(null)
        return
      }
      if (action === 'save') {
        for (const tabId of exitPrompt.tabIds) {
          const handle = composerHandles.current.get(tabId)
          if (!handle) continue
          const ok = await handle.save()
          if (!ok) {
            toast.showToast({ message: t('exit.saveFailed'), variant: 'error' })
            return
          }
        }
      }
      const mode = exitPrompt.mode
      setExitPrompt(null)
      await confirmExit(mode)
    },
    [confirmExit, exitPrompt, t, toast],
  )

  requestExitRef.current = requestExit

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    const offClose = api.onCloseRequest(() => requestExit('close'))
    const offQuit = api.onQuitRequest(() => requestExit('quit'))
    return () => {
      offClose()
      offQuit()
    }
  }, [requestExit])

  // 键盘：Cmd/Ctrl+1..9 切标签、Ctrl+Tab 循环、Esc 关闭设置/关于。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey
      if (event.key === 'Escape') {
        if (overlay) closeOverlay()
        return
      }
      if (!meta || event.altKey) return
      if (/^[1-9]$/.test(event.key)) {
        const list = tabsRef.current
        if (list.length === 0) return
        const index = event.key === '9' ? list.length - 1 : Number(event.key) - 1
        const target = list[index]
        if (!target) return
        event.preventDefault()
        setActiveTabId(target.id)
        setScreen('workspace')
        return
      }
      if (event.key === 'Tab') {
        const list = tabsRef.current
        if (list.length < 2) return
        event.preventDefault()
        const currentIndex = list.findIndex((tab) => tab.id === activeTabId)
        const delta = event.shiftKey ? -1 : 1
        const nextIndex = (currentIndex + delta + list.length) % list.length
        setActiveTabId(list[nextIndex].id)
        setScreen('workspace')
        return
      }
      if (event.key.toLowerCase() === 't' && event.shiftKey) {
        event.preventDefault()
        void reopenClosedTab()
        return
      }
      // 浏览器/无菜单环境下兜底打开快捷键帮助；有菜单时由加速键处理。
      if (event.key === '/' && !window.electronAPI) {
        event.preventDefault()
        setShortcutHelpOpen(true)
        return
      }
      // 命令面板是幂等「打开」操作，键盘与菜单加速键同时触发也无害。
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
        return
      }
      // 浏览器/无菜单环境下的兜底；Electron 由应用菜单加速键处理，避免重复关闭。
      if (window.electronAPI) return
      if (event.key.toLowerCase() === 'w') {
        event.preventDefault()
        if (activeTabId) void closeTab(activeTabId)
        else deviceFallbackClose()
      }
    }
    const deviceFallbackClose = () => requestExit('close')
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeTabId, closeOverlay, closeTab, overlay, requestExit, reopenClosedTab])

  // 标签栏溢出时显示「全部标签」入口。
  useEffect(() => {
    const el = tabStripRef.current
    if (!el) return
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [tabs.length])

  // Esc 关闭标签右键菜单 / 溢出菜单。
  useEffect(() => {
    if (!tabMenu && !overflowMenu) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setTabMenu(null)
      setOverflowMenu(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tabMenu, overflowMenu])

  const handleReaderStateChange = useCallback(
    (
      tabId: string,
      patch: ReaderUiState,
    ) => {
      setTabs((prev) =>
        prev.map((x) =>
          x.id === tabId && x.kind === 'reader' ? { ...x, readerUi: patch } : x,
        ),
      )
    },
    [],
  )

  const handleClearRecent = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const snapshot = recents
    await api.clearRecent()
    await refreshRecent()
    toast.showToast({
      message: t('toast.recentsCleared'),
      variant: 'success',
      action: {
        label: t('toast.undo'),
        onClick: () => {
          void (async () => {
            for (const entry of snapshot) {
              await api.addRecent(entry)
            }
            await refreshRecent()
            toast.showToast({ message: t('toast.recentsRestored') })
          })()
        },
      },
    })
  }, [recents, refreshRecent, t, toast])

  const handleThemeChange = useCallback(async (next: ThemeMode) => {
    setTheme(next)
    applyTheme(next)
    await window.electronAPI?.setTheme(next)
  }, [])

  const handleLocaleChange = useCallback(
    (next: LocaleMode) => {
      setLocaleMode(next)
    },
    [setLocaleMode],
  )

  if (!bootstrapped) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        {t('app.loading')}
      </div>
    )
  }

  const modifier = metadata.platform === 'darwin' ? '⌘' : 'Ctrl+'
  const activeProjectHandle =
    activeTab?.kind === 'project' ? composerHandles.current.get(activeTab.id) : undefined

  const paletteItems: CommandPaletteItem[] = [
    {
      id: 'open-chm',
      group: 'actions',
      label: t('palette.openChm'),
      shortcut: `${modifier}O`,
      run: () => {
        void (async () => {
          const picked = await window.electronAPI?.openChmDialog()
          if (picked) await openChmFromPath(picked)
        })()
      },
    },
    {
      id: 'new-project',
      group: 'actions',
      label: t('palette.newProject'),
      shortcut: `${modifier}N`,
      run: () => {
        closeOverlay()
        setScreen('home')
        setHomePendingAction('new-project')
      },
    },
    {
      id: 'import-chm',
      group: 'actions',
      label: t('palette.importChm'),
      run: () => {
        closeOverlay()
        setScreen('home')
        setHomePendingAction('import-chm')
      },
    },
    {
      id: 'open-project',
      group: 'actions',
      label: t('palette.openProject'),
      shortcut: `${modifier}⇧O`,
      run: () => {
        void (async () => {
          const api = window.electronAPI
          if (!api) return
          const dir = await api.openProjectDialog()
          if (!dir) return
          await api.addRecent({ type: 'project', path: dir })
          await refreshRecent()
          openProjectTab({
            id: crypto.randomUUID(),
            kind: 'project',
            title: dir.split(/[/\\]/).pop() ?? 'Project',
            path: dir,
          })
        })()
      },
    },
    {
      id: 'go-home',
      group: 'actions',
      label: t('palette.goHome'),
      shortcut: `${modifier}⇧H`,
      run: () => {
        closeOverlay()
        setScreen('home')
      },
    },
    {
      id: 'settings',
      group: 'actions',
      label: t('palette.settings'),
      shortcut: `${modifier},`,
      run: () => openOverlay('settings'),
    },
    {
      id: 'about',
      group: 'actions',
      label: t('palette.about'),
      run: () => openOverlay('about'),
    },
    {
      id: 'save',
      group: 'actions',
      label: t('palette.save'),
      shortcut: `${modifier}S`,
      run: () => {
        void activeProjectHandle?.save()
      },
    },
    {
      id: 'compile',
      group: 'actions',
      label: t('palette.compile'),
      shortcut: `${modifier}↵`,
      run: () => {
        void activeProjectHandle?.compile()
      },
    },
    {
      id: 'shortcuts',
      group: 'actions',
      label: t('shortcuts.title'),
      shortcut: `${modifier}/`,
      run: () => setShortcutHelpOpen(true),
    },
    {
      id: 'close-tab',
      group: 'actions',
      label: t('palette.closeTab'),
      shortcut: `${modifier}W`,
      run: () => {
        if (activeTabId) void closeTab(activeTabId)
      },
    },
    {
      id: 'reopen-tab',
      group: 'actions',
      label: t('workspace.tabs.reopen'),
      shortcut: `${modifier}⇧T`,
      run: () => {
        void reopenClosedTab()
      },
    },
    {
      id: 'close-window',
      group: 'actions',
      label: t('palette.closeWindow'),
      shortcut: `${modifier}⇧W`,
      run: () => requestExit('close'),
    },
    ...tabs.map((tab) => ({
      id: `tab-${tab.id}`,
      group: 'tabs' as const,
      label: formatWorkspaceTabLabel(tab),
      hint: tab.path,
      icon:
        tab.kind === 'reader' ? (
          <BookOpen className="size-3.5" aria-hidden />
        ) : (
          <FolderKanban className="size-3.5" aria-hidden />
        ),
      run: () => {
        setActiveTabId(tab.id)
        setScreen('workspace')
      },
    })),
    ...recents.map((item) => ({
      id: `recent-${item.type}-${item.path}`,
      group: 'recent' as const,
      label: item.path.split(/[/\\]/).pop() ?? item.path,
      hint: item.path,
      icon:
        item.type === 'chm' ? (
          <BookOpen className="size-3.5" aria-hidden />
        ) : (
          <FolderKanban className="size-3.5" aria-hidden />
        ),
      run: () => {
        void (async () => {
          if (item.type === 'chm') {
            await openChmFromPath(item.path)
            return
          }
          openProjectTab({
            id: crypto.randomUUID(),
            kind: 'project',
            title: item.path.split(/[/\\]/).pop() ?? 'Project',
            path: item.path,
          })
        })()
      },
    })),
  ]

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <AppTitleBar platform={metadata.platform} />

      <header className="app-no-drag flex h-12 shrink-0 items-center gap-2 border-b border-border/60 bg-background/85 px-3 backdrop-blur">
        <Button
          variant={screen === 'home' ? 'secondary' : 'ghost'}
          size="sm"
          className="gap-1.5"
          onClick={() => {
            closeOverlay()
            setScreen('home')
          }}
        >
          <House className="size-3.5" aria-hidden />
          {t('nav.home')}
        </Button>
        {tabs.length > 0 ? (
          <div className="relative ml-1 flex min-w-0 flex-1 items-center">
            <div
              ref={tabStripRef}
              role="tablist"
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1"
            >
              {tabs.map((tab) => {
                const TabIcon = tab.kind === 'reader' ? BookOpen : FolderKanban
                const label = formatWorkspaceTabLabel(tab)
                const active = screen === 'workspace' && tab.id === activeTabId
                return (
                  <div
                    key={tab.id}
                    className={cn(
                      'group flex h-8 max-w-[14rem] shrink-0 items-center rounded-md border transition-colors',
                      active
                        ? 'border-border bg-card text-foreground shadow-sm'
                        : 'border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                    )}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setTabMenu({ tabId: tab.id, x: event.clientX, y: event.clientY })
                    }}
                    onAuxClick={(event) => {
                      if (event.button !== 1) return
                      event.preventDefault()
                      void closeTab(tab.id)
                    }}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      title={tab.path}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-l-md py-1 pl-2.5 pr-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      onClick={() => {
                        setActiveTabId(tab.id)
                        setScreen('workspace')
                      }}
                    >
                      <TabIcon className="size-3.5 shrink-0 opacity-70" aria-hidden />
                      <span className="truncate">{label}</span>
                      {dirtyTabIds.has(tab.id) ? (
                        <>
                          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                          <span className="sr-only">{t('workspace.tabs.unsaved')}</span>
                        </>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      aria-label={t('workspace.tabs.close')}
                      title={t('workspace.tabs.close')}
                      className="mr-1 flex size-4 shrink-0 items-center justify-center rounded text-sm leading-none text-muted-foreground/80 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-destructive/15 hover:text-destructive focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      onClick={(e) => {
                        e.stopPropagation()
                        void closeTab(tab.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                )
              })}
            </div>
            {overflowing ? (
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('workspace.tabs.more')}
                title={t('workspace.tabs.more')}
                className="ml-1 shrink-0 px-2 text-muted-foreground"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setOverflowMenu({ x: rect.left, y: rect.bottom + 4 })
                }}
              >
                <List className="size-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={() => openOverlay('settings')}
          >
            <Settings2 className="size-3.5" aria-hidden />
            {t('nav.settings')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={() => openOverlay('about')}
          >
            <Info className="size-3.5" aria-hidden />
            {t('nav.about')}
          </Button>
        </div>
      </header>

      {tabMenu ? (
        <>
          <div className="fixed inset-0 z-40" aria-hidden onClick={() => setTabMenu(null)} />
          <div
            role="menu"
            className="fixed z-50 min-w-44 rounded-md border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
            style={{ left: tabMenu.x, top: tabMenu.y }}
          >
            {renderTabMenuItems(tabMenu.tabId)}
          </div>
        </>
      ) : null}

      {overflowMenu ? (
        <>
          <div className="fixed inset-0 z-40" aria-hidden onClick={() => setOverflowMenu(null)} />
          <div
            role="menu"
            className="fixed z-50 w-64 rounded-md border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
            style={{ left: overflowMenu.x, top: overflowMenu.y }}
          >
            <p className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
              {t('workspace.tabs.more')}
            </p>
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="menuitem"
                className={cn(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent',
                  tab.id === activeTabId && 'bg-accent/60',
                )}
                onClick={() => {
                  setActiveTabId(tab.id)
                  setScreen('workspace')
                  setOverflowMenu(null)
                }}
              >
                <span className="truncate">{formatWorkspaceTabLabel(tab)}</span>
                {dirtyTabIds.has(tab.id) ? (
                  <span aria-hidden className="ml-auto size-1.5 shrink-0 rounded-full bg-amber-500" />
                ) : null}
              </button>
            ))}
          </div>
        </>
      ) : null}

      <main className="min-h-0 flex-1 overflow-y-auto">
        {overlay === 'settings' ? (
          <SettingsView
            theme={theme}
            onThemeChange={(x) => void handleThemeChange(x)}
            localeMode={localeMode}
            onLocaleChange={handleLocaleChange}
            readerEncoding={readerEncoding}
            onReaderEncodingChange={setReaderEncoding}
            readerPageTheme={readerPageTheme}
            onReaderPageThemeChange={(mode) => {
              setReaderPageTheme(mode)
              void window.electronAPI?.setReaderPageTheme(mode)
            }}
            chmCompilerPath={chmCompilerPath}
            onChmCompilerPathChange={setChmCompilerPath}
            compileTempDir={compileTempDir}
            onCompileTempDirChange={setCompileTempDir}
            recentMaxCount={recentMaxCount}
            onRecentMaxCountChange={(count) => {
              setRecentMaxCount(count)
              void refreshRecent()
            }}
            onBack={() => closeOverlay()}
          />
        ) : overlay === 'about' ? (
          <AboutView metadata={metadata} onBack={() => closeOverlay()} />
        ) : screen === 'home' ? (
          <HomeView
            recents={recents}
            onOpenChmByPath={openChmFromPath}
            onOpenProjectTab={openProjectTab}
            onClearRecent={handleClearRecent}
            onRefreshRecent={refreshRecent}
            pendingMenuAction={homePendingAction}
            onPendingMenuActionHandled={() => setHomePendingAction(null)}
          />
        ) : activeTab?.kind === 'reader' ? (
          <ReaderView
            tab={activeTab}
            readerEncoding={readerEncoding}
            onReaderStateChange={handleReaderStateChange}
            onInitialPageReady={handleReaderInitialPageReady}
          />
        ) : activeTab?.kind === 'project' ? (
          <ComposerView
            tab={activeTab}
            onOpenChm={(p) => void openChmFromPath(p)}
            onTabTitleChange={handleProjectTabTitle}
            onRegisterTabHandle={registerComposerHandle}
            onDirtyStateChange={handleComposerDirtyChange}
          />
        ) : (
          <HomeView
            recents={recents}
            onOpenChmByPath={openChmFromPath}
            onOpenProjectTab={openProjectTab}
            onClearRecent={handleClearRecent}
            onRefreshRecent={refreshRecent}
            pendingMenuAction={homePendingAction}
            onPendingMenuActionHandled={() => setHomePendingAction(null)}
          />
        )}
      </main>

      <UnsavedChangesDialog
        open={closeTabPrompt != null}
        onOpenChange={(open) => {
          if (!open) setCloseTabPrompt(null)
        }}
        descriptionKey="workspace.tabs.confirmSaveBeforeClose"
        saveLabelKey="composer.saveAndClose"
        onCancel={() => setCloseTabPrompt(null)}
        onDiscard={() => void completeUnsavedClosePrompt('discard')}
        onSave={() => void completeUnsavedClosePrompt('save')}
      />

      <UnsavedChangesDialog
        open={exitPrompt != null}
        onOpenChange={(open) => {
          if (!open) setExitPrompt(null)
        }}
        titleKey="exit.title"
        descriptionKey="exit.descriptionOne"
        description={
          exitPrompt
            ? exitPrompt.tabIds.length === 1
              ? t('exit.descriptionOne', {
                  name:
                    tabs.find((tab) => tab.id === exitPrompt.tabIds[0])?.title ?? '',
                })
              : t('exit.descriptionMany', { count: exitPrompt.tabIds.length })
            : undefined
        }
        saveLabelKey="exit.saveAll"
        onCancel={() => void completeExitPrompt('cancel')}
        onDiscard={() => void completeExitPrompt('discard')}
        onSave={() => void completeExitPrompt('save')}
      />

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} items={paletteItems} />
      <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />

      {chmOpening ? (
        <ChmOpeningOverlay
          fileName={chmOpening.filePath}
          title={t(chmOpening.waitingTabId ? 'reader.openingPage' : 'reader.openingChm')}
          hint={t(chmOpening.phase ? CHM_PHASE_KEY[chmOpening.phase] : 'reader.openingHint')}
          cancelLabel={t('reader.openingCancel')}
          onCancel={cancelChmOpening}
        />
      ) : null}
    </div>
  )
}

interface AppRootProps {
  initialLocale: LocaleMode
}

export function AppRoot({ initialLocale }: AppRootProps) {
  return (
    <I18nProvider initialLocaleMode={initialLocale}>
      <AppDialogProvider>
        <ToastProvider>
          <AppInner />
        </ToastProvider>
      </AppDialogProvider>
    </I18nProvider>
  )
}
