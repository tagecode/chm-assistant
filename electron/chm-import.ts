import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { htmlToMarkdown } from '../src/lib/html-to-markdown'
import type {
  ChmImportErrorCode,
  ChmTocItem,
  ImportChmProjectResult,
} from '../src/shared/electron'
import type { ProjectTocNode } from '../src/shared/project'
import { getChmAddon } from './chm-native'
import { normalizeChmInternalPath } from './chm-path'
import { closeChmSession, getSessionRecord, openChmSession } from './chm-reader-service'
import { decodeChmText } from './chm-text'
import { createProjectInDirectory } from './project-bootstrap'
import { loadProjectConfig, saveProjectConfig, writeUtf8NoBom } from './project-fs'

const HTML_EXT = /\.html?$/i
const EXTERNAL_REF = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

function normInternal(p: string): string {
  return `/${p.replace(/\\/g, '/').replace(/^\/+/, '')}`
}

function internalKey(p: string): string {
  return normInternal(p).toLowerCase()
}

function sanitizeSegment(segment: string): string {
  const cleaned = [...segment]
    .map((ch) => {
      const code = ch.charCodeAt(0)
      return code < 0x20 || code === 0x7f || '<>:"|?*'.includes(ch) ? '_' : ch
    })
    .join('')
    .replace(/[. ]+$/g, '')
    .trim()
  if (!cleaned || cleaned === '.' || cleaned === '..') return '_'
  return cleaned.length > 80 ? cleaned.slice(0, 80) : cleaned
}

function withSuffix(rel: string, index: number): string {
  const ext = path.posix.extname(rel)
  const stem = ext ? rel.slice(0, rel.length - ext.length) : rel
  return `${stem}-${index}${ext}`
}

function relativeRef(fromRel: string, toRel: string): string {
  const rel = path.posix.relative(path.posix.dirname(fromRel), toRel)
  return rel.startsWith('.') ? rel : `./${rel}`
}

function fail(code: ChmImportErrorCode, message: string): ImportChmProjectResult {
  return { ok: false, code, message }
}

/**
 * 将 CHM 反编译为一个 Markdown 创作项目：
 * - CHM 内所有 HTML 页面转为 docs/ 下的 .md（保持相对目录结构）
 * - 引用的图片/附件复制到 assets/ 并改写 Markdown 链接
 * - 目录树（HHC）映射为项目 TOC，入口页作为 defaultPage
 * 目标目录必须是空目录。
 */
export async function importChmToMarkdownProject(
  rootPath: string,
  chmPath: string,
): Promise<ImportChmProjectResult> {
  try {
    let stat: fs.Stats
    try {
      stat = fs.statSync(rootPath)
    } catch {
      return fail('IO_ERROR', '目标目录不存在或无法访问')
    }
    if (!stat.isDirectory()) {
      return fail('DIR_NOT_EMPTY', '目标路径不是目录')
    }
    let existing: string[]
    try {
      existing = fs.readdirSync(rootPath)
    } catch {
      return fail('IO_ERROR', '无法读取目标目录')
    }
    if (existing.length > 0) {
      return fail('DIR_NOT_EMPTY', '请选择一个空目录作为项目位置')
    }
  } catch {
    return fail('IO_ERROR', '无法访问目标目录')
  }

  const addon = getChmAddon()
  if (!addon) {
    return fail('NATIVE_MISSING', '缺少 CHM 解析组件')
  }
  const opened = await openChmSession(chmPath, 'auto')
  if (!opened.ok) {
    const code: ChmImportErrorCode =
      opened.code === 'NATIVE_MISSING'
        ? 'NATIVE_MISSING'
        : opened.code === 'FS_INVALID'
          ? 'FS_INVALID'
          : opened.code === 'ENUM_FAILED'
            ? 'ENUM_FAILED'
            : 'OPEN_FAILED'
    return fail(code, '无法打开 CHM 文件')
  }
  const sessionId = opened.sessionId
  try {
    const record = getSessionRecord(sessionId)
    if (!record) {
      return fail('OPEN_FAILED', 'CHM 会话不可用')
    }
    const archivePaths = record.paths.map(normInternal)
    const actualByKey = new Map<string, string>()
    const baseNames = new Map<string, string[]>()
    for (const actual of archivePaths) {
      actualByKey.set(actual.toLowerCase(), actual)
      const base = actual.split('/').filter(Boolean).pop()?.toLowerCase()
      if (base) {
        const list = baseNames.get(base) ?? []
        list.push(actual)
        baseNames.set(base, list)
      }
    }

    const resolveInternal = (fromPage: string, rawRef: string): string | null => {
      const clean = rawRef.split('#')[0].split('?')[0].trim()
      if (!clean) return null
      let decoded = clean
      try {
        decoded = decodeURIComponent(clean)
      } catch {
        /* 保持原样 */
      }
      decoded = decoded.replace(/\\/g, '/')
      const target = decoded.startsWith('/')
        ? normInternal(decoded)
        : normInternal(path.posix.join(path.posix.dirname(normInternal(fromPage)), decoded))
      const direct = actualByKey.get(target.toLowerCase())
      if (direct) return direct
      const base = target.split('/').filter(Boolean).pop()?.toLowerCase()
      if (base) {
        const candidates = baseNames.get(base)
        if (candidates && candidates.length === 1) return candidates[0]
      }
      return null
    }

    const htmlPaths = archivePaths
      .filter((p) => HTML_EXT.test(p))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    if (htmlPaths.length === 0) {
      return fail('NO_PAGES', 'CHM 中没有可转换的 HTML 页面')
    }

    const commonDir = (() => {
      const dirs = htmlPaths.map((p) => path.posix.dirname(p).split('/').filter(Boolean))
      const first = dirs[0] ?? []
      let len = first.length
      for (const parts of dirs) {
        let i = 0
        while (i < len && i < parts.length && parts[i].toLowerCase() === first[i].toLowerCase()) {
          i += 1
        }
        len = i
      }
      return len === 0 ? '/' : `/${first.slice(0, len).join('/')}/`
    })()

    const mdByKey = new Map<string, string>()
    const usedMd = new Set<string>()
    const mdRelFor = (internal: string): string => {
      const k = internalKey(internal)
      const cached = mdByKey.get(k)
      if (cached) return cached
      const full = normInternal(internal)
      const relative = full.startsWith(commonDir)
        ? full.slice(commonDir.length)
        : full.slice(1)
      const relNoExt = relative.replace(HTML_EXT, '')
      const segments = relNoExt.split('/').map(sanitizeSegment)
      const base = ['docs', ...segments].join('/') + '.md'
      let rel = base
      let index = 2
      while (usedMd.has(rel.toLowerCase())) {
        rel = withSuffix(base, index)
        index += 1
      }
      usedMd.add(rel.toLowerCase())
      mdByKey.set(k, rel)
      return rel
    }

    interface PendingAsset {
      rel: string
      data: Buffer
    }
    const assetsByKey = new Map<string, PendingAsset>()
    const usedAssets = new Set<string>()
    const assetFor = (internal: string): string | null => {
      const k = internalKey(internal)
      const cached = assetsByKey.get(k)
      if (cached) return cached.rel
      const obj = addon.readObject(sessionId, normalizeChmInternalPath(internal))
      if (!obj.ok || !obj.data) return null
      const allSegments = normInternal(internal).slice(1).split('/').map(sanitizeSegment)
      const segments =
        allSegments.length > 1 && allSegments[0].toLowerCase() === 'assets'
          ? allSegments.slice(1)
          : allSegments
      const base = ['assets', ...segments].join('/')
      let rel = base
      let index = 2
      while (usedAssets.has(rel.toLowerCase())) {
        rel = withSuffix(base, index)
        index += 1
      }
      usedAssets.add(rel.toLowerCase())
      assetsByKey.set(k, { rel, data: obj.data })
      return rel
    }

    const warnings: string[] = []
    const mdFiles = new Map<string, string>()
    const pageTitles = new Map<string, string>()
    for (const internal of htmlPaths) {
      const obj = addon.readObject(sessionId, normalizeChmInternalPath(internal))
      if (!obj.ok || !obj.data) {
        warnings.push(`跳过无法读取的页面 ${internal}`)
        continue
      }
      const html = decodeChmText(obj.data, 'auto', true)
      const mdRel = mdRelFor(internal)
      const { title, markdown } = htmlToMarkdown(html, {
        resolveRef: (kind, rawRef) => {
          const raw = rawRef.trim()
          if (!raw) return kind === 'image' ? '' : null
          if (/^javascript:/i.test(raw)) return ''
          if (raw.startsWith('#') || EXTERNAL_REF.test(raw)) return null
          const hashIndex = raw.indexOf('#')
          const fragment = hashIndex >= 0 ? raw.slice(hashIndex) : ''
          const target = resolveInternal(internal, raw)
          if (!target) return null
          if (HTML_EXT.test(target)) {
            const targetMd = mdByKey.get(internalKey(target))
            if (!targetMd) return null
            const suffix = fragment.length > 1 ? fragment : ''
            return relativeRef(mdRel, targetMd) + suffix
          }
          const assetRel = assetFor(target)
          if (!assetRel) return null
          return relativeRef(mdRel, assetRel)
        },
      })
      const fallbackTitle = internal.split('/').filter(Boolean).pop()?.replace(HTML_EXT, '') ?? ''
      const pageTitle = title?.trim() || fallbackTitle || mdRel
      pageTitles.set(mdRel, pageTitle)
      if (!markdown.trim()) {
        warnings.push(`页面 ${internal} 未提取到正文`)
      }
      mdFiles.set(mdRel, markdown.trim() ? markdown : `# ${pageTitle}\n`)
    }
    if (mdFiles.size === 0) {
      return fail('NO_PAGES', 'CHM 中的页面都无法转换')
    }

    const mapToc = (items: ChmTocItem[]): ProjectTocNode[] => {
      const out: ProjectTocNode[] = []
      for (const item of items) {
        const children = item.children?.length ? mapToc(item.children) : []
        let mdPath: string | undefined
        if (item.path) {
          const direct = mdByKey.get(internalKey(item.path))
          if (direct) {
            mdPath = direct
          } else {
            const target = resolveInternal(opened.entryInternalPath, item.path)
            if (target) mdPath = mdByKey.get(internalKey(target))
          }
        }
        if (!mdPath && children.length === 0) continue
        const node: ProjectTocNode = {
          id: crypto.randomUUID(),
          title: item.title?.trim() || pageTitles.get(mdPath ?? '') || '未命名',
        }
        if (mdPath) node.mdPath = mdPath
        if (children.length > 0) node.children = children
        out.push(node)
      }
      return out
    }
    let toc = mapToc(opened.toc)
    if (toc.length === 0) {
      toc = [...mdFiles.keys()]
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .map((mdPath) => ({
          id: crypto.randomUUID(),
          title: pageTitles.get(mdPath) ?? mdPath,
          mdPath,
        }))
    }
    const defaultPage =
      mdByKey.get(internalKey(opened.entryInternalPath)) ??
      toc.find((node) => node.mdPath)?.mdPath ??
      [...mdFiles.keys()][0]

    const created = createProjectInDirectory(rootPath, opened.chmTitle)
    if (!created.ok) {
      return fail('IO_ERROR', created.error)
    }
    try {
      for (const [rel, content] of mdFiles) {
        const abs = path.join(rootPath, rel)
        fs.mkdirSync(path.dirname(abs), { recursive: true })
        writeUtf8NoBom(abs, content)
      }
      for (const asset of assetsByKey.values()) {
        const abs = path.join(rootPath, asset.rel)
        fs.mkdirSync(path.dirname(abs), { recursive: true })
        fs.writeFileSync(abs, asset.data)
      }
      if (!mdFiles.has('docs/index.md')) {
        const defaultIndex = path.join(rootPath, 'docs', 'index.md')
        if (fs.existsSync(defaultIndex)) {
          fs.rmSync(defaultIndex)
        }
      }
      const config = loadProjectConfig(rootPath)
      if (!config) {
        return fail('IO_ERROR', '写入项目配置失败')
      }
      config.title = opened.chmTitle || config.title
      config.toc = toc
      config.defaultPage = defaultPage
      config.updatedAt = new Date().toISOString()
      saveProjectConfig(rootPath, config)
    } catch (error) {
      return fail('IO_ERROR', error instanceof Error ? error.message : '写入项目文件失败')
    }

    return {
      ok: true,
      projectPath: rootPath,
      title: opened.chmTitle,
      pages: mdFiles.size,
      assets: assetsByKey.size,
      warnings,
    }
  } finally {
    closeChmSession(sessionId)
  }
}
