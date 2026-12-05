import { useEffect, useState } from 'react'
import { BookOpen, Minus, X } from 'lucide-react'

import { useI18n } from '@/i18n/i18n-context'
import { cn } from '@/lib/utils'
import type { WindowState } from '@/shared/electron'

interface AppTitleBarProps {
  /** 运行平台（来自 app metadata；浏览器预览时为 web） */
  platform: string
}

/**
 * 无边框窗口的自绘标题栏。
 *
 * - 整条是可拖拽区（`-webkit-app-region: drag`），按钮单独 `no-drag`；
 * - Windows / Linux 右侧显示最小化/最大化/关闭；
 * - macOS 保留系统红绿灯（`titleBarStyle: hiddenInset`），这里只留出安全内边距；
 * - 全屏时隐藏自绘按钮，避免与系统行为重叠。
 */
export function AppTitleBar({ platform }: AppTitleBarProps) {
  const { t } = useI18n()
  const api = window.electronAPI
  const isMac = platform === 'darwin'
  const [state, setState] = useState<WindowState | null>(null)

  useEffect(() => {
    if (!api?.getWindowState) return
    let cancelled = false
    void api.getWindowState().then((next) => {
      if (!cancelled) setState(next)
    })
    const unsubscribe = api.onWindowStateChange((next) => setState(next))
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [api])

  const showControls =
    !isMac && Boolean(api?.toggleMaximizeWindow) && state?.fullscreen !== true
  const maximized = state?.maximized === true

  return (
    <header
      className={cn(
        'app-drag relative flex h-10 shrink-0 select-none items-center border-b border-border/60 bg-card/70 pr-0',
        isMac ? 'pl-[84px]' : 'pl-3',
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-md bg-primary/12 text-primary">
          <BookOpen className="size-3" aria-hidden />
        </span>
        <span className="truncate text-xs font-medium tracking-wide text-muted-foreground">
          {t('app.title')}
        </span>
      </div>

      <div className="app-no-drag ml-auto flex h-full items-stretch">
        {showControls ? (
          <div className="flex items-stretch">
            <WindowButton
              label={t('window.minimize')}
              onClick={() => void api?.minimizeWindow()}
            >
              <Minus className="size-3.5" aria-hidden />
            </WindowButton>
            <WindowButton
              label={maximized ? t('window.restore') : t('window.maximize')}
              onClick={() => void api?.toggleMaximizeWindow()}
            >
              {maximized ? <RestoreGlyph /> : <MaximizeGlyph />}
            </WindowButton>
            <WindowButton
              label={t('window.close')}
              danger
              onClick={() => void api?.closeWindow()}
            >
              <X className="size-4" aria-hidden />
            </WindowButton>
          </div>
        ) : null}
      </div>
    </header>
  )
}

function WindowButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'app-no-drag flex w-11 items-center justify-center text-muted-foreground transition-colors',
        'hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground focus-visible:outline-none',
        danger && 'hover:bg-destructive hover:text-white focus-visible:bg-destructive focus-visible:text-white',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Windows 风格的「最大化」字形：单线方框 */
function MaximizeGlyph() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 10 10"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    >
      <rect x="0.5" y="0.5" width="9" height="9" rx="0.5" />
    </svg>
  )
}

/** Windows 风格的「还原」字形：两个错位的方框 */
function RestoreGlyph() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 10 10"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    >
      <rect x="0.5" y="2.5" width="7" height="7" rx="0.5" />
      <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
    </svg>
  )
}
