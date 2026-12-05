/**
 * CHM 页面以 `chm:` 协议（独立 origin）加载，页面自带的默认滚动条/选中色会与
 * 应用外壳的视觉语言不一致。这里在响应 HTML 时注入一小段页面级样式：
 * - 细圆角滚动条（与 `src/index.css` 的全局滚动条一致）
 * - 与主色一致的文本选中色
 * 不改变文档自身的排版、颜色与字号。
 */
const PAGE_STYLE = `<style data-chm-assistant-style="1">
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  border: 3px solid transparent;
  border-radius: 999px;
  background-clip: content-box;
  background-color: rgba(60, 60, 60, 0.28);
}
::-webkit-scrollbar-thumb:hover { background-color: rgba(60, 60, 60, 0.45); }
::selection { background-color: rgba(80, 110, 220, 0.24); }
</style>`

export function injectChmPageStyle(html: string): string {
  if (html.includes('data-chm-assistant-style="1"')) return html
  const headMatch = /<\/head\s*>/i.exec(html)
  if (headMatch?.index != null) {
    const at = headMatch.index
    return `${html.slice(0, at)}${PAGE_STYLE}${html.slice(at)}`
  }
  const bodyMatch = /<body[^>]*>/i.exec(html)
  if (bodyMatch?.index != null) {
    const at = bodyMatch.index + bodyMatch[0].length
    return `${html.slice(0, at)}${PAGE_STYLE}${html.slice(at)}`
  }
  return `${PAGE_STYLE}${html}`
}
