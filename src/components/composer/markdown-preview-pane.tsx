import { useEffect, useRef, useState } from 'react'

interface MarkdownPreviewPaneProps {
  html: string
  /** 编辑区当前顶部行号；渲染完成后滚动到对应的块级元素。 */
  scrollLine?: number
}

export function MarkdownPreviewPane({ html, scrollLine }: MarkdownPreviewPaneProps) {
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
      title="Markdown preview"
      className="h-full w-full border-0 bg-white dark:bg-zinc-950"
      sandbox="allow-scripts allow-same-origin"
      srcDoc={html}
      onLoad={() => setReady(true)}
    />
  )
}
