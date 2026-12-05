import {
  forwardRef,
  lazy,
  Suspense,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import type { OnMount } from '@monaco-editor/react'
import type { editor } from 'monaco-editor'

// 走本地打包的 Monaco（含 worker），避免依赖 jsdelivr CDN。
const MonacoEditor = lazy(() => import('./monaco-bundle'))

export interface ComposerEditorHandle {
  revealLine: (line: number, options?: { focus?: boolean }) => void
  insertAtCursor: (text: string) => void
  focus: () => void
  getValue: () => string
}

interface ComposerEditorProps {
  /** 仅在挂载时写入 Monaco（非受控，避免切换文件后输入被 value 同步阻塞） */
  initialValue: string
  onChange: (value: string) => void
  loadingLabel: string
  onSave?: () => void
  /** 用于 Monaco 区分不同文件模型 */
  filePath?: string
  /** 滚动时回报视口顶部行号（用于编辑区 → 预览的 ±1 行同步）。 */
  onScrollLine?: (line: number) => void
}

export const ComposerEditor = forwardRef<ComposerEditorHandle, ComposerEditorProps>(
  function ComposerEditor(
    { initialValue, onChange, loadingLabel, onSave, filePath, onScrollLine },
    ref,
  ) {
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)
    const onSaveRef = useRef(onSave)
    const onScrollLineRef = useRef(onScrollLine)
    const [monacoTheme, setMonacoTheme] = useState<'light' | 'vs-dark'>('light')

    useEffect(() => {
      onSaveRef.current = onSave
    }, [onSave])

    useEffect(() => {
      onScrollLineRef.current = onScrollLine
    }, [onScrollLine])

    // 跟随应用主题：浅色/护眼用 light，深色用 vs-dark，避免编辑器与外壳色彩割裂。
    useEffect(() => {
      const root = document.documentElement
      const sync = () => setMonacoTheme(root.classList.contains('dark') ? 'vs-dark' : 'light')
      sync()
      const observer = new MutationObserver(sync)
      observer.observe(root, { attributes: true, attributeFilter: ['class'] })
      return () => observer.disconnect()
    }, [])

    const handleMount: OnMount = (ed, monaco) => {
      editorRef.current = ed
      ed.addAction({
        id: 'chm-assistant-composer-save',
        label: 'Save',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
        run: () => {
          onSaveRef.current?.()
        },
      })
      let scrollFrame = 0
      ed.onDidScrollChange(() => {
        cancelAnimationFrame(scrollFrame)
        scrollFrame = requestAnimationFrame(() => {
          const line = ed.getVisibleRanges()[0]?.startLineNumber ?? 1
          onScrollLineRef.current?.(line)
        })
      })
      // confirm 等原生对话框关闭后，需延迟聚焦才能恢复键盘输入
      requestAnimationFrame(() => {
        requestAnimationFrame(() => ed.focus())
      })
    }

    useImperativeHandle(ref, () => ({
      focus() {
        editorRef.current?.focus()
      },
      getValue() {
        return editorRef.current?.getValue() ?? ''
      },
      revealLine(line: number, options?: { focus?: boolean }) {
        const ed = editorRef.current
        if (!ed) return
        ed.revealLineInCenter(Math.max(1, line))
        ed.setPosition({ lineNumber: Math.max(1, line), column: 1 })
        if (options?.focus !== false) ed.focus()
      },
      insertAtCursor(text: string) {
        const ed = editorRef.current
        if (!ed) return
        const sel = ed.getSelection()
        if (!sel) return
        ed.executeEdits('insert', [
          {
            range: sel,
            text,
            forceMoveMarkers: true,
          },
        ])
        ed.focus()
      },
    }))

    return (
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {loadingLabel}
          </div>
        }
      >
        <MonacoEditor
          height="100%"
          path={filePath}
          defaultLanguage="markdown"
          theme={monacoTheme}
          defaultValue={initialValue}
          onChange={(v) => onChange(v ?? '')}
          onMount={handleMount}
          options={{
            minimap: { enabled: false },
            wordWrap: 'on',
            fontSize: 14,
            automaticLayout: true,
          }}
        />
      </Suspense>
    )
  },
)
