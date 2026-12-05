import { useEffect, useRef, useState } from 'react'

interface MarkdownPreviewPaneProps {
  html: string
  /** 编辑区当前顶部行号；渲染完成后滚动到对应的块级元素。 */
  scrollLine?: number
  /** iframe 无可见标题时供读屏使用的可访问名称。 */
  title?: string
}

export function MarkdownPreviewPane({ html, scrollLine, title }: MarkdownPreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const frame = iframeRef.current
    if (!frame || !ready || !scrollLine || scrollLine < 1) return
    const doc = frame.contentDocument
    if (!doc) return
    const nodes = doc.querySelectorAll<HTMLElement>('[data-line]')
    let target: HTMLElement | null = null
    for (const el of nodes) {
      const line = Number(el.dataset.line)
      if (!Number.isFinite(line)) continue
      if (line <= scrollLine) target = el
      else break
    }
    target?.scrollIntoView({ block: 'start' })
  }, [scrollLine, ready, html])

  return (
    <iframe
      ref={iframeRef}
      title={title ?? 'Markdown preview'}
      className="h-full w-full border-0 bg-white dark:bg-zinc-950"
      sandbox="allow-scripts allow-same-origin"
      srcDoc={html}
      onLoad={() => setReady(true)}
    />
  )
}
