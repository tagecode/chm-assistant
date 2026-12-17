import { useCallback, useEffect, useState, type DragEvent } from 'react'
import { BookOpen, Clock, Copy, FileInput, FolderKanban, FolderOpen, X } from 'lucide-react'

import { useToast } from '@/components/toast-context'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n/i18n-context'
import { cn } from '@/lib/utils'
import type { MessageKey } from '@/i18n/zh-Hans'
import type { ChmImportErrorCode, RecentEntry } from '@/shared/electron'
import type { WorkspaceTab } from '@/types/workspace'

const IMPORT_ERROR_KEY: Record<ChmImportErrorCode, MessageKey> = {
  NATIVE_MISSING: 'import.errorNativeMissing',
  FS_INVALID: 'import.errorFsInvalid',
  OPEN_FAILED: 'import.errorOpenFailed',
  ENUM_FAILED: 'import.errorEnumFailed',
  DIR_NOT_EMPTY: 'import.errorDirNotEmpty',
  NO_PAGES: 'import.errorNoPages',
  IO_ERROR: 'import.errorIo',
}

interface HomeViewProps {
  recents: RecentEntry[]
  onOpenChmByPath: (filePath: string) => Promise<void>
  onOpenProjectTab: (tab: WorkspaceTab) => void
  onClearRecent: () => void
  onRefreshRecent: () => void
  pendingMenuAction?: 'new-project' | 'import-chm' | null
  onPendingMenuActionHandled?: () => void
}

export function HomeView({
  recents,
  onOpenChmByPath,
  onOpenProjectTab,
  onClearRecent,
  onRefreshRecent,
  pendingMenuAction,
  onPendingMenuActionHandled,
}: HomeViewProps) {
  const { t } = useI18n()
  const showToast = useToast().showToast
  const [projectOpen, setProjectOpen] = useState(false)
  const [pickedDir, setPickedDir] = useState<string | null>(null)
  const [projectTitle, setProjectTitle] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [importing, setImporting] = useState(false)

  const handleOpenChm = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const picked = await api.openChmDialog()
    if (!picked) return
    await onOpenChmByPath(picked)
  }, [onOpenChmByPath])

  const handleDrop = useCallback(
    async (e: DragEvent) => {
      e.preventDefault()
      const api = window.electronAPI
      if (!api) return
      const paths = await api.getPathsForFileList([...e.dataTransfer.files])
      if (paths.length === 0) return
      const chm = paths.find((p) => p.toLowerCase().endsWith('.chm'))
      if (chm) {
        await onOpenChmByPath(chm)
        return
      }
      for (const path of paths) {
        const project = await api.loadProject(path)
        if (!project.ok) continue
        await api.addRecent({ type: 'project', path })
        onRefreshRecent()
        onOpenProjectTab({
          id: crypto.randomUUID(),
          kind: 'project',
          title: project.config.title || (path.split(/[/\\]/).pop() ?? 'Project'),
          path,
        })
        return
      }
      showToast({ message: t('home.dropUnsupported'), variant: 'error' })
    },
    [onOpenChmByPath, onOpenProjectTab, onRefreshRecent, showToast, t],
  )

  const importChmProject = useCallback(async () => {
    const api = window.electronAPI
    if (!api || importing) return
    const chmPath = await api.openChmDialog()
    if (!chmPath) return
    const dir = await api.openProjectDialog()
    if (!dir) return
    setImporting(true)
    try {
      const result = await api.importChmToMarkdownProject(chmPath, dir)
      if (!result.ok) {
        showToast({ message: t(IMPORT_ERROR_KEY[result.code]), variant: 'error' })
        return
      }
      await api.addRecent({ type: 'project', path: result.projectPath })
      onRefreshRecent()
      showToast({
        message: t('home.importChmDone', { count: result.pages }),
        variant: 'success',
      })
      onOpenProjectTab({
        id: crypto.randomUUID(),
        kind: 'project',
        title: result.title,
        path: result.projectPath,
      })
    } catch {
      showToast({ message: t('import.errorIo'), variant: 'error' })
    } finally {
      setImporting(false)
    }
  }, [importing, onOpenProjectTab, onRefreshRecent, showToast, t])

  const startNewProject = useCallback(() => {
    if (!window.electronAPI) return
    setPickedDir(null)
    setProjectTitle('')
    setCreateError(null)
    setProjectOpen(true)
  }, [])

  const chooseProjectLocation = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const dir = await api.openProjectDialog()
    if (!dir) return
    setPickedDir(dir)
    setCreateError(null)
    setProjectTitle((current) => current.trim() || (dir.split(/[/\\]/).pop() ?? 'Project'))
  }, [])

  useEffect(() => {
    if (pendingMenuAction !== 'new-project') return
    onPendingMenuActionHandled?.()
    void startNewProject()
  }, [onPendingMenuActionHandled, pendingMenuAction, startNewProject])

  useEffect(() => {
    if (pendingMenuAction !== 'import-chm') return
    onPendingMenuActionHandled?.()
    void importChmProject()
  }, [importChmProject, onPendingMenuActionHandled, pendingMenuAction])

  const confirmCreateProject = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const title = projectTitle.trim()
    if (!title || !pickedDir) return
    const result = await api.createProjectInDirectory(pickedDir, title)
    if (!result.ok) {
      setCreateError(t('project.errorExists'))
      return
    }
    await api.addRecent({ type: 'project', path: pickedDir })
    onRefreshRecent()
    setProjectOpen(false)
    onOpenProjectTab({
      id: crypto.randomUUID(),
      kind: 'project',
      title,
      path: pickedDir,
    })
  }, [pickedDir, projectTitle, onOpenProjectTab, onRefreshRecent, t])

  const openRecent = useCallback(
    async (item: RecentEntry) => {
      const api = window.electronAPI
      if (!api) return
      if (item.type === 'chm') {
        await onOpenChmByPath(item.path)
        return
      }
      const title = item.path.split(/[/\\]/).pop() ?? 'Project'
      onOpenProjectTab({
        id: crypto.randomUUID(),
        kind: 'project',
        title,
        path: item.path,
      })
    },
    [onOpenChmByPath, onOpenProjectTab],
  )

  const openExistingProject = useCallback(async () => {
    const api = window.electronAPI
    if (!api) return
    const dir = await api.openProjectDialog()
    if (!dir) return
    await api.addRecent({ type: 'project', path: dir })
    onRefreshRecent()
    const title = dir.split(/[/\\]/).pop() ?? 'Project'
    onOpenProjectTab({
      id: crypto.randomUUID(),
      kind: 'project',
      title,
      path: dir,
    })
  }, [onOpenProjectTab, onRefreshRecent])

  const handleCopyPath = useCallback(
    async (path: string) => {
      try {
        await navigator.clipboard.writeText(path)
        showToast({ message: t('workspace.tabs.copyPathDone'), variant: 'success' })
      } catch {
        showToast({ message: t('reader.copyFailed'), variant: 'error' })
      }
    },
    [t, showToast],
  )

  const handleRemoveRecent = useCallback(
    async (item: RecentEntry) => {
      await window.electronAPI?.removeRecent(item.path, item.type)
      onRefreshRecent()
    },
    [onRefreshRecent],
  )

  return (
    <div
      className={cn(
        'mx-auto flex min-h-full max-w-5xl flex-col gap-10 rounded-2xl px-6 py-12 transition-colors',
        dragActive && 'bg-primary/5 ring-2 ring-primary/40 ring-inset',
      )}
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDragActive(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setDragActive(false)
      }}
      onDrop={(e) => {
        setDragActive(false)
        void handleDrop(e)
      }}
    >
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t('app.title')}</h1>
        <p className="max-w-xl text-sm text-muted-foreground">{t('app.motto')}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card
          role="button"
          tabIndex={0}
          aria-label={t('home.openChm')}
          className="flex h-full cursor-pointer flex-col border-border/70 bg-card/80 transition outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => void handleOpenChm()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              void handleOpenChm()
            }
          }}
        >
          <CardHeader>
            <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="size-5" aria-hidden />
            </span>
            <CardTitle>{t('home.openChm')}</CardTitle>
            <CardDescription>{t('home.openChmDesc')}</CardDescription>
          </CardHeader>
        </Card>
        <Card className="flex h-full flex-col border-border/70 bg-card/80 transition hover:border-primary/40 hover:shadow-md">
          <CardHeader>
            <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderKanban className="size-5" aria-hidden />
            </span>
            <CardTitle>{t('home.newProject')}</CardTitle>
            <CardDescription>{t('home.newProjectDesc')}</CardDescription>
          </CardHeader>
          <CardFooter className="mt-auto flex-wrap gap-2 pt-0">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => void startNewProject()}
            >
              {t('home.newProjectAction')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => void openExistingProject()}
            >
              {t('home.openProjectAction')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="basis-full"
              disabled={importing}
              onClick={() => void importChmProject()}
            >
              <FileInput className="size-4" aria-hidden />
              {importing ? t('home.importingChm') : t('home.importChm')}
            </Button>
          </CardFooter>
        </Card>
      </div>

      <p className="text-center text-sm text-muted-foreground">
        {dragActive ? t('home.dropActive') : t('home.dropHint')}
      </p>

      <section id="home-recent" className="scroll-mt-8 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Clock className="size-4 text-muted-foreground" />
            {t('home.recent')}
          </div>
          {recents.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => void onClearRecent()}>
              {t('home.clearRecent')}
            </Button>
          ) : null}
        </div>
        {recents.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border/80 px-6 py-12 text-center">
            <Clock className="size-5 text-muted-foreground" aria-hidden />
            <div className="space-y-1">
              <p className="text-sm text-foreground">{t('home.recentEmpty')}</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {t('home.recentEmptyDesc')}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => void handleOpenChm()}>
              {t('home.openChm')}
            </Button>
          </div>
        ) : (
          <ul className="space-y-2">
            {recents.map((item) => {
              const parts = item.path.split(/[\\/]/)
              const name = parts.pop() ?? item.path
              const separator = item.path.includes('\\') ? '\\' : '/'
              const dir = parts.join(separator)
              return (
              <li key={`${item.type}-${item.path}`}>
                <div className="group flex items-center gap-1 rounded-xl border border-border/60 bg-card/70 py-1.5 pr-2 pl-1 text-sm transition hover:border-primary/30 hover:bg-card hover:shadow-sm">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-1.5 text-left"
                  onClick={() => void openRecent(item)}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:text-primary">
                    {item.type === 'chm' ? (
                      <BookOpen className="size-4" aria-hidden />
                    ) : (
                      <FolderKanban className="size-4" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{name}</span>
                    {dir ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {dir}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {item.type === 'chm' ? 'CHM' : 'PROJ'}
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                  aria-label={t('home.reveal')}
                  title={t('home.reveal')}
                  onClick={() => void window.electronAPI?.revealPath(item.path)}
                >
                  <FolderOpen className="size-3.5" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                  aria-label={t('workspace.tabs.copyPath')}
                  title={t('workspace.tabs.copyPath')}
                  onClick={() => void handleCopyPath(item.path)}
                >
                  <Copy className="size-3.5" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                  aria-label={t('home.removeRecent')}
                  title={t('home.removeRecent')}
                  onClick={() => void handleRemoveRecent(item)}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
                </div>
              </li>
              )
            })}
          </ul>
        )}
      </section>

      <Dialog open={projectOpen} onOpenChange={setProjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('project.dialogTitle')}</DialogTitle>
            <DialogDescription>{t('project.dialogHint')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-2">
              <label className="text-sm font-medium" htmlFor="proj-title">
                {t('project.titleLabel')}
              </label>
              <Input
                id="proj-title"
                autoFocus
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void confirmCreateProject()
                }}
                placeholder={t('project.titlePlaceholder')}
              />
            </div>
            <div className="grid gap-2">
              <span className="text-sm font-medium">{t('project.locationLabel')}</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void chooseProjectLocation()}
                >
                  {t('project.chooseLocation')}
                </Button>
                <span
                  className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                  title={pickedDir ?? undefined}
                >
                  {pickedDir ?? '—'}
                </span>
              </div>
            </div>
            {createError ? <p className="text-sm text-destructive">{createError}</p> : null}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setProjectOpen(false)}>
              {t('project.cancel')}
            </Button>
            <Button
              disabled={!projectTitle.trim() || !pickedDir}
              onClick={() => void confirmCreateProject()}
            >
              {t('project.create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
