import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  CaseSensitive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Copy,
  Minus,
  PanelLeft,
  Pin,
  PinOff,
  Plus,
  Search,
  WholeWord,
  X,
} from 'lucide-react'

import { useAppDialog } from '@/components/app-dialog'
import { Button } from '@/components/ui/button'
import { ChmLoadingPanel } from '@/components/chm-loading-panel'
import { HighlightedText } from '@/components/highlighted-text'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/components/toast-context'
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/zh-Hans'
import { buildChmPageUrl } from '@/lib/chm-url'
import { clearFindInChmIframe, findInChmIframe, previewFindInChmIframe } from '@/lib/find-in-chm-iframe'
import {
  collectPageAnchors,
  parseTocSyncActive,
  sendScrollRestore,
  sendTocSyncAnchors,
} from '@/lib/chm-toc-sync'
import { findTocBreadcrumb } from '@/lib/toc-utils'
import { cn } from '@/lib/utils'
import type { ChmSearchHit, ChmTocItem, ReaderSidePanel, ReaderWidthMode } from '@/shared/electron'
import { FIND_HOTKEY_CHANNEL, type FindHotkeyMessage } from '@/shared/find'
import type { FindOptions } from '@/shared/find'
import type { ReaderUiState, WorkspaceTab } from '@/types/workspace'

// 书签功能尚未实现：不展示空壳入口，避免点进去只有占位文案。
const SIDE_PANELS: ReaderSidePanel[] = ['toc', 'index', 'search']

const ENCODING_OPTIONS: { value: string; labelKey: MessageKey }[] = [
  { value: 'auto', labelKey: 'reader.encoding.auto' },
  { value: 'utf-8', labelKey: 'reader.encoding.utf8' },
  { value: 'gb18030', labelKey: 'reader.encoding.gb18030' },
  { value: 'cp950', labelKey: 'reader.encoding.cp950' },
]

function clampZoom(n: number) {
  return Math.min(500, Math.max(25, n))
}

function defaultReaderUi(tab: WorkspaceTab & { kind: 'reader' }) {
  return (
    tab.readerUi ?? {
      currentPath: tab.entryInternalPath,
      currentFragment: tab.entryFragment,
      sidePanel: 'toc' as ReaderSidePanel,
      zoomPercent: 100,
      widthMode: 'full' as ReaderWidthMode,
    }
  )
}

type TocRow = { item: ChmTocItem; depth: number; key: string }

const TOC_CHUNK_SIZE = 300

function flattenTocRows(
  items: ChmTocItem[],
  depth: number,
  prefix: string,
  out: TocRow[],
): void {
  items.forEach((item, idx) => {
    const key = `${prefix}.${idx}`
    out.push({ item, depth, key })
    if (item.children?.length) {
      flattenTocRows(item.children, depth + 1, key, out)
    }
  })
}

function TocTree({
  items,
  currentPath,
  currentFragment,
  scrollSyncAnchor,
  moreLabel,
  onPick,
}: {
  items: ChmTocItem[]
  currentPath: string
  currentFragment: string
  scrollSyncAnchor: string | null
  moreLabel: string
  onPick: (item: ChmTocItem) => void
}) {
  const [limit, setLimit] = useState(TOC_CHUNK_SIZE)
  const rows = useMemo(() => {
    const out: TocRow[] = []
    flattenTocRows(items, 0, 'toc', out)
    return out
  }, [items])

  useEffect(() => {
    setLimit(TOC_CHUNK_SIZE)
  }, [items])

  const visible = rows.slice(0, limit)
  return (
    <ul className="space-y-0.5">
      {visible.map(({ item, depth, key }) => {
        const active =
          Boolean(item.path) &&
          item.path === currentPath &&
          ((item.fragment ?? '') === (currentFragment || '') ||
            (Boolean(scrollSyncAnchor) && (item.fragment ?? '') === scrollSyncAnchor))
        return (
          <li key={key} style={{ paddingLeft: depth * 12 }}>
            {item.path ? (
              <button
                type="button"
                className={cn(
                  'w-full rounded-md px-2 py-1.5 text-left text-xs transition',
                  active
                    ? 'bg-primary/15 text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
                onClick={() => onPick(item)}
              >
                {item.title}
              </button>
            ) : (
              <span className="block px-2 py-1.5 text-left text-xs font-medium text-foreground/80">
                {item.title}
              </span>
            )}
          </li>
        )
      })}
      {rows.length > limit ? (
        <li>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-full text-xs text-muted-foreground"
            onClick={() => setLimit((n) => n + TOC_CHUNK_SIZE)}
          >
            {moreLabel}
          </Button>
        </li>
      ) : null}
    </ul>
  )
}

function IndexList({
  items,
  currentPath,
  currentFragment,
  scrollSyncAnchor,
  onPick,
}: {
  items: ChmTocItem[]
  currentPath: string
  currentFragment: string
  scrollSyncAnchor: string | null
  onPick: (item: ChmTocItem) => void
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((item, idx) => {
        const active =
          item.path === currentPath &&
          ((item.fragment ?? '') === (currentFragment || '') ||
            (Boolean(scrollSyncAnchor) && (item.fragment ?? '') === scrollSyncAnchor))
        return (
          <li key={`idx-${idx}-${item.path}-${item.title}`}>
            <button
              type="button"
              className={cn(
                'w-full rounded-md px-2 py-1.5 text-left text-xs transition',
                active
                  ? 'bg-primary/15 text-foreground'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
              onClick={() => onPick(item)}
            >
              {item.title}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function FindBar({
  t,
  findQuery,
  setFindQuery,
  findInputRef,
  runFind,
  onClose,
  findResult,
  findOptions,
  setFindOptions,
}: {
  t: (k: MessageKey, vars?: Record<string, string | number>) => string
  findQuery: string
  setFindQuery: (s: string) => void
  findInputRef: React.RefObject<HTMLInputElement | null>
  runFind: (forward: boolean) => void
  onClose: () => void
  findResult: { index: number; total: number } | null
  findOptions: FindOptions
  setFindOptions: (next: FindOptions) => void
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border/60 bg-muted/30 px-3 py-2">
      <Input
        ref={findInputRef}
        className="h-8 max-w-md flex-1 text-sm"
        placeholder={t('reader.findPlaceholder')}
        value={findQuery}
        onChange={(e) => setFindQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') runFind(!e.shiftKey)
        }}
      />
      {findQuery.trim() ? (
        <span role="status" aria-live="polite" className="shrink-0 text-xs">
          {findResult && findResult.total > 0 ? (
            <span className="tabular-nums text-muted-foreground">
              {findResult.index + 1} / {findResult.total}
            </span>
          ) : findResult ? (
            <span className="text-destructive">{t('reader.find.noMatch')}</span>
          ) : null}
        </span>
      ) : null}
      <Button
        type="button"
        size="icon"
        variant={findOptions.caseSensitive ? 'secondary' : 'ghost'}
        className="size-8"
        aria-pressed={findOptions.caseSensitive}
        aria-label={t('reader.find.caseSensitive')}
        title={t('reader.find.caseSensitive')}
        onClick={() => setFindOptions({ ...findOptions, caseSensitive: !findOptions.caseSensitive })}
      >
        <CaseSensitive className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        size="icon"
        variant={findOptions.wholeWord ? 'secondary' : 'ghost'}
        className="size-8"
        aria-pressed={findOptions.wholeWord}
        aria-label={t('reader.find.wholeWord')}
        title={t('reader.find.wholeWord')}
        onClick={() => setFindOptions({ ...findOptions, wholeWord: !findOptions.wholeWord })}
      >
        <WholeWord className="size-4" aria-hidden />
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => runFind(false)}>
        {t('reader.findPrev')}
      </Button>
      <Button type="button" size="sm" onClick={() => runFind(true)}>
        {t('reader.findNext')}
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" onClick={onClose}>
        <X className="size-4" />
      </Button>
    </div>
  )
}

function SearchPanel({
  t,
  searchQuery,
  setSearchQuery,
  searchBusy,
  searchHits,
  searchProgress,
  hasSearched,
  runFullSearch,
  cancelSearch,
  openSearchHit,
}: {
  t: (k: MessageKey, vars?: Record<string, string | number>) => string
  searchQuery: string
  setSearchQuery: (s: string) => void
  searchBusy: boolean
  searchHits: ChmSearchHit[]
  searchProgress: { scanned: number; total: number } | null
  hasSearched: boolean
  runFullSearch: () => void
  cancelSearch: () => void
  openSearchHit: (hit: ChmSearchHit) => void
}) {
  return (
    <div className="space-y-2">
      <SearchQueryForm
        t={t}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        searchBusy={searchBusy}
        runFullSearch={runFullSearch}
      />
      {searchBusy ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
            {searchProgress && searchProgress.total > 0
              ? t('reader.search.progress', {
                  percent: Math.min(
                    99,
                    Math.round((searchProgress.scanned / searchProgress.total) * 100),
                  ),
                })
              : t('reader.searchScanning')}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={cancelSearch}
            >
              {t('reader.search.cancel')}
            </Button>
          </div>
          <div
            className="h-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              searchProgress && searchProgress.total > 0
                ? Math.min(
                    99,
                    Math.round((searchProgress.scanned / searchProgress.total) * 100),
                  )
                : 0
            }
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200"
              style={{
                width: `${
                  searchProgress && searchProgress.total > 0
                    ? Math.min(
                        99,
                        Math.round((searchProgress.scanned / searchProgress.total) * 100),
                      )
                    : 8
                }%`,
              }}
            />
          </div>
        </div>
      ) : !hasSearched ? (
        <p className="text-xs text-muted-foreground">{t('reader.searchPlaceholder')}</p>
      ) : searchHits.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('reader.search.empty')}</p>
      ) : (
        <ul
          id="reader-search-results"
          aria-label={t('reader.search.resultsLabel')}
          className="space-y-2"
        >
          <li className="text-xs text-muted-foreground" role="status" aria-live="polite">
            {t('reader.search.total', { count: searchHits.length })}
          </li>
          {searchHits.map((hit) => (
            <li key={`${hit.path}-${hit.title}`}>
              <button
                type="button"
                className="w-full rounded-md border border-border/50 px-2 py-2 text-left transition hover:bg-muted/50"
                onClick={() => openSearchHit(hit)}
              >
                <p className="text-xs font-medium">
                  <HighlightedText text={hit.title} query={searchQuery} />
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                  <HighlightedText text={hit.snippet} query={searchQuery} />
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SearchQueryForm({
  t,
  searchQuery,
  setSearchQuery,
  searchBusy,
  runFullSearch,
}: {
  t: (k: MessageKey, vars?: Record<string, string | number>) => string
  searchQuery: string
  setSearchQuery: (s: string) => void
  searchBusy: boolean
  runFullSearch: () => void
}) {
  return (
    <div className="flex gap-1">
      <Input
        className="h-8 text-xs"
        placeholder={t('reader.searchPlaceholder')}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void runFullSearch()
        }}
      />
      <Button
        type="button"
        size="sm"
        className="h-8 shrink-0"
        disabled={searchBusy}
        onClick={() => void runFullSearch()}
      >
        {searchBusy ? t('reader.searchScanning') : t('reader.searchGo')}
      </Button>
    </div>
  )
}

export function ReaderView({
  tab,
  readerEncoding,
  onReaderStateChange,
  onInitialPageReady,
}: {
  tab: WorkspaceTab & { kind: 'reader' }
  readerEncoding: string
  onReaderStateChange: (tabId: string, patch: ReaderUiState) => void
  onInitialPageReady?: (tabId: string) => void
}) {
  const { t } = useI18n()
  const dialog = useAppDialog()
  const toast = useToast()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const tabRef = useRef(tab)
  tabRef.current = tab
  const initial = defaultReaderUi(tab)
  // 旧会话可能把书签页签持久化下来；书签功能未上线时回退到目录。
  const [side, setSide] = useState<ReaderSidePanel>(
    initial.sidePanel === 'bookmarks' ? 'toc' : initial.sidePanel,
  )
  const [currentPath, setCurrentPath] = useState(initial.currentPath)
  const [currentFragment, setCurrentFragment] = useState(initial.currentFragment ?? '')
  const [zoomPercent, setZoomPercent] = useState(initial.zoomPercent)

  // 菜单/快捷键（Cmd/Ctrl +/-/0）通过自定义事件驱动阅读器缩放。
  useEffect(() => {
    const onZoom = (event: Event) => {
      const direction = (event as CustomEvent<string>).detail
      setZoomPercent((current) =>
        direction === 'in'
          ? clampZoom(current + 10)
          : direction === 'out'
            ? clampZoom(current - 10)
            : 100,
      )
    }
    window.addEventListener('chm:reader-zoom', onZoom)
    return () => window.removeEventListener('chm:reader-zoom', onZoom)
  }, [])
  const [widthMode, setWidthMode] = useState<ReaderWidthMode>(initial.widthMode)
  // 滚动位置（0–1）：仅用于重新打开标签时恢复，不参与每次滚动的高频持久化 UI。
  const [scrollRatio, setScrollRatio] = useState(initial.scrollRatio ?? 0)
  const pendingScrollRestoreRef = useRef<number | null>(
    !initial.currentFragment && initial.scrollRatio ? initial.scrollRatio : null,
  )
  const lastPathRef = useRef<string | null>(null)
  /** 当前会话生效的正文编码（会话覆盖 → 按文件记忆 → 全局默认） */
  const [encoding, setEncoding] = useState(readerEncoding)
  const [invert, setInvert] = useState(false)

  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findOptions, setFindOptions] = useState<FindOptions>({
    caseSensitive: false,
    wholeWord: false,
  })
  const [findResult, setFindResult] = useState<{ index: number; total: number } | null>(null)
  const findInputRef = useRef<HTMLInputElement>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchBusy, setSearchBusy] = useState(false)
  const [searchHits, setSearchHits] = useState<ChmSearchHit[]>([])
  const [searchProgress, setSearchProgress] = useState<{
    scanned: number
    total: number
  } | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [pendingFind, setPendingFind] = useState<string | null>(null)
  const searchSeqRef = useRef(0)
  const [pageLoading, setPageLoading] = useState(true)
  const initialPageReadyRef = useRef(false)
  /** RD-06 滚动同步：iframe 回报的当前激活锚点（独立于 currentFragment，避免 remount） */
  const [scrollSyncAnchor, setScrollSyncAnchor] = useState<string | null>(null)

  const pushState = useCallback(
    (patch: Partial<ReaderUiState>) => {
      onReaderStateChange(tab.id, {
        currentPath: patch.currentPath ?? currentPath,
        currentFragment: patch.currentFragment ?? currentFragment,
        sidePanel: patch.sidePanel ?? side,
        zoomPercent: patch.zoomPercent ?? zoomPercent,
        widthMode: patch.widthMode ?? widthMode,
        scrollRatio: patch.scrollRatio ?? scrollRatio,
      })
    },
    [
      currentFragment,
      currentPath,
      onReaderStateChange,
      scrollRatio,
      side,
      tab.id,
      widthMode,
      zoomPercent,
    ],
  )

  useEffect(() => {
    pushState({})
  }, [currentPath, currentFragment, side, zoomPercent, widthMode, scrollRatio, pushState])

  // 用户切换到另一个页面时，从顶部开始阅读（会话切换由下方 tab.sessionId effect 重置）。
  useEffect(() => {
    if (lastPathRef.current !== null && lastPathRef.current !== currentPath) {
      setScrollRatio(0)
      pendingScrollRestoreRef.current = null
    }
    lastPathRef.current = currentPath
  }, [currentPath])

  useEffect(() => {
    const ui = defaultReaderUi(tabRef.current)
    setCurrentPath(ui.currentPath)
    setCurrentFragment(ui.currentFragment ?? '')
    setSide(ui.sidePanel)
    setZoomPercent(ui.zoomPercent)
    setWidthMode(ui.widthMode)
    setScrollRatio(ui.scrollRatio ?? 0)
    pendingScrollRestoreRef.current =
      !ui.currentFragment && ui.scrollRatio ? ui.scrollRatio : null
    lastPathRef.current = ui.currentPath
    setPageLoading(true)
    initialPageReadyRef.current = false
  }, [tab.sessionId])

  // 会话编码：优先使用该 CHM 记住的编码，避免每次打开都要手动切换
  useEffect(() => {
    let cancelled = false
    const api = window.electronAPI
    if (!api) {
      setEncoding(readerEncoding)
      return
    }
    void api.getChmSessionEncoding(tab.sessionId).then((value) => {
      if (!cancelled && value) {
        setEncoding(value)
      }
    })
    return () => {
      cancelled = true
    }
  }, [tab.sessionId, readerEncoding])

  const changeEncoding = useCallback(
    async (next: string) => {
      const api = window.electronAPI
      if (!api) return
      const res = await api.setChmSessionEncoding(tab.sessionId, next)
      if (res.ok) {
        setEncoding(next)
        const labelKey =
          ENCODING_OPTIONS.find((option) => option.value === next)?.labelKey ??
          'reader.encoding.auto'
        toast.showToast({
          message: t('toast.encodingChanged', { encoding: t(labelKey) }),
        })
      }
    },
    [tab.sessionId, t, toast],
  )

  // 反色阅读：按 CHM 文件记忆；默认关闭，只在用户点击后生效
  useEffect(() => {
    let cancelled = false
    const api = window.electronAPI
    if (!api) {
      setInvert(false)
      return
    }
    void api.getChmSessionInvert(tab.sessionId).then((value) => {
      if (!cancelled) {
        setInvert(value)
      }
    })
    return () => {
      cancelled = true
    }
  }, [tab.sessionId])

  const toggleInvert = useCallback(async () => {
    const api = window.electronAPI
    const next = !invert
    if (!api) {
      setInvert(next)
      return
    }
    const res = await api.setChmSessionInvert(tab.sessionId, next)
    if (res.ok) {
      setInvert(next)
    }
  }, [invert, tab.sessionId])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    return api.onChmSearchProgress((progress) => {
      if (progress.sessionId === tab.sessionId) {
        setSearchProgress({ scanned: progress.scanned, total: progress.total })
      }
    })
  }, [tab.sessionId])

  const frameSrc = buildChmPageUrl(tab.sessionId, currentPath, currentFragment || undefined)

  useEffect(() => {
    setPageLoading(true)
  }, [frameSrc])

  // RD-06：接收 iframe 滚动同步回报，更新目录高亮锚点
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return
      const parsed = parseTocSyncActive(e.data)
      if (parsed) {
        setScrollSyncAnchor(parsed.anchor)
        // 首屏恢复尚未完成时忽略回报，避免 0 覆盖待恢复的位置。
        if (parsed.scrollRatio !== null && pendingScrollRestoreRef.current === null) {
          setScrollRatio(parsed.scrollRatio)
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // 页面切换时清空滚动同步锚点（避免旧页面锚点误高亮）
  useEffect(() => {
    setScrollSyncAnchor(null)
  }, [currentPath, tab.sessionId])

  const syncFromIframe = useCallback((): { path: string; fragment: string } | null => {
    const w = iframeRef.current?.contentWindow
    if (!w) return null
    try {
      const u = new URL(w.location.href)
      if (u.protocol !== 'chm:' || u.hostname !== tab.sessionId) return null
      const path = decodeURIComponent(u.pathname) || '/'
      const fragment = u.hash.startsWith('#') ? u.hash.slice(1) : u.hash
      setCurrentPath(path)
      setCurrentFragment(fragment)
      return { path, fragment }
    } catch {
      /* 导航中 */
      return null
    }
  }, [tab.sessionId])

  useEffect(() => {
    const el = iframeRef.current
    if (!el) return
    const fn = () => {
      const synced = syncFromIframe()
      setPageLoading(false)
      // RD-06：告知 iframe 当前页面可高亮的目录锚点（用 iframe 真实 URL，而非闭包 state）
      const anchors = collectPageAnchors(tab.toc, synced?.path ?? currentPath)
      sendTocSyncAnchors(el, anchors)
      if (pendingScrollRestoreRef.current !== null) {
        sendScrollRestore(el, pendingScrollRestoreRef.current)
        pendingScrollRestoreRef.current = null
      }
      if (!initialPageReadyRef.current) {
        initialPageReadyRef.current = true
        onInitialPageReady?.(tab.id)
      }
      if (pendingFind) {
        const q = pendingFind
        setPendingFind(null)
        window.setTimeout(() => {
          findInChmIframe(el, q, true)
        }, 50)
      }
    }
    el.addEventListener('load', fn)
    return () => el.removeEventListener('load', fn)
  }, [syncFromIframe, frameSrc, pendingFind, onInitialPageReady, tab.id, currentPath, tab.toc])

  const onTocPick = useCallback((item: ChmTocItem) => {
    if (!item.path) return
    setCurrentPath(item.path)
    setCurrentFragment(item.fragment ?? '')
  }, [])

  const runFind = useCallback(
    (forward: boolean, options: FindOptions = findOptions) => {
      const q = findQuery.trim()
      if (!q) return
      findInChmIframe(iframeRef.current, q, forward, options)
    },
    [findQuery, findOptions],
  )

  useEffect(() => {
    const handler = (event: Event) => {
      const direction = (event as CustomEvent<'next' | 'prev'>).detail
      runFind(direction !== 'prev')
    }
    window.addEventListener('chm:reader-find', handler)
    return () => window.removeEventListener('chm:reader-find', handler)
  }, [runFind])

  const changeFindOptions = useCallback(
    (next: FindOptions) => {
      setFindOptions(next)
      setFindResult(null)
      if (findQuery.trim()) {
        window.setTimeout(() => runFind(true, next), 0)
      }
    },
    [findQuery, runFind],
  )

  const toggleFindBar = useCallback(() => {
    setFindOpen((open) => {
      const next = !open
      if (next) {
        window.setTimeout(() => findInputRef.current?.focus(), 0)
      }
      return next
    })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFindOpen(true)
        window.setTimeout(() => findInputRef.current?.focus(), 0)
      }
      if (e.key === 'Escape' && findOpen) setFindOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [findOpen])

  // 焦点在 CHM iframe 内时由注入脚本转发 Ctrl/Cmd+F（Escape 关闭查找栏）。
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as FindHotkeyMessage | null
      if (!data || data.channel !== FIND_HOTKEY_CHANNEL) return
      const frame = iframeRef.current
      if (!frame || event.source !== frame.contentWindow) return
      if (data.kind === 'open') {
        setFindOpen(true)
        window.setTimeout(() => findInputRef.current?.focus(), 0)
        return
      }
      if (data.kind === 'close') setFindOpen(false)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!findOpen) return
    const q = findQuery.trim()
    const timer = window.setTimeout(() => {
      if (!q) {
        clearFindInChmIframe(iframeRef.current)
        return
      }
      previewFindInChmIframe(iframeRef.current, q, findOptions)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [findQuery, findOpen, findOptions])

  // 反色由注入脚本在页面内部实现（整页反色 + 图片再反一次），避免图片颜色失真。
  useEffect(() => {
    const frame = iframeRef.current
    if (!frame) return
    const send = () =>
      frame.contentWindow?.postMessage(
        { channel: 'chm-assistant-set-invert', enabled: invert },
        '*',
      )
    send()
    frame.addEventListener('load', send)
    return () => frame.removeEventListener('load', send)
  }, [invert, frameSrc])

  useEffect(() => {
    if (!findOpen) {
      clearFindInChmIframe(iframeRef.current)
      setFindResult(null)
    }
  }, [findOpen])

  useEffect(() => {
    setFindResult(null)
  }, [findQuery, findOptions])

  // 注入脚本回传命中总数/当前序号，用于查找栏的 n / m 反馈。
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | { channel?: string; found?: boolean; index?: number; total?: number }
        | null
      if (!data || data.channel !== 'chm-assistant-find-result') return
      const frame = iframeRef.current
      if (!frame || event.source !== frame.contentWindow) return
      setFindResult({ index: data.index ?? 0, total: data.total ?? 0 })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    const iframe = iframeRef.current
    return () => clearFindInChmIframe(iframe)
  }, [frameSrc])

  const runFullSearch = useCallback(async () => {
    const q = searchQuery.trim()
    if (!q || !window.electronAPI) {
      setSearchHits([])
      return
    }
    const seq = ++searchSeqRef.current
    setHasSearched(true)
    setSearchBusy(true)
    setSearchHits([])
    setSearchProgress(null)
    try {
      const hits = await window.electronAPI.searchChmSession(tab.sessionId, q)
      if (seq !== searchSeqRef.current) return
      setSearchHits(hits)
    } finally {
      if (seq === searchSeqRef.current) {
        setSearchBusy(false)
        setSearchProgress(null)
      }
    }
  }, [searchQuery, tab.sessionId])

  const cancelSearch = useCallback(() => {
    searchSeqRef.current += 1
    setSearchBusy(false)
    setSearchProgress(null)
    setHasSearched(false)
    void window.electronAPI?.cancelChmSearch(tab.sessionId)
  }, [tab.sessionId])

  useEffect(() => {
    searchSeqRef.current += 1
    setSearchBusy(false)
    setSearchHits([])
    setSearchProgress(null)
    setHasSearched(false)
  }, [tab.sessionId])

  const openSearchHit = useCallback(
    (hit: ChmSearchHit) => {
      setCurrentPath(hit.path)
      setCurrentFragment('')
      if (searchQuery.trim()) setPendingFind(searchQuery.trim())
    },
    [searchQuery],
  )

  const copyFromReader = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const win = iframeRef.current?.contentWindow
    let text = ''
    try {
      const sel = win?.getSelection()?.toString().trim()
      if (sel) {
        text = sel
      }
    } catch {
      /* cross-origin unlikely on chm: */
    }
    if (!text) {
      const res = await api.readChmPagePlainText(tab.sessionId, currentPath)
      if (!res.ok) {
        await dialog.showAlert({
          titleKey: 'dialog.errorTitle',
          descriptionKey: 'reader.copyFailed',
        })
        return
      }
      text = res.text
    }
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      await dialog.showAlert({
        titleKey: 'dialog.errorTitle',
        descriptionKey: 'reader.copyFailed',
      })
      return
    }
    toast.showToast({ message: t('reader.copyDone'), variant: 'success' })
  }, [currentPath, dialog, tab.sessionId, t, toast])

  const sideLabel = (key: ReaderSidePanel) => {
    const map: Record<ReaderSidePanel, MessageKey> = {
      toc: 'reader.side.toc',
      index: 'reader.side.index',
      search: 'reader.side.search',
      bookmarks: 'reader.side.bookmarks',
    }
    return t(map[key])
  }

  const breadcrumb = findTocBreadcrumb(tab.toc, currentPath, currentFragment)
  const zoomStyle: CSSProperties = { zoom: `${zoomPercent}%` }
  const [toolbarHover, setToolbarHover] = useState(false)
  const [toolbarPinned, setToolbarPinned] = useState(() =>
    readStoredFlag('chm:reader-toolbar-pinned', false),
  )
  const [sideCollapsed, setSideCollapsed] = useState(() =>
    readStoredFlag('chm:reader-side-collapsed', true),
  )
  useEffect(() => {
    writeStoredFlag('chm:reader-toolbar-pinned', toolbarPinned)
  }, [toolbarPinned])
  useEffect(() => {
    writeStoredFlag('chm:reader-side-collapsed', sideCollapsed)
  }, [sideCollapsed])
  const toolbarExpanded = toolbarPinned || toolbarHover
  const locationLabel =
    breadcrumb.length > 0
      ? breadcrumb.map((b) => b.title).join(' › ')
      : tab.chmTitle || tab.title

  return (
    <div className="flex h-full flex-col">
      <div
        data-reader-toolbar
        className="shrink-0 border-b border-border/60 bg-card/40"
        onMouseEnter={() => setToolbarHover(true)}
        onMouseLeave={() => {
          if (toolbarPinned) return
          const active = document.activeElement
          if (
            active instanceof HTMLElement &&
            active.closest('[data-reader-toolbar]')
          ) {
            return
          }
          setToolbarHover(false)
        }}
      >
        {toolbarExpanded ? (
      <div className="flex h-12 shrink-0 items-center gap-1 overflow-hidden px-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-pressed={!sideCollapsed}
          aria-label={sideCollapsed ? t('reader.sidebar.show') : t('reader.sidebar.hide')}
          title={sideCollapsed ? t('reader.sidebar.show') : t('reader.sidebar.hide')}
          onClick={() => setSideCollapsed((v) => !v)}
        >
          <PanelLeft className="size-4" />
        </Button>
        <Button
          type="button"
          variant={toolbarPinned ? 'secondary' : 'ghost'}
          size="icon"
          className="size-8"
          aria-pressed={toolbarPinned}
          aria-label={toolbarPinned ? t('reader.toolbar.unpin') : t('reader.toolbar.pin')}
          title={toolbarPinned ? t('reader.toolbar.unpin') : t('reader.toolbar.pin')}
          onClick={() => setToolbarPinned((v) => !v)}
        >
          {toolbarPinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </Button>
        <ToolbarDivider />
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t('reader.nav.back')}
            title={t('reader.nav.back')}
            onClick={() => iframeRef.current?.contentWindow?.history.back()}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t('reader.nav.forward')}
            title={t('reader.nav.forward')}
            onClick={() => iframeRef.current?.contentWindow?.history.forward()}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <ToolbarDivider />

        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => setZoomPercent(clampZoom(zoomPercent - 10))}
            aria-label={t('reader.zoom.out')}
            title={t('reader.zoom.out')}
          >
            <Minus className="size-4" />
          </Button>
          <span className="w-11 text-center text-xs tabular-nums text-muted-foreground">
            {zoomPercent}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => setZoomPercent(clampZoom(zoomPercent + 10))}
            aria-label={t('reader.zoom.in')}
            title={t('reader.zoom.in')}
          >
            <Plus className="size-4" />
          </Button>
        </div>

        <ToolbarDivider />

        <div className="flex items-center rounded-md border border-input/80 p-0.5">
          <Button
            type="button"
            variant={widthMode === 'fit' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-6 rounded-sm px-2 text-xs"
            aria-pressed={widthMode === 'fit'}
            onClick={() => setWidthMode('fit')}
          >
            {t('reader.width.fit')}
          </Button>
          <Button
            type="button"
            variant={widthMode === 'full' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-6 rounded-sm px-2 text-xs"
            aria-pressed={widthMode === 'full'}
            onClick={() => setWidthMode('full')}
          >
            {t('reader.width.full')}
          </Button>
        </div>

        <ToolbarDivider />

        <Button
          type="button"
          variant={findOpen ? 'secondary' : 'ghost'}
          size="sm"
          className="h-8 gap-1.5 text-xs"
          aria-pressed={findOpen}
          onClick={toggleFindBar}
        >
          <Search className="size-3.5" />
          {t('reader.find')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          title={t('reader.copyPage')}
          onClick={() => void copyFromReader()}
        >
          <Copy className="size-3.5" />
          {t('reader.copy')}
        </Button>

        <Select value={encoding} onValueChange={(next) => void changeEncoding(next)}>
          <SelectTrigger
            size="sm"
            variant="ghost"
            aria-label={t('reader.encoding')}
            title={t('reader.encoding')}
            className="ml-1 h-8 w-[9.5rem] cursor-pointer gap-1 text-xs text-muted-foreground"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" className="min-w-(--radix-select-trigger-width)">
            {ENCODING_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                {t(opt.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant={invert ? 'secondary' : 'ghost'}
          size="sm"
          className="h-8 gap-1.5 text-xs"
          title={t('reader.invertHint')}
          aria-pressed={invert}
          onClick={() => void toggleInvert()}
        >
          <Contrast className="size-3.5" />
          {t('reader.invert')}
        </Button>

        <div className="ml-auto hidden min-w-0 pl-2 text-right text-xs text-muted-foreground lg:block">
          {tab.chmTitle ? (
            <span className="font-medium text-foreground">{tab.chmTitle}</span>
          ) : null}
          {breadcrumb.length > 0 ? (
            <span className="ml-1">
              {breadcrumb.map((b, i) => (
                <span key={`${b.path}-${b.title}-${i}`}>
                  {i > 0 ? <span className="mx-1 text-border">›</span> : null}
                  {b.title}
                </span>
              ))}
            </span>
          ) : (
            <span className="ml-1 break-all">
              {currentPath}
              {currentFragment ? `#${currentFragment}` : ''}
            </span>
          )}
        </div>
      </div>
        ) : (
          <div className="flex h-9 items-center gap-1 px-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-pressed={!sideCollapsed}
              aria-label={sideCollapsed ? t('reader.sidebar.show') : t('reader.sidebar.hide')}
              title={sideCollapsed ? t('reader.sidebar.show') : t('reader.sidebar.hide')}
              onClick={() => setSideCollapsed((v) => !v)}
            >
              <PanelLeft className="size-4" />
            </Button>
            <span className="min-w-0 flex-1 truncate pl-1 text-xs text-muted-foreground" title={locationLabel}>
              {locationLabel}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('reader.find')}
              title={t('reader.find')}
              onClick={() => setFindOpen(true)}
            >
              <Search className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('reader.toolbar.expand')}
              title={t('reader.toolbar.expand')}
              aria-expanded={false}
              onClick={() => setToolbarHover(true)}
            >
              <ChevronDown className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

      {findOpen ? (
        <FindBar
          t={t}
          findQuery={findQuery}
          setFindQuery={setFindQuery}
          findInputRef={findInputRef}
          runFind={runFind}
          onClose={() => setFindOpen(false)}
          findResult={findResult}
          findOptions={findOptions}
          setFindOptions={changeFindOptions}
        />
      ) : null}

      <div className="flex min-h-0 flex-1">
        {sideCollapsed ? null : (
        <aside className="flex w-[272px] shrink-0 flex-col border-r border-border/60 bg-card/30">
          <SidePanelTabs
            side={side}
            sideLabel={sideLabel}
            onSideChange={(key: ReaderSidePanel) => {
              setSide(key)
              pushState({ sidePanel: key })
            }}
          />
          <div className="flex-1 overflow-auto p-3 text-sm">
            {side === 'toc' ? (
              tab.toc.length === 0 ? (
                <p className="text-muted-foreground">{t('reader.tocEmpty')}</p>
              ) : (
                <TocTree
                  items={tab.toc}
                  currentPath={currentPath}
                  currentFragment={currentFragment}
                  scrollSyncAnchor={scrollSyncAnchor}
                  moreLabel={t('reader.tocMore')}
                  onPick={onTocPick}
                />
              )
            ) : side === 'index' ? (
              tab.index.length === 0 ? (
                <p className="text-muted-foreground">{t('reader.indexEmpty')}</p>
              ) : (
                <IndexList
                  items={tab.index}
                  currentPath={currentPath}
                  currentFragment={currentFragment}
                  scrollSyncAnchor={scrollSyncAnchor}
                  onPick={onTocPick}
                />
              )
            ) : (
              <SearchPanel
                t={t}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                searchBusy={searchBusy}
                searchHits={searchHits}
                searchProgress={searchProgress}
                hasSearched={hasSearched}
                runFullSearch={runFullSearch}
                cancelSearch={cancelSearch}
                openSearchHit={openSearchHit}
              />
            )}
          </div>
        </aside>
        )}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <div
            className={cn(
              'mx-auto flex h-full min-h-0 w-full flex-col p-4',
              widthMode === 'fit' ? 'max-w-4xl' : 'max-w-none',
            )}
          >
            <div className="relative flex min-h-0 flex-1 flex-col" style={zoomStyle}>
              {pageLoading ? (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/85 backdrop-blur-[1px]">
                  <ChmLoadingPanel
                    title={t('reader.openingPage')}
                    fileName={tab.title}
                    className="py-4"
                  />
                </div>
              ) : null}
              <iframe
                ref={iframeRef}
                key={`${tab.sessionId}:${encoding}:${currentPath}#${currentFragment}`}
                title={t('reader.frameTitle')}
                className={cn(
                  'min-h-0 flex-1 w-full border-0 bg-background transition-opacity duration-200',
                  pageLoading ? 'opacity-0' : 'opacity-100',
                  )}
                src={frameSrc}
                sandbox="allow-scripts allow-same-origin allow-popups"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function SidePanelTabs({
  side,
  sideLabel,
  onSideChange,
}: {
  side: ReaderSidePanel
  sideLabel: (k: ReaderSidePanel) => string
  onSideChange: (k: ReaderSidePanel) => void
}) {
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className="flex gap-0.5 border-b border-border/60 bg-card/30 px-2 py-1.5"
    >
      {SIDE_PANELS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={side === key}
          className={cn(
            'flex-1 rounded-md px-1 py-1.5 text-xs font-medium transition-colors',
            side === key
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
          )}
          onClick={() => onSideChange(key)}
        >
          {sideLabel(key)}
        </button>
      ))}
    </div>
  )
}

function ToolbarDivider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
}

function readStoredFlag(key: string, fallback: boolean): boolean {
  try {
    const value = window.localStorage.getItem(key)
    if (value === null) return fallback
    return value === '1'
  } catch {
    return fallback
  }
}

function writeStoredFlag(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch {
    /* ignore */
  }
}
