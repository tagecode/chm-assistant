import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Columns2,
  Copy,
  FilePlus,
  FileText,
  Hammer,
  ImagePlus,
  RefreshCw,
  Save,
  Settings2,
} from 'lucide-react'

import {
  ComposerEditor,
  type ComposerEditorHandle,
} from '@/components/composer/composer-editor'
import { MarkdownPreviewPane } from '@/components/composer/markdown-preview-pane'
import { ProjectTree } from '@/components/composer/project-tree'
import { ResizeHandle } from '@/components/composer/resize-handle'
import { useAppDialog } from '@/components/app-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { useToast } from '@/components/toast-context'
import { useI18n } from '@/i18n/i18n-context'
import {
  promptCompilerMissing,
  promptWindowsViewerCompatRequiresHhc,
} from '@/lib/compiler-ui'
import { isProjectDocsRootNode } from '@/lib/toc-utils'
import { cn } from '@/lib/utils'
import type { ChmProjectConfig, CompileLogLine, ProjectTocNode, TocMovePlacement } from '@/shared/project'
import type { WorkspaceTab } from '@/types/workspace'

function firstMdInToc(nodes: ProjectTocNode[]): string | null {
  for (const n of nodes) {
    if (n.mdPath) return n.mdPath
    if (n.children?.length) {
      const hit = firstMdInToc(n.children)
      if (hit) return hit
    }
  }
  return null
}

/** 空项目首屏用 index.md，否则在目标目录下默认 page.md */
function defaultNewPagePath(
  docsDir: string,
  baseDir: string,
  nodes: ProjectTocNode[],
): string {
  if (!firstMdInToc(nodes)) {
    return `${docsDir}/index.md`
  }
  return `${baseDir}/page.md`
}

function resolveRenameFolderName(input: string): string | null {
  const trimmed = input.trim().replace(/\\/g, '/')
  if (!trimmed) return null
  if (trimmed.includes('/')) {
    return trimmed.split('/').pop() ?? null
  }
  return trimmed
}

function resolveRenameMdPath(oldRel: string, input: string): string | null {
  const trimmed = input.trim().replace(/\\/g, '/')
  if (!trimmed) return null
  if (trimmed.includes('/')) {
    let rel = trimmed.replace(/^\/+/, '')
    if (!/\.md$/i.test(rel)) {
      rel = `${rel}.md`
    }
    return rel
  }
  let file = trimmed
  if (!/\.md$/i.test(file)) {
    file = `${file}.md`
  }
  const oldNorm = oldRel.replace(/\\/g, '/')
  const slash = oldNorm.lastIndexOf('/')
  const dir = slash >= 0 ? oldNorm.slice(0, slash) : ''
  return dir ? `${dir}/${file}` : file
}

function logSourceToMd(sourcePath?: string): string | undefined {
  if (!sourcePath) return undefined
  const p = sourcePath.replace(/\\/g, '/')
  if (/\.md$/i.test(p)) return p
  if (/\.html?$/i.test(p)) return p.replace(/\.html?$/i, '.md')
  return p
}

function readLayoutValue(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem('chm:composer-layout')
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const value = parsed[key]
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : fallback
  } catch {
    return fallback
  }
}

export interface ComposerTabHandle {
  isDirty: () => boolean
  save: (silent?: boolean) => Promise<boolean>
  compile: () => Promise<void>
}

interface ComposerViewProps {
  tab: WorkspaceTab & { kind: 'project' }
  onOpenChm: (filePath: string) => void
  onTabTitleChange?: (tabId: string, title: string) => void
  onRegisterTabHandle?: (tabId: string, handle: ComposerTabHandle | null) => void
  onDirtyStateChange?: (tabId: string, dirty: boolean) => void
}

export function ComposerView({
  tab,
  onOpenChm,
  onTabTitleChange,
  onRegisterTabHandle,
  onDirtyStateChange,
}: ComposerViewProps) {
  const { t } = useI18n()
  const dialog = useAppDialog()
  const toast = useToast()
  const editorRef = useRef<ComposerEditorHandle>(null)
  const splitRef = useRef<HTMLDivElement>(null)
  const previewLineRef = useRef(0)
  const [previewScrollLine, setPreviewScrollLine] = useState(0)

  // 仅在行号变化时更新，避免每个滚动像素都触发预览重渲染。
  const handleEditorScrollLine = useCallback((line: number) => {
    if (line === previewLineRef.current) return
    previewLineRef.current = line
    setPreviewScrollLine(line)
  }, [])

  const handlePreviewSyncLine = useCallback((line: number, kind: 'scroll' | 'click') => {
    const editor = editorRef.current
    if (!editor) return
    // 点击预览块时把光标移到对应源码行；仅滚动时只居中视口，不抢焦点。
    editor.revealLine(line, { focus: kind === 'click' })
  }, [])

  const savingRef = useRef(false)
  const pendingRevealLine = useRef<number | null>(null)

  const [loadError, setLoadError] = useState<string | null>(null)
  const [config, setConfig] = useState<ChmProjectConfig | null>(null)
  const [activeMdPath, setActiveMdPath] = useState<string | null>(null)

  useEffect(() => {
    previewLineRef.current = 0
    setPreviewScrollLine(0)
  }, [activeMdPath])
  const [editorReadyPath, setEditorReadyPath] = useState<string | null>(null)
  // 编辑器 chunk 体积较大：先占位，用户点击或从编译日志跳转时才载入
  const [editorValue, setEditorValue] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [compiling, setCompiling] = useState(false)
  const [compileLogs, setCompileLogs] = useState<CompileLogLine[]>([])
  const compileErrorCount = compileLogs.filter((line) => line.level === 'error').length
  const compileWarnCount = compileLogs.filter((line) => line.level === 'warn').length
  const [showCompile, setShowCompile] = useState(false)
  const [showPreview, setShowPreview] = useState(true)
  const [previewHtml, setPreviewHtml] = useState('')
  const [metaOpen, setMetaOpen] = useState(false)
  const [newPageOpen, setNewPageOpen] = useState(false)
  const [newPageTitle, setNewPageTitle] = useState('')
  const [newPagePath, setNewPagePath] = useState('docs/index.md')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [createContextNodeId, setCreateContextNodeId] = useState<string | null>(null)
  const [lastImportSnippets, setLastImportSnippets] = useState<string | null>(null)

  const [treeWidth, setTreeWidth] = useState(() => readLayoutValue('treeWidth', 224, 180, 420))
  const [previewPercent, setPreviewPercent] = useState(() =>
    readLayoutValue('previewPercent', 50, 25, 75),
  )
  const [logHeight, setLogHeight] = useState(() => readLayoutValue('logHeight', 220, 120, 460))

  useEffect(() => {
    try {
      localStorage.setItem(
        'chm:composer-layout',
        JSON.stringify({ treeWidth, previewPercent, logHeight }),
      )
    } catch {
      // 隐私模式等禁用 storage 时静默忽略，布局退回默认值。
    }
  }, [treeWidth, previewPercent, logHeight])
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameNode, setRenameNode] = useState<ProjectTocNode | null>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameFileName, setRenameFileName] = useState('')
  const [renameFolderName, setRenameFolderName] = useState('')
  const [leavePrompt, setLeavePrompt] = useState<{ targetMdPath: string } | null>(null)
  const [isWindows, setIsWindows] = useState(false)

  const rootPath = tab.path

  useEffect(() => {
    const api = window.electronAPI
    if (!api) {
      setLoadError(t('composer.error.noElectron'))
      return
    }
    void api.getAppMetadata().then((meta) => {
      setIsWindows(meta.platform === 'win32')
    })
    void (async () => {
      const loaded = await api.loadProject(rootPath)
      if (!loaded.ok) {
        setLoadError(loaded.message)
        return
      }
      setConfig(loaded.config)
      setActiveMdPath(loaded.activeMdPath)
      onTabTitleChange?.(tab.id, loaded.config.title)
    })()
  }, [rootPath, tab.id, onTabTitleChange, t])

  useEffect(() => {
    const api = window.electronAPI
    if (!api || !activeMdPath) {
      setEditorReadyPath(null)
      return
    }
    let cancelled = false
    setEditorReadyPath(null)
    void (async () => {
      const res = await api.readProjectMarkdown(rootPath, activeMdPath)
      if (cancelled) return
      if (res.ok && res.content != null) {
        setEditorValue(res.content)
        setDirty(false)
        setEditorReadyPath(activeMdPath)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeMdPath, rootPath])

  useEffect(() => {
    if (
      pendingRevealLine.current != null &&
      activeMdPath &&
      editorReadyPath === activeMdPath
    ) {
      const line = pendingRevealLine.current
      pendingRevealLine.current = null
      requestAnimationFrame(() => editorRef.current?.revealLine(line))
    }
  }, [activeMdPath, editorReadyPath])

  useEffect(() => {
    const api = window.electronAPI
    if (
      !api ||
      !showPreview ||
      !activeMdPath ||
      editorReadyPath !== activeMdPath
    ) {
      setPreviewHtml('')
      return
    }
    const timer = setTimeout(() => {
      void api
        .previewProjectMarkdown(rootPath, activeMdPath, editorValue)
        .then(setPreviewHtml)
        .catch(() => setPreviewHtml(''))
    }, 280)
    return () => clearTimeout(timer)
  }, [editorValue, activeMdPath, editorReadyPath, rootPath, showPreview])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    return api.onCompileLog((line) => {
      setCompileLogs((prev) => [...prev, line])
    })
  }, [])

  const saveCurrent = useCallback(
    async (silent = false): Promise<boolean> => {
      const api = window.electronAPI
      if (!api || !activeMdPath) return false
      if (savingRef.current) return false
      const content = editorRef.current?.getValue() || editorValue
      savingRef.current = true
      setSaving(true)
      const res = await api.writeProjectMarkdown(rootPath, activeMdPath, content)
      savingRef.current = false
      setSaving(false)
      if (!res.ok) {
        await dialog.showError(res.message ?? t('composer.error.saveFailed'))
        return false
      }
      setEditorValue(content)
      setDirty(false)
      if (!silent) {
        toast.showToast({ message: t('toast.saved'), variant: 'success' })
      }
      return true
    },
    [activeMdPath, dialog, editorValue, rootPath, t, toast],
  )

  const handleEditorSave = useCallback(() => {
    if (activeMdPath && !saving) {
      void saveCurrent()
    }
  }, [activeMdPath, saveCurrent, saving])

  const selectMd = useCallback(
    (mdPath: string) => {
      if (mdPath === activeMdPath) return
      if (dirty) {
        setLeavePrompt({ targetMdPath: mdPath })
        return
      }
      setActiveMdPath(mdPath)
    },
    [activeMdPath, dirty],
  )

  const completeLeavePrompt = useCallback(
    async (action: 'save' | 'discard' | 'cancel') => {
      if (!leavePrompt) return
      const target = leavePrompt.targetMdPath
      if (action === 'cancel') {
        setLeavePrompt(null)
        return
      }
      if (action === 'save') {
        const did = await saveCurrent(true)
        if (!did) return
      }
      setLeavePrompt(null)
      setActiveMdPath(target)
    },
    [leavePrompt, saveCurrent],
  )

  const jumpToLogLine = useCallback(
    (line: CompileLogLine) => {
      const md = logSourceToMd(line.sourcePath)
      if (!md) return
      // 导航文件（.hhc/.hhk）的报错已映射回 md；没有精确行号时跳到文件开头。
      pendingRevealLine.current = line.line ?? 1
      void selectMd(md)
    },
    [selectMd],
  )

  const copyCompileLogs = useCallback(async () => {
    if (compileLogs.length === 0) return
    const text = compileLogs
      .map((line) => {
        const location = line.sourcePath
          ? `${line.sourcePath}${line.line != null ? `:${line.line}` : ''}`
          : ''
        return `[${line.level}]${location ? ` ${location}` : ''} ${line.message}`
      })
      .join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.showToast({ message: t('composer.logCopied'), variant: 'success' })
    } catch {
      toast.showToast({ message: t('composer.logCopyFailed'), variant: 'error' })
    }
  }, [compileLogs, t, toast])

  const handleImportResources = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    const picked = await api.openImportResourcesDialog()
    if (picked.length === 0) return
    const res = await api.importProjectResources(rootPath, config, picked)
    if (!res.ok) {
      await dialog.showError(res.message)
      return
    }
    toast.showToast({
      message: t('toast.imported', { count: res.markdownSnippets.length }),
      variant: 'success',
    })
    const snippet = res.markdownSnippets.join('\n')
    setLastImportSnippets(snippet)
    editorRef.current?.insertAtCursor(`\n${snippet}\n`)
    setDirty(true)
  }, [config, dialog, rootPath, t, toast])

  const handleRefreshToc = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    const res = await api.refreshProjectToc(rootPath, config)
    if (res.ok) {
      setConfig(res.config)
      toast.showToast({ message: t('toast.tocSynced'), variant: 'success' })
    }
  }, [config, rootPath, t, toast])

  const handleCompile = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    if (dirty) {
      const saved = await saveCurrent(true)
      if (!saved) return
    }
    if (!firstMdInToc(config.toc)) {
      await dialog.showAlert({
        titleKey: 'composer.compile.emptyTitle',
        descriptionKey: 'composer.compile.empty',
      })
      return
    }
    const compilerStatus = await api.getCompilerStatus()
    if (!compilerStatus.available) {
      await promptCompilerMissing(compilerStatus, t, dialog)
      return
    }
    setCompiling(true)
    setCompileLogs([])
    setShowCompile(true)
    const result = await api.compileProject(rootPath, config)
    setCompiling(false)
    if (result.logs.length) {
      // 日志已通过 onCompileLog 实时追加；这里只补上可能缺失的尾部，避免整段重复。
      setCompileLogs((prev) =>
        prev.length >= result.logs.length ? prev : result.logs,
      )
    }
    if (!result.ok) {
      if (result.error === 'COMPILER_NOT_FOUND') {
        await promptCompilerMissing(await api.getCompilerStatus(), t, dialog)
      } else if (result.error.includes('没有可编译')) {
        await dialog.showAlert({
          titleKey: 'composer.compile.emptyTitle',
          descriptionKey: 'composer.compile.empty',
        })
      } else {
        await dialog.showError(result.error)
      }
      return
    }
    if (config.compile?.openAfterCompile !== false) {
      onOpenChm(result.chmPath)
    }
    toast.showToast({ message: t('toast.compileSuccess'), variant: 'success' })
  }, [config, dialog, dirty, onOpenChm, rootPath, saveCurrent, t, toast])

  // 句柄用 ref 转发最新实现，注册只依赖 tab.id：父组件每次渲染传入的
  // onOpenChm 等回调会改变 handleCompile 身份，若放进依赖会引发父子状态循环。
  const dirtyRef = useRef(dirty)
  const saveRef = useRef(saveCurrent)
  const compileRef = useRef(handleCompile)

  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])

  useEffect(() => {
    saveRef.current = saveCurrent
  }, [saveCurrent])

  useEffect(() => {
    compileRef.current = handleCompile
  }, [handleCompile])

  useEffect(() => {
    onRegisterTabHandle?.(tab.id, {
      isDirty: () => dirtyRef.current,
      save: (silent?: boolean) => saveRef.current(silent),
      compile: () => compileRef.current(),
    })
    return () => onRegisterTabHandle?.(tab.id, null)
  }, [tab.id, onRegisterTabHandle])

  useEffect(() => {
    onDirtyStateChange?.(tab.id, dirty)
  }, [tab.id, dirty, onDirtyStateChange])

  const handleWindowsViewerCompatChange = useCallback(
    async (checked: boolean) => {
      if (!config) return
      if (!checked) {
        setConfig({
          ...config,
          compile: {
            ...config.compile,
            windowsViewerCompat: false,
          },
        })
        return
      }
      const api = window.electronAPI
      if (!api) return
      const status = await api.getCompilerStatus()
      if (status.kind !== 'hhc') {
        await promptWindowsViewerCompatRequiresHhc(dialog)
        return
      }
      setConfig({
        ...config,
        compile: {
          ...config.compile,
          windowsViewerCompat: true,
        },
      })
    },
    [config, dialog],
  )

  const handleSaveMeta = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    const res = await api.saveProjectConfig(rootPath, config)
    if (!res.ok) {
      await dialog.showError(res.message ?? t('composer.error.saveFailed'))
      return
    }
    onTabTitleChange?.(tab.id, config.title)
    setMetaOpen(false)
  }, [config, dialog, onTabTitleChange, rootPath, tab.id, t])

  const openRenameDialog = useCallback((node: ProjectTocNode) => {
    setRenameNode(node)
    setRenameTitle(node.title)
    const rel = node.mdPath?.replace(/\\/g, '/') ?? ''
    setRenameFileName(rel ? (rel.split('/').pop() ?? '') : '')
    const dir = node.dirPath?.replace(/\\/g, '/') ?? ''
    setRenameFolderName(dir && !node.mdPath ? (dir.split('/').pop() ?? '') : '')
    setRenameOpen(true)
  }, [])

  const handleRenameNode = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config || !renameNode) return
    const oldRel = renameNode.mdPath?.replace(/\\/g, '/')
    let mdPathArg: string | undefined
    let dirNameArg: string | undefined
    if (oldRel) {
      const nextRel = resolveRenameMdPath(oldRel, renameFileName)
      if (!nextRel) {
        await dialog.showAlert({
          titleKey: 'dialog.noticeTitle',
          descriptionKey: 'composer.tree.renameFileRequired',
        })
        return
      }
      mdPathArg = nextRel
    } else if (renameNode.dirPath) {
      const nextDirName = resolveRenameFolderName(renameFolderName)
      if (!nextDirName) {
        await dialog.showAlert({
          titleKey: 'dialog.noticeTitle',
          descriptionKey: 'composer.tree.renameFolderRequired',
        })
        return
      }
      dirNameArg = nextDirName
    }
    const res = await api.renameProjectTocNode(
      rootPath,
      config,
      renameNode.id,
      renameTitle,
      mdPathArg,
      dirNameArg,
    )
    if (!res.ok) {
      await dialog.showError(res.message)
      return
    }
    setConfig(res.config)
    setRenameOpen(false)
    if (oldRel && mdPathArg && activeMdPath === oldRel) {
      setActiveMdPath(mdPathArg)
    }
  }, [activeMdPath, config, dialog, renameFileName, renameFolderName, renameNode, renameTitle, rootPath])

  const handleDeleteNode = useCallback(
    async (node: ProjectTocNode) => {
      const api = window.electronAPI
      if (!api || !config) return
      const previousConfig = config
      const res = await api.deleteProjectTocNode(rootPath, config, node.id)
      if (!res.ok) {
        await dialog.showError(res.message)
        return
      }
      setConfig(res.config)
      const deletedNorm = res.deletedMdPaths.map((p) => p.replace(/\\/g, '/'))
      if (activeMdPath && deletedNorm.includes(activeMdPath)) {
        const next = firstMdInToc(res.config.toc)
        setActiveMdPath(next)
        if (!next) {
          setEditorValue('')
          setDirty(false)
        }
      }
      if (res.trashDir) {
        const trashDir = res.trashDir
        const restoredPaths = res.deletedMdPaths
        toast.showToast({
          message: t('composer.tree.deleted'),
          action: {
            label: t('toast.undo'),
            onClick: () => {
              void (async () => {
                const restored = await api.restoreDeletedProjectNode(
                  rootPath,
                  previousConfig,
                  trashDir,
                  restoredPaths,
                )
                if (!restored.ok) {
                  await dialog.showError(restored.message)
                  return
                }
                setConfig(restored.config)
                if (activeMdPath && restoredPaths.includes(activeMdPath)) {
                  const target = activeMdPath
                  setActiveMdPath(null)
                  window.setTimeout(() => setActiveMdPath(target), 0)
                }
                toast.showToast({ message: t('composer.tree.restored'), variant: 'success' })
              })()
            },
          },
        })
      }
    },
    [activeMdPath, config, dialog, rootPath, t, toast],
  )

  const promptDeleteNode = useCallback(
    async (node: ProjectTocNode) => {
      const ok = await dialog.showConfirm({
        titleKey: 'composer.tree.confirmDeleteTitle',
        descriptionKey: 'composer.tree.confirmDelete',
        confirmLabelKey: 'composer.tree.confirmDeleteAction',
        detail: node.title,
        destructive: true,
      })
      if (ok) {
        await handleDeleteNode(node)
      }
    },
    [dialog, handleDeleteNode],
  )

  const handleMoveNode = useCallback(
    async (nodeId: string, placement: TocMovePlacement) => {
      const api = window.electronAPI
      if (!api || !config) return
      const res = await api.moveProjectTocNode(rootPath, config, nodeId, placement)
      if (!res.ok) {
        await dialog.showError(res.message)
        return
      }
      setConfig(res.config)
    },
    [config, dialog, rootPath],
  )

  const docsDir = config?.docsDir?.replace(/\\/g, '/') || 'docs'

  const openNewPageDialog = useCallback(
    (contextNode: ProjectTocNode | null) => {
      if (!config) return
      setCreateContextNodeId(contextNode?.id ?? null)
      setNewPageTitle('')
      let baseDir = docsDir
      if (contextNode?.dirPath) {
        baseDir = contextNode.dirPath.replace(/\\/g, '/')
      } else if (contextNode?.mdPath) {
        const normalized = contextNode.mdPath.replace(/\\/g, '/')
        const slash = normalized.lastIndexOf('/')
        baseDir = slash >= 0 ? normalized.slice(0, slash) : docsDir
      }
      setNewPagePath(defaultNewPagePath(docsDir, baseDir, config.toc))
      setNewPageOpen(true)
    },
    [config, docsDir],
  )

  const openNewFolderDialog = useCallback((contextNode: ProjectTocNode | null) => {
    setCreateContextNodeId(contextNode?.id ?? null)
    setNewFolderName('')
    setNewFolderOpen(true)
  }, [])

  const handleCreatePage = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    const title = newPageTitle.trim() || t('composer.newPage.defaultTitle')
    const mdPath = newPagePath.trim().replace(/\\/g, '/')
    if (!/\.md$/i.test(mdPath)) {
      await dialog.showAlert({
        titleKey: 'dialog.noticeTitle',
        descriptionKey: 'composer.newPage.pathHint',
      })
      return
    }
    const res = await api.createProjectPage(
      rootPath,
      config,
      title,
      mdPath,
      createContextNodeId,
    )
    if (!res.ok) {
      await dialog.showError(res.message)
      return
    }
    setConfig(res.config)
    setNewPageOpen(false)
    setNewPageTitle('')
    setNewPagePath(defaultNewPagePath(docsDir, docsDir, res.config.toc))
    setCreateContextNodeId(null)
    setActiveMdPath(res.mdPath)
  }, [config, createContextNodeId, dialog, docsDir, newPagePath, newPageTitle, rootPath, t])

  const handleCreateFolder = useCallback(async () => {
    const api = window.electronAPI
    if (!api || !config) return
    const name = newFolderName.trim() || t('composer.newFolder.defaultName')
    const res = await api.createProjectFolder(
      rootPath,
      config,
      name,
      createContextNodeId,
    )
    if (!res.ok) {
      await dialog.showError(res.message)
      return
    }
    setConfig(res.config)
    setNewFolderOpen(false)
    setNewFolderName('')
    setCreateContextNodeId(null)
  }, [config, createContextNodeId, dialog, newFolderName, rootPath, t])

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-destructive">
        {loadError}
      </div>
    )
  }

  if (!config) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        {t('app.loading')}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/60 bg-card/40 px-3">
        <span className="truncate text-sm font-medium">{config.title}</span>
        {dirty ? (
          <span className="text-xs text-amber-600 dark:text-amber-400">
            {t('composer.unsaved')}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={() => openNewPageDialog(null)}>
            <FilePlus className="mr-1 size-3.5" />
            {t('composer.newPage')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void handleImportResources()}>
            <ImagePlus className="mr-1 size-3.5" />
            {t('composer.importAssets')}
          </Button>
          <Button
            variant={showPreview ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={showPreview}
            onClick={() => setShowPreview((v) => !v)}
          >
            <Columns2 className="mr-1 size-3.5" />
            {t('composer.preview')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            title={t('composer.refreshTocHint')}
            onClick={() => void handleRefreshToc()}
          >
            <RefreshCw className="mr-1 size-3.5" />
            {t('composer.refreshToc')}
          </Button>
          <Button
            variant={dirty ? 'secondary' : 'outline'}
            size="sm"
            disabled={!activeMdPath || saving}
            onClick={() => void saveCurrent()}
          >
            <Save className="mr-1 size-3.5" />
            {t('composer.save')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setMetaOpen(true)}>
            <Settings2 className="mr-1 size-3.5" />
            {t('composer.metadata')}
          </Button>
          <Button size="sm" disabled={compiling} onClick={() => void handleCompile()}>
            <Hammer className="mr-1 size-3.5" />
            {compiling ? t('composer.compiling') : t('composer.compile')}
          </Button>
        </div>
      </div>

      {lastImportSnippets ? (
        <p className="shrink-0 border-b border-border/40 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
          {t('composer.importDone')}: <code className="text-foreground">{lastImportSnippets}</code>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside
          className="flex min-h-0 shrink-0 flex-col border-r border-border/60 bg-card/30"
          style={{ width: treeWidth }}
        >
          <p className="border-b border-border/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            {t('composer.files')}
          </p>
          <ProjectTree
            nodes={config.toc}
            activeMdPath={activeMdPath}
            onSelect={(p) => void selectMd(p)}
            onRename={openRenameDialog}
            onDelete={(n) => void promptDeleteNode(n)}
            onMove={(nodeId, placement) => void handleMoveNode(nodeId, placement)}
            onNewPage={(ctx) => openNewPageDialog(ctx)}
            onNewFolder={(ctx) => openNewFolderDialog(ctx)}
            contextMenuLabels={{
              newPage: t('composer.tree.newPage'),
              newFolder: t('composer.tree.newFolder'),
            }}
            isProtectedNode={(node) => isProjectDocsRootNode(node, config)}
          />
        </aside>
        <ResizeHandle
          orientation="vertical"
          value={treeWidth}
          min={180}
          max={420}
          defaultValue={224}
          onChange={setTreeWidth}
          label={t('composer.resizeTree')}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          ref={splitRef}
          className={cn(
            'flex min-h-0 min-w-0 flex-1',
            showPreview ? 'flex-row' : 'flex-col',
          )}
        >
          <div
            className="flex min-h-0 min-w-0 flex-1 flex-col"
          >
            {activeMdPath ? (
              <p className="shrink-0 border-b border-border/40 px-3 py-1.5 text-xs text-muted-foreground">
                {activeMdPath}
              </p>
            ) : null}
            <div className="min-h-0 flex-1">
              {activeMdPath ? (
                editorReadyPath === activeMdPath ? (
                  <ComposerEditor
                    key={activeMdPath}
                    ref={editorRef}
                    filePath={activeMdPath}
                    initialValue={editorValue}
                    onChange={(v) => {
                      setEditorValue(v)
                      setDirty(true)
                    }}
                    onSave={handleEditorSave}
                    onScrollLine={handleEditorScrollLine}
                    loadingLabel={t('app.loading')}
                  />
                ) : (
                  <div
                    className="flex h-full flex-col gap-2 p-4"
                    role="status"
                    aria-label={t('app.loading')}
                  >
                    {[72, 88, 64, 80, 56, 76].map((width, index) => (
                      <div
                        key={index}
                        className="h-3.5 animate-pulse rounded bg-muted"
                        style={{ width: `${width}%` }}
                      />
                    ))}
                  </div>
                )
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <FileText aria-hidden className="size-6 text-muted-foreground/70" />
                  <p className="text-sm font-medium text-foreground">
                    {t('composer.pickFile')}
                  </p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    {t('composer.pickFileHint')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {showPreview && activeMdPath ? (
            <ResizeHandle
              orientation="vertical"
              value={previewPercent}
              min={25}
              max={75}
              defaultValue={50}
              scale={() => 100 / Math.max(1, splitRef.current?.clientWidth ?? 800)}
              onChange={setPreviewPercent}
              label={t('composer.resizePreview')}
            />
          ) : null}
          {showPreview && activeMdPath ? (
            <div
              className="flex min-w-0 flex-col"
              style={{ width: `${previewPercent}%` }}
            >
              <p className="shrink-0 border-b border-border/40 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                {t('composer.preview')}
              </p>
              <div className="min-h-0 flex-1">
                <MarkdownPreviewPane
                  html={previewHtml}
                  scrollLine={showPreview ? previewScrollLine : undefined}
                  title={t('composer.previewFrameTitle')}
                  onSyncLine={handlePreviewSyncLine}
                />
              </div>
            </div>
          ) : null}
        </div>

        {showCompile ? (
          <ResizeHandle
            orientation="horizontal"
            value={logHeight}
            min={120}
            max={460}
            defaultValue={220}
            invert
            onChange={setLogHeight}
            label={t('composer.resizeLog')}
          />
        ) : null}
        {showCompile ? (
          <section
            className="flex shrink-0 flex-col border-t border-border/60"
            style={{ height: logHeight }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/40 px-3 py-2">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="text-xs font-medium">{t('composer.compileLog')}</span>
                {compileErrorCount + compileWarnCount > 0 ? (
                  <span
                    className={cn(
                      'truncate text-[11px]',
                      compileErrorCount > 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400',
                    )}
                  >
                    {t('composer.logCount', {
                      errors: compileErrorCount,
                      warnings: compileWarnCount,
                    })}
                  </span>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('composer.logCopy')}
                  title={t('composer.logCopy')}
                  disabled={compileLogs.length === 0}
                  onClick={() => void copyCompileLogs()}
                >
                  <Copy className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('composer.compileLogClose')}
                  title={t('composer.compileLogClose')}
                  onClick={() => setShowCompile(false)}
                >
                  ×
                </Button>
              </div>
            </div>
            <ul className="flex-1 overflow-y-auto p-2 font-mono text-xs">
              {compileLogs.length === 0 ? (
                <li className="text-muted-foreground">{t('composer.compileLogEmpty')}</li>
              ) : (
                compileLogs.map((line, i) => {
                  const jumpable = Boolean(logSourceToMd(line.sourcePath))
                  return (
                    <li key={`${i}-${line.message}`} className="mb-1">
                      <button
                        type="button"
                        disabled={!jumpable}
                        className={cn(
                          'w-full break-words text-left',
                          jumpable && 'cursor-pointer hover:underline',
                          !jumpable && 'cursor-default',
                          line.level === 'error' && 'text-destructive',
                          line.level === 'warn' && 'text-amber-600 dark:text-amber-400',
                          line.level === 'info' && 'text-muted-foreground',
                        )}
                        onClick={() => jumpable && jumpToLogLine(line)}
                      >
                        {line.message}
                        {line.line != null ? (
                          <span className="ml-1 opacity-70">
                            ({t('composer.logLine')} {line.line})
                          </span>
                        ) : null}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </section>
        ) : null}
        </div>
      </div>

      <UnsavedChangesDialog
        open={leavePrompt != null}
        onOpenChange={(open) => {
          if (!open) setLeavePrompt(null)
        }}
        descriptionKey="composer.confirmSaveBeforeLeave"
        saveLabelKey="composer.saveAndSwitch"
        onCancel={() => setLeavePrompt(null)}
        onDiscard={() => void completeLeavePrompt('discard')}
        onSave={() => void completeLeavePrompt('save')}
      />

      {metaOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-foreground/10 backdrop-blur-[1px]"
            aria-label={t('common.close')}
            onClick={() => setMetaOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-meta-title"
            className="relative flex h-full w-[22rem] flex-col border-l border-border/70 bg-card shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-3">
              <div className="min-w-0">
                <h2 id="project-meta-title" className="text-sm font-semibold text-foreground">
                  {t('composer.metadata')}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{t('composer.metadataHint')}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('common.close')}
                onClick={() => setMetaOpen(false)}
              >
                ×
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <div className="grid gap-5">
                <section className="grid gap-3">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground">
                    {t('composer.meta.groupBasic')}
                  </h3>
                  <label className="grid gap-1 text-sm">
                    {t('project.titleLabel')}
                  <Input
                    value={config.title}
                    onChange={(e) => setConfig({ ...config, title: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t('composer.meta.author')}
                  <Input
                    value={config.author ?? ''}
                    onChange={(e) => setConfig({ ...config, author: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t('composer.meta.language')}
                  <Input
                    value={config.language}
                    onChange={(e) => setConfig({ ...config, language: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t('composer.meta.defaultPage')}
                  <Input
                    value={config.defaultPage}
                    onChange={(e) => setConfig({ ...config, defaultPage: e.target.value })}
                  />
                </label>
                </section>
                <section className="grid gap-3">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground">
                    {t('composer.meta.groupOutput')}
                  </h3>
                  <label className="grid gap-1 text-sm">
                    {t('composer.meta.assetsDir')}
                    <Input
                      value={config.assetsDir ?? 'assets'}
                      onChange={(e) => setConfig({ ...config, assetsDir: e.target.value })}
                    />
                  </label>
                </section>
                <section className="grid gap-3">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground">
                    {t('composer.meta.groupBehavior')}
                  </h3>
                  <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={config.compile?.openAfterCompile !== false}
                    onCheckedChange={(checked) =>
                      setConfig({
                        ...config,
                        compile: {
                          ...config.compile,
                          openAfterCompile: checked === true,
                        },
                      })
                    }
                  />
                  {t('composer.meta.openAfterCompile')}
                </label>
                {isWindows ? (
                  <div className="grid gap-1">
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={config.compile?.windowsViewerCompat === true}
                        onCheckedChange={(checked) => void handleWindowsViewerCompatChange(checked === true)}
                      />
                      {t('composer.meta.windowsViewerCompat')}
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {t('composer.meta.windowsViewerCompatHint')}
                    </p>
                  </div>
                ) : null}
                </section>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border/60 px-4 py-3">
              <Button variant="outline" onClick={() => setMetaOpen(false)}>
                {t('project.cancel')}
              </Button>
              <Button onClick={() => void handleSaveMeta()}>{t('composer.save')}</Button>
            </div>
          </aside>
        </div>
      ) : null}

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('composer.tree.rename')}</DialogTitle>
            <DialogDescription>{t('composer.tree.renameHint')}</DialogDescription>
          </DialogHeader>
          <form
            id="rename-node-form"
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void handleRenameNode()
            }}
          >
            <label className="grid gap-1 text-sm">
              {t('composer.tree.renameTitleLabel')}
              <Input
                placeholder={t('project.titlePlaceholder')}
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
              />
            </label>
            {renameNode?.mdPath ? (
              <label className="grid gap-1 text-sm">
                {t('composer.tree.renameFileLabel')}
                <Input
                  placeholder="index.md"
                  value={renameFileName}
                  onChange={(e) => setRenameFileName(e.target.value)}
                />
                <span className="text-xs text-muted-foreground">
                  {t('composer.tree.renameFileHint')}: {renameNode.mdPath.replace(/\\/g, '/')}
                </span>
              </label>
            ) : null}
            {renameNode?.dirPath && !renameNode.mdPath ? (
              <label className="grid gap-1 text-sm">
                {t('composer.tree.renameFolderLabel')}
                <Input
                  placeholder="guides"
                  value={renameFolderName}
                  onChange={(e) => setRenameFolderName(e.target.value)}
                />
                <span className="text-xs text-muted-foreground">
                  {t('composer.tree.renameFolderHint')}: {renameNode.dirPath.replace(/\\/g, '/')}
                </span>
              </label>
            ) : null}
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRenameOpen(false)}>
              {t('project.cancel')}
            </Button>
            <Button type="submit" form="rename-node-form">
              {t('composer.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('composer.newFolder')}</DialogTitle>
            <DialogDescription>{t('composer.newFolder.hint')}</DialogDescription>
          </DialogHeader>
          <Input
            placeholder={t('composer.newFolder.namePlaceholder')}
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewFolderOpen(false)}>
              {t('project.cancel')}
            </Button>
            <Button onClick={() => void handleCreateFolder()}>{t('project.create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newPageOpen} onOpenChange={setNewPageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('composer.newPage')}</DialogTitle>
            <DialogDescription>{t('composer.newPage.hint')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Input
              placeholder={t('project.titlePlaceholder')}
              value={newPageTitle}
              onChange={(e) => setNewPageTitle(e.target.value)}
            />
            <Input
              placeholder={defaultNewPagePath(docsDir, docsDir, config.toc)}
              value={newPagePath}
              onChange={(e) => setNewPagePath(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewPageOpen(false)}>
              {t('project.cancel')}
            </Button>
            <Button onClick={() => void handleCreatePage()}>{t('project.create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
