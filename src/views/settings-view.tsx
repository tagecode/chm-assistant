import { useCallback, useEffect, useState } from 'react'
import { MonitorCog, MoonStar, Search, SunMedium, Trees } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/zh-Hans'
import { compilerStatusMessageKey } from '@/lib/compiler-ui'
import { cn } from '@/lib/utils'
import {
  RECENT_MAX_COUNT_DEFAULT,
  RECENT_MAX_COUNT_MAX,
  RECENT_MAX_COUNT_MIN,
} from '@/shared/recent'
import type {
  AppUpdateStatus,
  CompilerStatus,
  LocaleMode,
  ReaderPageTheme,
  ThemeMode,
} from '@/shared/electron'

interface SettingsViewProps {
  theme: ThemeMode
  onThemeChange: (t: ThemeMode) => void
  localeMode: LocaleMode
  onLocaleChange: (l: LocaleMode) => void
  readerEncoding: string
  onReaderEncodingChange: (v: string) => void
  readerPageTheme: ReaderPageTheme
  onReaderPageThemeChange: (v: ReaderPageTheme) => void
  chmCompilerPath: string
  onChmCompilerPathChange: (v: string) => void
  compileTempDir: string
  onCompileTempDirChange: (v: string) => void
  recentMaxCount: number
  onRecentMaxCountChange: (v: number) => void
  onBack: () => void
}

type SettingsSection =
  | 'theme'
  | 'readerPage'
  | 'locale'
  | 'encoding'
  | 'recent'
  | 'compiler'
  | 'temp'
  | 'update'

const SETTINGS_SECTIONS: Array<{ id: SettingsSection; labelKey: MessageKey }> = [
  { id: 'theme', labelKey: 'settings.theme' },
  { id: 'readerPage', labelKey: 'settings.readerPage' },
  { id: 'locale', labelKey: 'settings.locale' },
  { id: 'encoding', labelKey: 'settings.readerEncoding' },
  { id: 'recent', labelKey: 'settings.recentMax' },
  { id: 'compiler', labelKey: 'settings.compiler' },
  { id: 'temp', labelKey: 'settings.compileTemp' },
  { id: 'update', labelKey: 'settings.update' },
]

const themeOptions: Array<{
  value: ThemeMode
  icon: typeof MonitorCog
}> = [
  { value: 'system', icon: MonitorCog },
  { value: 'light', icon: SunMedium },
  { value: 'dark', icon: MoonStar },
  { value: 'sepia', icon: Trees },
]

export function SettingsView({
  theme,
  onThemeChange,
  localeMode,
  onLocaleChange,
  readerEncoding,
  onReaderEncodingChange,
  readerPageTheme,
  onReaderPageThemeChange,
  chmCompilerPath,
  onChmCompilerPathChange,
  compileTempDir,
  onCompileTempDirChange,
  recentMaxCount,
  onRecentMaxCountChange,
  onBack,
}: SettingsViewProps) {
  const { t } = useI18n()
  const [compilerStatus, setCompilerStatus] = useState<CompilerStatus | null>(null)
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null)
  const [compileTempError, setCompileTempError] = useState<MessageKey | null>(null)
  const [recentMaxDraft, setRecentMaxDraft] = useState(String(recentMaxCount))
  const [filterText, setFilterText] = useState('')
  const [activeSection, setActiveSection] = useState<SettingsSection | null>(null)

  const refreshCompilerStatus = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    setCompilerStatus(await api.getCompilerStatus())
  }, [])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    let cancelled = false
    void api.getCompilerStatus().then((status) => {
      if (!cancelled) setCompilerStatus(status)
    })
    return () => {
      cancelled = true
    }
  }, [chmCompilerPath])

  useEffect(() => {
    setRecentMaxDraft(String(recentMaxCount))
  }, [recentMaxCount])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    let cancelled = false
    void api.getUpdateStatus().then((next) => {
      if (!cancelled) setUpdateStatus(next)
    })
    const unsubscribe = api.onUpdateStatus((next) => {
      if (!cancelled) setUpdateStatus(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  function handleTheme(next: ThemeMode) {
    void onThemeChange(next)
  }

  async function persistCompilerPath(next: string) {
    onChmCompilerPathChange(next)
    await window.electronAPI?.setChmCompilerPath(next)
    await refreshCompilerStatus()
  }

  async function persistRecentMaxCount(raw: string) {
    const parsed = Number.parseInt(raw, 10)
    const persisted =
      (await window.electronAPI?.setRecentMaxCount(parsed)) ??
      (Number.isFinite(parsed) ? parsed : RECENT_MAX_COUNT_DEFAULT)
    onRecentMaxCountChange(persisted)
    setRecentMaxDraft(String(persisted))
  }

  async function persistCompileTempDir(next: string) {
    const api = window.electronAPI
    if (!api) return
    const result = await api.setCompileTempDir(next)
    if (!result.ok) {
      setCompileTempError(
        result.code === 'non_ascii'
          ? 'settings.compileTemp.errorNonAscii'
          : 'settings.compileTemp.errorInvalid',
      )
      return
    }
    setCompileTempError(null)
    onCompileTempDirChange(result.path)
  }

  function updateStatusText(): string {
    if (!window.electronAPI) return t('settings.update.dev')
    switch (updateStatus?.phase) {
      case 'dev':
        return t('settings.update.dev')
      case 'portable':
        return t('settings.update.portable')
      case 'checking':
        return t('settings.update.checking')
      case 'current':
        return updateStatus.version
          ? `${t('settings.update.current')} ${updateStatus.version}`
          : t('settings.update.current')
      case 'downloading':
        return `${t('settings.update.downloading')} ${updateStatus.version ?? ''} ${updateStatus.percent ?? 0}%`
      case 'ready':
        return updateStatus.version
          ? `${t('settings.update.ready')} ${updateStatus.version}`
          : t('settings.update.ready')
      case 'error':
        return updateStatus.message
          ? `${t('settings.update.error')}：${updateStatus.message}`
          : t('settings.update.error')
      default:
        return t('settings.update.idle')
    }
  }

  const filter = filterText.trim().toLowerCase()
  const matchesFilter = (...terms: string[]) =>
    !filter || terms.some((term) => term.toLowerCase().includes(filter))
  const sectionShown = {
    theme: matchesFilter(
      t('settings.theme'),
      t('settings.theme.system'),
      t('settings.theme.light'),
      t('settings.theme.dark'),
      t('settings.theme.sepia'),
    ),
    readerPage: matchesFilter(
      t('settings.readerPage'),
      t('settings.readerPageHint'),
      t('settings.readerPage.auto'),
      t('settings.readerPage.light'),
      t('settings.readerPage.invert'),
    ),
    locale: matchesFilter(
      t('settings.locale'),
      t('settings.locale.system'),
      t('settings.locale.zhHans'),
      t('settings.locale.zhHant'),
      t('settings.locale.en'),
    ),
    encoding: matchesFilter(
      t('settings.readerEncoding'),
      t('settings.readerEncodingHint'),
      t('settings.encoding.auto'),
      t('settings.encoding.utf8'),
      t('settings.encoding.gbk'),
    ),
    recent: matchesFilter(
      t('settings.recentMax'),
      t('settings.recentMaxHint'),
      t('settings.recentMaxLabel'),
    ),
    compiler: matchesFilter(t('settings.compiler'), t('settings.compiler.hint')),
    temp: matchesFilter(t('settings.compileTemp'), t('settings.compileTemp.hint')),
    update: matchesFilter(t('settings.update')),
  }
  const anySectionShown = Object.values(sectionShown).some(Boolean)

  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('[data-settings-section]'),
    )
    if (sections.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        const first = visible[0]
        if (first) {
          const id = first.target.getAttribute('id')?.replace('settings-', '')
          if (id) setActiveSection(id as SettingsSection)
        }
      },
      { rootMargin: '-10% 0px -65% 0px' },
    )
    setActiveSection(
      (sections[0].getAttribute('id')?.replace('settings-', '') as SettingsSection) ?? null,
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [filterText])

  const jumpToSection = (id: SettingsSection) => {
    setActiveSection(id)
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="mx-auto flex max-w-5xl gap-10 px-6 py-10">
      <nav
        aria-label={t('settings.navAria')}
        className="sticky top-10 hidden max-h-[calc(100vh-5rem)] shrink-0 flex-col gap-0.5 self-start overflow-y-auto lg:flex lg:w-40"
      >
        {SETTINGS_SECTIONS.filter(({ id }) => sectionShown[id]).map(({ id, labelKey }) => (
          <Button
            key={id}
            variant="ghost"
            size="sm"
            aria-current={activeSection === id ? 'true' : undefined}
            onClick={() => jumpToSection(id)}
            className={cn(
              'justify-start text-muted-foreground',
              activeSection === id && 'bg-muted font-medium text-foreground',
            )}
          >
            {t(labelKey)}
          </Button>
        ))}
      </nav>
      <div className="min-w-0 max-w-3xl flex-1">
      <Button variant="ghost" className="mb-6 -ml-2" onClick={onBack}>
        ← {t('common.back')}
      </Button>
      <h1 className="mb-6 text-2xl font-semibold">{t('settings.title')}</h1>

      <div className="relative mb-6">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          className="pl-9"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={t('settings.searchPlaceholder')}
          aria-label={t('settings.searchPlaceholder')}
        />
      </div>

      {anySectionShown ? null : (
        <p className="rounded-xl border border-dashed border-border/80 py-10 text-center text-sm text-muted-foreground">
          {t('settings.searchEmpty')}
        </p>
      )}

      {sectionShown.theme && (
<section id="settings-theme" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.theme')}</h2>
        <div className="flex flex-wrap gap-2">
          {themeOptions.map(({ value, icon: Icon }) => (
            <Button
              key={value}
              variant={theme === value ? 'default' : 'outline'}
              size="sm"
              onClick={() => handleTheme(value)}
            >
              <Icon className="size-4" />
              {value === 'system'
                ? t('settings.theme.system')
                : value === 'light'
                  ? t('settings.theme.light')
                  : value === 'dark'
                    ? t('settings.theme.dark')
                    : t('settings.theme.sepia')}
            </Button>
          ))}
        </div>
      </section>
)}

      {sectionShown.readerPage && (
<section id="settings-readerPage" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.readerPage')}</h2>
        <p className="text-xs text-muted-foreground">{t('settings.readerPageHint')}</p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['auto', t('settings.readerPage.auto')],
              ['light', t('settings.readerPage.light')],
              ['invert', t('settings.readerPage.invert')],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={readerPageTheme === value ? 'default' : 'outline'}
              size="sm"
              onClick={() => onReaderPageThemeChange(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
)}

      {sectionShown.locale && (
<section id="settings-locale" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.locale')}</h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['system', t('settings.locale.system')],
              ['zh-Hans', t('settings.locale.zhHans')],
              ['zh-Hant', t('settings.locale.zhHant')],
              ['en', t('settings.locale.en')],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={localeMode === value ? 'default' : 'outline'}
              size="sm"
              onClick={() => onLocaleChange(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
)}

      {sectionShown.encoding && (
<section id="settings-encoding" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">
          {t('settings.readerEncoding')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('settings.readerEncodingHint')}</p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['auto', t('settings.encoding.auto')],
              ['utf-8', t('settings.encoding.utf8')],
              ['gb18030', t('settings.encoding.gbk')],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={readerEncoding === value ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                onReaderEncodingChange(value)
                void window.electronAPI?.setReaderEncoding(value)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
)}

      {sectionShown.recent && (
<section id="settings-recent" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.recentMax')}</h2>
        <p className="text-xs text-muted-foreground">{t('settings.recentMaxHint')}</p>
        <label className="grid max-w-xs gap-1 text-sm">
          {t('settings.recentMaxLabel')}
          <Input
            type="number"
            min={RECENT_MAX_COUNT_MIN}
            max={RECENT_MAX_COUNT_MAX}
            value={recentMaxDraft}
            onChange={(e) => setRecentMaxDraft(e.target.value)}
            onBlur={() => void persistRecentMaxCount(recentMaxDraft)}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          {t('settings.recentMaxRange')}
        </p>
      </section>
)}

      {sectionShown.compiler && (
<section id="settings-compiler" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.compiler')}</h2>
        <p className="text-xs text-muted-foreground">{t('settings.compiler.hint')}</p>
        {compilerStatus ? (
          <p
            className={cn(
              'rounded-lg border px-3 py-2 text-sm',
              compilerStatus.available
                ? 'border-primary/30 bg-primary/5 text-foreground'
                : 'border-destructive/40 bg-destructive/5 text-destructive',
            )}
          >
            {t(compilerStatusMessageKey(compilerStatus))}
            {compilerStatus.path ? (
              <span className="mt-1 block break-all text-xs opacity-80">
                {compilerStatus.path}
              </span>
            ) : null}
          </p>
        ) : null}
        <label className="grid gap-1 text-sm">
          {t('settings.compiler.pathLabel')}
          <Input
            value={chmCompilerPath}
            onChange={(e) => onChmCompilerPathChange(e.target.value)}
            onBlur={() => void persistCompilerPath(chmCompilerPath)}
            placeholder={t('settings.compiler.pathPlaceholder')}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void (async () => {
                const picked = await window.electronAPI?.pickCompilerDialog()
                if (picked) {
                  await persistCompilerPath(picked)
                }
              })()
            }}
          >
            {t('settings.compiler.browse')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void persistCompilerPath('')}
          >
            {t('settings.compiler.clear')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void refreshCompilerStatus()}>
            {t('settings.compiler.refresh')}
          </Button>
          {compilerStatus?.installGuideUrls?.map((url, index) => (
            <Button
              key={url}
              variant="outline"
              size="sm"
              onClick={() => void window.electronAPI?.openExternalUrl(url)}
            >
              {t(
                index === 0
                  ? 'settings.compiler.openGuide'
                  : 'settings.compiler.openGuideBackup',
              )}
            </Button>
          ))}
        </div>
      </section>
)}

      {sectionShown.temp && (
<section id="settings-temp" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">
          {t('settings.compileTemp')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('settings.compileTemp.hint')}</p>
        <label className="grid gap-1 text-sm">
          {t('settings.compileTemp.pathLabel')}
          <Input
            value={compileTempDir}
            onChange={(e) => {
              setCompileTempError(null)
              onCompileTempDirChange(e.target.value)
            }}
            onBlur={() => void persistCompileTempDir(compileTempDir)}
            placeholder={t('settings.compileTemp.pathPlaceholder')}
          />
        </label>
        {compileTempError ? (
          <p role="alert" className="text-xs text-destructive">
            {t(compileTempError)}
          </p>
        ) : null}
        {!compileTempDir.trim() ? (
          <p className="text-xs text-muted-foreground">{t('settings.compileTemp.defaultHint')}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void (async () => {
                const picked = await window.electronAPI?.pickCompileTempDirDialog()
                if (picked) {
                  await persistCompileTempDir(picked)
                }
              })()
            }}
          >
            {t('settings.compileTemp.browse')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void persistCompileTempDir('')}
          >
            {t('settings.compileTemp.clear')}
          </Button>
        </div>
      </section>
)}

      {sectionShown.update && (
<section id="settings-update" data-settings-section className="mb-5 scroll-mt-8 space-y-3 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">{t('settings.update')}</h2>
        <p className="text-xs text-muted-foreground">{t('settings.update.hint')}</p>
        <p className="text-sm">{updateStatusText()}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={
              updateStatus?.phase === 'checking' || updateStatus?.phase === 'downloading'
            }
            onClick={() => {
              void window.electronAPI?.checkForUpdates().then(setUpdateStatus)
            }}
          >
            {t('settings.update.check')}
          </Button>
          {updateStatus?.phase === 'ready' ? (
            <Button
              size="sm"
              onClick={() => {
                void window.electronAPI?.installUpdate()
              }}
            >
              {t('settings.update.restart')}
            </Button>
          ) : null}
        </div>
      </section>
)}
      </div>
    </div>
  )
}

