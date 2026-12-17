import { NodeType, parse, type HTMLElement, type Node } from 'node-html-parser'

/**
 * 将 CHM 页面 HTML 转为 Markdown（用于「从 CHM 导入项目」）。
 * 仅覆盖文档类页面常见标签；链接与图片地址通过 resolveRef 回调交给调用方重写到项目内路径。
 */
export interface HtmlToMarkdownOptions {
  /** 解析地址：返回重写后的地址；返回 null 表示保持原样，返回空字符串表示丢弃该引用。 */
  resolveRef?: (kind: 'link' | 'image', raw: string) => string | null
}

const SKIP_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'head',
  'title',
  'meta',
  'link',
  'iframe',
  'object',
  'embed',
  'svg',
  'canvas',
  'nav',
  'form',
  'input',
  'button',
  'select',
  'textarea',
])

const INLINE_TAGS = new Set([
  'a',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'code',
  'del',
  's',
  'strike',
  'u',
  'sup',
  'sub',
  'small',
  'big',
  'font',
  'mark',
  'abbr',
  'cite',
  'q',
  'time',
  'kbd',
  'samp',
  'var',
  'label',
  'img',
  'br',
])

const BLOCK_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'table',
  'hr',
  'dl',
  'div',
  'section',
  'article',
  'main',
  'header',
  'footer',
  'aside',
  'figure',
  'figcaption',
  'center',
  'body',
  'html',
])

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _m
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _m
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
}

function escapeText(text: string): string {
  return text.replace(/([\\*_`[\]])/g, '\\$1')
}

function escapeLineStarts(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .replace(/^(\s*)(#{1,6}\s|>|[-+*]\s)/, (_m, lead: string, marker: string) => `${lead}\\${marker}`)
        .replace(/^(\s*)(\d+)([.)])\s/, (_m, lead: string, num: string, dot: string) => `${lead}${num}\\${dot} `),
    )
    .join('\n')
}

function collapseSpace(text: string): string {
  return text.replace(/[ \t\r\n\f]+/g, ' ')
}

function tagOf(node: Node): string {
  return node.nodeType === NodeType.ELEMENT_NODE
    ? (node as HTMLElement).tagName.toLowerCase()
    : ''
}

function languageOf(el: HTMLElement): string {
  const candidates = [el.getAttribute('class') ?? '', el.getAttribute('lang') ?? '']
  const inner = el.innerHTML ?? ''
  const m = /<code[^>]*?class=["']([^"']+)["']/i.exec(inner)
  if (m) candidates.push(m[1])
  for (const value of candidates) {
    const m = /(?:language|lang)-([a-z0-9_+#.-]+)/i.exec(value)
    if (m) {
      return m[1]
    }
    const bare = value.trim()
    if (bare && !/\s/.test(bare) && bare.length <= 20) {
      return bare
    }
  }
  return ''
}

function preText(el: HTMLElement): string {
  const inner = el.innerHTML ?? ''
  if (/<[a-z][\s\S]*>/i.test(inner)) {
    return decodeEntities(inner.replace(/<[^>]*>/g, ''))
  }
  return decodeEntities(inner)
}

function convertPre(el: HTMLElement): string {
  const lang = languageOf(el)
  let text = preText(el).replace(/\r\n?/g, '\n')
  text = text.replace(/\n+$/, '').replace(/^\n+/, '')
  let fence = '```'
  while (text.includes(fence)) {
    fence += '`'
  }
  return `${fence}${lang}\n${text}\n${fence}`
}

function convertInline(node: Node, opts: HtmlToMarkdownOptions): string {
  if (node.nodeType === NodeType.TEXT_NODE) {
    return escapeText(node.text)
  }
  if (node.nodeType !== NodeType.ELEMENT_NODE) {
    return ''
  }
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  const children = () => el.childNodes.map((c) => convertInline(c, opts)).join('')
  switch (tag) {
    case 'br':
      return '  \n'
    case 'img': {
      const src = (el.getAttribute('src') ?? '').trim()
      if (!src) return ''
      const alt = (el.getAttribute('alt') ?? '').replaceAll('[', ' ').replaceAll(']', ' ')
      const resolved = opts.resolveRef?.('image', src) ?? src
      if (resolved === '') return ''
      return `![${alt}](${resolved})`
    }
    case 'a': {
      const href = (el.getAttribute('href') ?? '').trim()
      const inner = children().trim()
      if (!href) return inner
      const resolved = opts.resolveRef?.('link', href) ?? href
      if (resolved === '') return inner
      const label = inner || resolved
      return `[${label}](${resolved})`
    }
    case 'code': {
      const code = collapseSpace(el.text).trim()
      if (!code) return ''
      let ticks = '`'
      while (code.includes(ticks)) ticks += '`'
      const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : ''
      return `${ticks}${pad}${code}${pad}${ticks}`
    }
    case 'strong':
    case 'b': {
      const inner = children().trim()
      return inner ? `**${inner}**` : ''
    }
    case 'em':
    case 'i': {
      const inner = children().trim()
      return inner ? `*${inner}*` : ''
    }
    case 'del':
    case 's':
    case 'strike': {
      const inner = children().trim()
      return inner ? `~~${inner}~~` : ''
    }
    default:
      return children()
  }
}

function convertList(el: HTMLElement, opts: HtmlToMarkdownOptions): string {
  const ordered = el.tagName.toLowerCase() === 'ol'
  let counter = Number.parseInt(el.getAttribute('start') ?? '1', 10)
  if (!Number.isFinite(counter) || counter < 1) counter = 1
  const lines: string[] = []
  const items = el.childNodes.filter(
    (c): c is HTMLElement => c.nodeType === NodeType.ELEMENT_NODE && tagOf(c) === 'li',
  )
  for (const li of items) {
    const parts: string[] = []
    const nested: HTMLElement[] = []
    for (const child of li.childNodes) {
      const t = tagOf(child)
      if (t === 'ul' || t === 'ol') {
        nested.push(child as HTMLElement)
      } else {
        parts.push(convertInline(child, opts))
      }
    }
    const content = parts.join('').replace(/[ \t]*\n[ \t]*/g, ' ').replace(/ {2,}/g, ' ').trim()
    const marker = ordered ? `${counter}.` : '-'
    lines.push(`${marker} ${content}`)
    counter += 1
    for (const list of nested) {
      for (const line of convertList(list, opts).split('\n')) {
        if (line.trim()) lines.push(`  ${line}`)
      }
    }
  }
  return lines.join('\n')
}

function collectRows(table: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = []
  const walk = (node: HTMLElement) => {
    for (const child of node.childNodes) {
      if (child.nodeType !== NodeType.ELEMENT_NODE) continue
      const t = tagOf(child)
      if (t === 'table') continue
      if (t === 'tr') {
        rows.push(child as HTMLElement)
      } else {
        walk(child as HTMLElement)
      }
    }
  }
  walk(table)
  return rows
}

function convertTable(table: HTMLElement, opts: HtmlToMarkdownOptions): string {
  const rows = collectRows(table)
  if (rows.length === 0) return ''
  const toCells = (row: HTMLElement): string[] =>
    row.childNodes
      .filter((c): c is HTMLElement => c.nodeType === NodeType.ELEMENT_NODE)
      .filter((c) => ['td', 'th'].includes(tagOf(c)))
      .map((cell) =>
        convertInline(cell, opts)
          .replace(/\|/g, '\\|')
          .replace(/[ \t]*\n[ \t]*/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      )
  const matrix = rows.map(toCells).filter((cells) => cells.length > 0)
  if (matrix.length === 0) return ''
  const width = Math.max(...matrix.map((cells) => cells.length))
  const pad = (cells: string[]) =>
    cells.length >= width ? cells : [...cells, ...Array(width - cells.length).fill('')]
  const header = pad(matrix[0])
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...matrix.slice(1).map((cells) => `| ${pad(cells).join(' | ')} |`),
  ]
  return lines.join('\n')
}

function walkBlockChildren(
  parent: HTMLElement,
  opts: HtmlToMarkdownOptions,
  out: string[],
): void {
  let buffer = ''
  const flush = () => {
    const text = buffer
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/, ''))
      .join('\n')
      .replace(/\n{2,}/g, '\n')
      .trim()
    if (text) {
      out.push(escapeLineStarts(text))
    }
    buffer = ''
  }
  for (const child of parent.childNodes) {
    if (child.nodeType === NodeType.TEXT_NODE) {
      const t = child.text
      if (collapseSpace(t).trim()) {
        buffer += escapeText(t.replace(/[ \t\r\n\f]+/g, ' '))
      }
      continue
    }
    if (child.nodeType !== NodeType.ELEMENT_NODE) continue
    const tag = tagOf(child)
    if (SKIP_TAGS.has(tag)) continue
    if (INLINE_TAGS.has(tag)) {
      buffer += convertInline(child, opts)
      continue
    }
    flush()
    convertBlockElement(child as HTMLElement, opts, out)
  }
  flush()
}

function convertBlockElement(
  el: HTMLElement,
  opts: HtmlToMarkdownOptions,
  out: string[],
): void {
  const tag = el.tagName.toLowerCase()
  if (SKIP_TAGS.has(tag)) return
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
    const level = Number(tag.slice(1))
    const text = el.childNodes
      .map((c) => convertInline(c, opts))
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) {
      out.push(`${'#'.repeat(level)} ${text}`)
    }
    return
  }
  if (tag === 'hr') {
    out.push('---')
    return
  }
  if (tag === 'pre') {
    out.push(convertPre(el))
    return
  }
  if (tag === 'ul' || tag === 'ol') {
    const list = convertList(el, opts)
    if (list) out.push(list)
    return
  }
  if (tag === 'table') {
    const table = convertTable(el, opts)
    if (table) out.push(table)
    return
  }
  if (tag === 'blockquote') {
    const inner: string[] = []
    walkBlockChildren(el, opts, inner)
    const quoted = inner
      .join('\n\n')
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n')
    if (quoted) out.push(quoted)
    return
  }
  if (tag === 'dl') {
    const lines: string[] = []
    for (const child of el.childNodes) {
      if (child.nodeType !== NodeType.ELEMENT_NODE) continue
      const t = tagOf(child)
      if (t === 'dt') {
        const text = convertInline(child, opts).trim()
        if (text) lines.push(`**${text}**`)
      } else if (t === 'dd') {
        const text = convertInline(child, opts).trim()
        if (text) lines.push(text)
      }
    }
    if (lines.length) out.push(escapeLineStarts(lines.join('\n\n')))
    return
  }
  if (tag === 'p') {
    const text = el.childNodes
      .map((c) => convertInline(c, opts))
      .join('')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .trim()
    if (text) out.push(escapeLineStarts(text))
    return
  }
  if (tag === 'figure' || tag === 'figcaption' || BLOCK_TAGS.has(tag) || !INLINE_TAGS.has(tag)) {
    walkBlockChildren(el, opts, out)
  }
}

/** 将一段 HTML 文档转换为 Markdown 源文本。 */
export function htmlToMarkdown(
  html: string,
  opts: HtmlToMarkdownOptions = {},
): { title: string | null; markdown: string } {
  const source = html.replace(/\r\n?/g, '\n')
  const root = parse(source, {
    blockTextElements: { script: true, noscript: true, style: true },
  })
  const titleText = root.querySelector('title')?.text.trim()
  const title = titleText ? titleText.replace(/\s+/g, ' ') : null
  const body = root.querySelector('body') ?? root
  const out: string[] = []
  walkBlockChildren(body, opts, out)
  let markdown = out
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .join('\n\n')
  markdown = markdown.replace(/\n{3,}/g, '\n\n').trim()
  return { title, markdown: markdown ? `${markdown}\n` : '' }
}
