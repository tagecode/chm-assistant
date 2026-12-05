import { useEffect, useMemo, useRef, useState } from 'react'

interface MarkdownPreviewPaneProps {
  html: string
  /** 编辑区当前顶部行号；渲染完成后滚动到对应的块级元素。 */
  scrollLine?: number
  /** iframe 无可见标题时供读屏使用的可访问名称。 */
  title?: string
  /** 用户在预览中滚动或点击时回报对应源码行（滚动为 'scroll'，点击为 'click'）。 */
  onSyncLine?: (line: number, kind: 'scroll' | 'click') => void
}

const SYNC_SCRIPT = `<script>
(function () {
  function topLine() {
    var nodes = document.querySelectorAll('[data-line]');
    var best = null;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getBoundingClientRect().top <= 8) best = el; else break;
    }
    return best && best.dataset.line ? Number(best.dataset.line) : null;
  }
  function send(line, kind) {
    if (!line || !Number.isFinite(line)) return;
    parent.postMessage({ type: 'chm-preview-sync-line', line: line, kind: kind }, '*');
  }
  var timer = 0;
  window.addEventListener('scroll', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { send(topLine(), 'scroll'); }, 140);
  }, { passive: true });
  document.addEventListener('click', function (event) {
    var el = event.target && event.target.closest ? event.target.closest('[data-line]') : null;
    if (!el) return;
    send(Number(el.dataset.line), 'click');
  });
})();
</script>`

function withSyncScript(html: string): string {
  if (html.includes('chm-preview-sync-line')) return html
  return html.includes('</body>')
    ? html.replace('</body>', `${SYNC_SCRIPT}</body>`)
    : `${html}${SYNC_SCRIPT}`
}

export function MarkdownPreviewPane({
  html,
  scrollLine,
  title,
  onSyncLine,
}: MarkdownPreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const syncRef = useRef(onSyncLine)
  const programmaticAt = useRef(0)
  const srcDoc = useMemo(() => withSyncScript(html), [html])

  useEffect(() => {
    syncRef.current = onSyncLine
  }, [onSyncLine])

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return
      const data = event.data as { type?: string; line?: number; kind?: string } | null
      if (!data || data.type !== 'chm-preview-sync-line') return
      if (!data.line || !Number.isFinite(data.line)) return
      if (Date.now() - programmaticAt.current < 700) return
      syncRef.current?.(data.line, data.kind === 'click' ? 'click' : 'scroll')
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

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
    programmaticAt.current = Date.now()
    target?.scrollIntoView({ block: 'start' })
  }, [scrollLine, ready, html])

  return (
    <iframe
      ref={iframeRef}
      title={title ?? 'Markdown preview'}
      className="h-full w-full border-0 bg-white dark:bg-zinc-950"
      sandbox="allow-scripts allow-same-origin"
      srcDoc={srcDoc}
      onLoad={() => setReady(true)}
    />
  )
}
