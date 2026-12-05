import type { ProjectTocNode } from '../../src/shared/project'

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderUl(nodes: ProjectTocNode[], mdToHtml: (mdPath: string) => string): string {
  if (nodes.length === 0) {
    return ''
  }
  const items = nodes
    .map((node) => {
      const name = escapeHtml(node.title)
      let inner = ''
      if (node.mdPath) {
        const local = mdToHtml(node.mdPath)
        inner = `<OBJECT type="text/sitemap">
    <param name="Name" value="${name}">
    <param name="Local" value="${escapeHtml(local)}">
  </OBJECT>`
      } else {
        inner = `<OBJECT type="text/sitemap">
    <param name="Name" value="${name}">
  </OBJECT>`
      }
      const nested = node.children?.length
        ? renderUl(node.children, mdToHtml)
        : ''
      return `<LI>${inner}${nested}</LI>`
    })
    .join('\n')
  return `<UL>\n${items}\n</UL>`
}

function navHeadMeta(charset?: string): string {
  const lines = ['<meta name="GENERATOR" content="CHM Assistant">']
  lines.unshift(`<meta http-equiv="Content-Type" content="text/html; charset=${charset ?? 'UTF-8'}">`)
  return lines.join('\n')
}

export function generateHhc(
  toc: ProjectTocNode[],
  mdToHtmlRel: (mdPath: string) => string,
  opts?: { metaCharset?: string },
): string {
  const body = renderUl(toc, mdToHtmlRel)
  return `<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN">
<HTML>
<HEAD>
${navHeadMeta(opts?.metaCharset)}
</HEAD>
<BODY>
${body || '<UL></UL>'}
</BODY>
</HTML>
`
}

function collectMdPaths(nodes: ProjectTocNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.mdPath) {
      out.push(node.mdPath)
    }
    if (node.children?.length) {
      collectMdPaths(node.children, out)
    }
  }
  return out
}

/**
 * 生成 .hhc 并返回「行号 → 源 Markdown」映射。
 * chmcmd/hhc 报错的是模板行号，用它才能跳到真正出错的 md。
 */
export function generateHhcWithLineMap(
  toc: ProjectTocNode[],
  mdToHtmlRel: (mdPath: string) => string,
  opts?: { metaCharset?: string },
): { text: string; lineMap: Map<number, string> } {
  const text = generateHhc(toc, mdToHtmlRel, opts)
  const htmlToMd = new Map<string, string>()
  for (const mdPath of collectMdPaths(toc)) {
    htmlToMd.set(escapeHtml(mdToHtmlRel(mdPath)), mdPath)
  }
  const lineMap = new Map<number, string>()
  text.split('\n').forEach((lineText, index) => {
    const match = lineText.match(/<param name="Local" value="([^"]*)">/)
    if (!match) {
      return
    }
    const mdPath = htmlToMd.get(match[1] ?? '')
    if (mdPath) {
      lineMap.set(index + 1, mdPath)
    }
  })
  return { text, lineMap }
}

