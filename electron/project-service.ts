import fs from 'node:fs'
import path from 'node:path'

import MarkdownIt from 'markdown-it'

import type {
  ChmProjectConfig,
  CompileLogLine,
  CompileProjectResult,
  ProjectLoadError,
  ProjectLoadResult,
  TocMovePlacement,
} from '../src/shared/project'
import { compileProject } from './chm-build/compile-project'
import { toUserMessage } from './error-text'
import { wrapHtmlDocument } from './chm-build/md-to-html'
import {
  importResourcesToProject,
  listProjectAssetFiles,
  decodeResourceRef,
  resolveProjectResourceRef,
} from './project-resources'
import {
  buildTocFromFilesystem,
  loadProjectConfig,
  normalizeTocHideDocsRoot,
  projectConfigPath,
  readUtf8NoBom,
  resolveMdPath,
  saveProjectConfig,
  writeUtf8NoBom,
} from './project-fs'
import { defaultIndexMdPath, projectDocsDir } from './project-docs'
import {
  createTocFolder,
  createTocMarkdownPage,
  deleteTocNode,
  moveTocNode,
  renameTocNode,
  restoreDeletedProjectNode as restoreTocNode,
} from './project-toc'

export function loadProject(rootPath: string): ProjectLoadResult | ProjectLoadError {
  const config = loadProjectConfig(rootPath)
  if (!config) {
    return {
      ok: false,
      code: fs.existsSync(projectConfigPath(rootPath)) ? 'INVALID' : 'NOT_FOUND',
      message: '未找到有效的 chm-assistant.chmproj',
    }
  }
  const tocBefore = JSON.stringify(config.toc)
  config.toc = normalizeTocHideDocsRoot(config.toc, projectDocsDir(config))
  if (config.toc.length === 0) {
    config.toc = buildTocFromFilesystem(rootPath, config.toc, config)
    saveProjectConfig(rootPath, config)
  } else if (JSON.stringify(config.toc) !== tocBefore) {
    saveProjectConfig(rootPath, config)
  }
  const defaultMd = config.defaultPage || defaultIndexMdPath(config)
  const activeMdPath = fs.existsSync(resolveMdPath(rootPath, defaultMd))
    ? defaultMd.replace(/\\/g, '/')
    : config.toc.find((n) => n.mdPath)?.mdPath ?? null

  return {
    ok: true,
    rootPath,
    config,
    activeMdPath,
  }
}

export function saveProject(
  rootPath: string,
  config: ChmProjectConfig,
): { ok: true } | { ok: false; message: string } {
  try {
    saveProjectConfig(rootPath, config)
    return { ok: true }
  } catch (e) {
    return { ok: false, message: toUserMessage(e) }
  }
}

export function readProjectMarkdown(
  rootPath: string,
  mdRelPath: string,
): { ok: true; content: string } | { ok: false; message: string } {
  try {
    const abs = resolveMdPath(rootPath, mdRelPath)
    if (!fs.existsSync(abs)) {
      return { ok: false, message: '文件不存在' }
    }
    return { ok: true, content: readUtf8NoBom(abs) }
  } catch (e) {
    return { ok: false, message: toUserMessage(e) }
  }
}

export function writeProjectMarkdown(
  rootPath: string,
  mdRelPath: string,
  content: string,
): { ok: true } | { ok: false; message: string } {
  try {
    const abs = resolveMdPath(rootPath, mdRelPath)
    writeUtf8NoBom(abs, content)
    return { ok: true }
  } catch (e) {
    return { ok: false, message: toUserMessage(e) }
  }
}

export function createMarkdownPage(
  rootPath: string,
  config: ChmProjectConfig,
  title: string,
  mdRelPath?: string,
  contextNodeId?: string | null,
): { ok: true; config: ChmProjectConfig; mdPath: string } | { ok: false; message: string } {
  return createTocMarkdownPage(rootPath, config, title, mdRelPath, contextNodeId)
}

export function createProjectFolder(
  rootPath: string,
  config: ChmProjectConfig,
  folderName: string,
  contextNodeId?: string | null,
): { ok: true; config: ChmProjectConfig; dirPath: string } | { ok: false; message: string } {
  return createTocFolder(rootPath, config, folderName, contextNodeId)
}

export function refreshProjectToc(
  rootPath: string,
  config: ChmProjectConfig,
): ChmProjectConfig {
  config.toc = buildTocFromFilesystem(rootPath, config.toc, config)
  saveProjectConfig(rootPath, config)
  return config
}

export async function compileProjectWithProgress(
  rootPath: string,
  config: ChmProjectConfig,
  customCompilerPath: string | null,
  onProgress: (line: CompileLogLine) => void,
  compileTempDir?: string | null,
): Promise<CompileProjectResult> {
  return compileProject(
    rootPath,
    config,
    customCompilerPath,
    onProgress,
    compileTempDir,
  )
}

export function buildMarkdownPreviewHtml(
  rootPath: string,
  mdRelPath: string,
  markdown: string,
): string {
  const mdRel = mdRelPath.replace(/\\/g, '/')
  const body = markdownToPreviewHtmlBody(rootPath, mdRel, markdown)
  // 预览 iframe 无法加载 file://；图片已内联为 data URL，不再设置 base 避免回退到本地文件
  return wrapHtmlDocument('Preview', body)
}

const PREVIEW_IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
}

function localImageToDataUrl(absPath: string): string | null {
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    return null
  }
  const ext = path.extname(absPath).toLowerCase()
  const mime = PREVIEW_IMAGE_MIME[ext]
  if (!mime) {
    return null
  }
  const buf = fs.readFileSync(absPath)
  return `data:${mime};base64,${buf.toString('base64')}`
}

function markdownToPreviewHtmlBody(
  rootPath: string,
  mdRel: string,
  markdown: string,
): string {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: true,
  })
  // 块级元素标注源码行号，渲染层据此做编辑区 → 预览的滚动同步（±1 行）。
  const renderToken = md.renderer.renderToken.bind(md.renderer)
  md.renderer.renderToken = (tokens, idx, options) => {
    const token = tokens[idx]
    if (token.block && token.map && token.map.length > 0 && token.level === 0) {
      token.attrSet('data-line', String(token.map[0] + 1))
    }
    return renderToken(tokens, idx, options)
  }
  const defaultImage =
    md.renderer.rules.image ??
    ((tokens, idx, options, _env, self) =>
      self.renderToken(tokens, idx, options))
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const src = token.attrGet('src') ?? ''
    const ref = decodeResourceRef(src)
    if (
      ref &&
      !/^https?:/i.test(ref) &&
      !ref.startsWith('data:') &&
      !ref.startsWith('#')
    ) {
      const resolved = resolveProjectResourceRef(rootPath, mdRel, ref)
      if (resolved) {
        const abs = path.join(rootPath, resolved.replace(/\//g, path.sep))
        const dataUrl = localImageToDataUrl(abs)
        if (dataUrl) {
          token.attrSet('src', dataUrl)
        }
      }
    }
    return defaultImage(tokens, idx, options, env, self)
  }
  return md.render(markdown)
}

export function importProjectResources(
  rootPath: string,
  config: ChmProjectConfig,
  sourcePaths: string[],
): ReturnType<typeof importResourcesToProject> {
  return importResourcesToProject(rootPath, config, sourcePaths)
}

export function listAssets(
  rootPath: string,
  config: ChmProjectConfig,
): string[] {
  return listProjectAssetFiles(rootPath, config)
}

export function renameProjectTocNode(
  rootPath: string,
  config: ChmProjectConfig,
  nodeId: string,
  title: string,
  mdPath?: string,
  dirName?: string,
) {
  return renameTocNode(rootPath, config, nodeId, title, mdPath, dirName)
}

export function restoreDeletedProjectNode(
  rootPath: string,
  config: ChmProjectConfig,
  trashDir: string,
  mdPaths: string[],
) {
  return restoreTocNode(rootPath, config, trashDir, mdPaths)
}

export function deleteProjectTocNode(
  rootPath: string,
  config: ChmProjectConfig,
  nodeId: string,
) {
  return deleteTocNode(rootPath, config, nodeId)
}

export function moveProjectTocNode(
  rootPath: string,
  config: ChmProjectConfig,
  nodeId: string,
  placement: TocMovePlacement,
) {
  return moveTocNode(rootPath, config, nodeId, placement)
}
