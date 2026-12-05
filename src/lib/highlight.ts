export interface HighlightSegment {
  text: string
  hit: boolean
}

/**
 * 把文本按查询词切成命中/未命中片段（大小写不敏感，支持多次出现）。
 * 空查询返回单个未命中片段。
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const q = query.trim()
  if (!q || !text) {
    return [{ text, hit: false }]
  }
  const lowerText = text.toLowerCase()
  const lowerQ = q.toLowerCase()
  const out: HighlightSegment[] = []
  let cursor = 0
  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerQ, cursor)
    if (idx < 0) {
      out.push({ text: text.slice(cursor), hit: false })
      break
    }
    if (idx > cursor) {
      out.push({ text: text.slice(cursor, idx), hit: false })
    }
    out.push({ text: text.slice(idx, idx + q.length), hit: true })
    cursor = idx + q.length
  }
  return out.length > 0 ? out : [{ text, hit: false }]
}
