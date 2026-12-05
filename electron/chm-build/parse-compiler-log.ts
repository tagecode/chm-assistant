import path from 'node:path'

import type { CompileLogLevel, CompileLogLine } from '../../src/shared/project'

function htmlRelToMdRel(fileRel: string): string {
  const norm = fileRel.replace(/\\/g, '/')
  if (/\.md$/i.test(norm)) {
    return norm
  }
  if (/\.html?$/i.test(norm)) {
    return norm.replace(/\.html?$/i, '.md')
  }
  return norm
}

function normalizeLogPath(
  rawPath: string,
  ctx: { rootPath: string; buildDir: string },
): string | undefined {
  let p = rawPath.replace(/\\/g, '/').trim()
  if (!p) {
    return undefined
  }
  const buildNorm = ctx.buildDir.replace(/\\/g, '/')
  const rootNorm = ctx.rootPath.replace(/\\/g, '/')
  if (path.isAbsolute(rawPath)) {
    const abs = path.normalize(rawPath)
    if (abs.startsWith(ctx.buildDir)) {
      p = path.relative(ctx.buildDir, abs).replace(/\\/g, '/')
    } else if (abs.startsWith(ctx.rootPath)) {
      return path.relative(ctx.rootPath, abs).replace(/\\/g, '/')
    }
  }
  if (p.startsWith(buildNorm)) {
    p = p.slice(buildNorm.length).replace(/^\/+/, '')
  }
  if (p.startsWith(rootNorm)) {
    return path.relative(ctx.rootPath, path.join(rootNorm, p)).replace(/\\/g, '/')
  }
  return htmlRelToMdRel(p.replace(/^\.?\//, ''))
}

export interface ParseCompilerLogContext {
  rootPath: string
  buildDir: string
  /**
   * 生成的 .hhc/.hhk 行号 → 源 Markdown 路径。
   * 编译器报的是导航模板的行号，必须回填到 md 文件才跳得准。
   * 键为模板文件名（小写），如 'toc.hhc' / 'index.hhk'。
   */
  navLineMaps?: Record<string, ReadonlyMap<number, string>>
}

function mapNavLine(
  ctx: ParseCompilerLogContext,
  sourcePath: string | undefined,
  line: number | undefined,
): { sourcePath?: string; line?: number } {
  if (!sourcePath || !line || !ctx.navLineMaps) {
    return { sourcePath, line }
  }
  const base = path.basename(sourcePath).toLowerCase()
  const map = ctx.navLineMaps[base]
  if (!map) {
    return { sourcePath, line }
  }
  const mdPath = map.get(line)
  if (!mdPath) {
    return { sourcePath, line }
  }
  return { sourcePath: mdPath, line: undefined }
}

/** 解析 hhc / chmcmd 单行输出，尽量提取源文件与行号。 */
export function parseCompilerLogLine(
  raw: string,
  ctx: ParseCompilerLogContext,
): CompileLogLine {
  const trimmed = raw.trim()
  let level: CompileLogLevel = 'info'
  if (/^error:/i.test(trimmed) || /\bfatal\b/i.test(trimmed)) {
    level = 'error'
  } else if (/^warning:/i.test(trimmed) || /\bwarn/i.test(trimmed)) {
    level = 'warn'
  } else if (/^note:/i.test(trimmed)) {
    level = 'info'
  } else if (/\berror\b/i.test(trimmed)) {
    level = 'error'
  }

  // file.htm(12) : error HHCxxxx: message
  const hhcMatch = trimmed.match(
    /([^\s:()]+\.(?:html?|hhp|hhc|hhk|md))(?:\((\d+)(?:-(\d+))?\))?\s*:\s*(error|warning|warn|fatal)/i,
  )
  if (hhcMatch) {
    const mapped = mapNavLine(
      ctx,
      normalizeLogPath(hhcMatch[1] ?? '', ctx),
      hhcMatch[2] ? Number.parseInt(hhcMatch[2], 10) : undefined,
    )
    return {
      level: /error|fatal/i.test(hhcMatch[4] ?? '') ? 'error' : 'warn',
      message: trimmed,
      sourcePath: mapped.sourcePath,
      line: Number.isFinite(mapped.line) ? mapped.line : undefined,
    }
  }

  // file.htm(12): message  或  file.htm:12: error
  const parenMatch = trimmed.match(
    /([^\s:()]+\.(?:html?|hhp|hhc|hhk|md))\((\d+)\)/i,
  )
  if (parenMatch) {
    const mapped = mapNavLine(
      ctx,
      normalizeLogPath(parenMatch[1] ?? '', ctx),
      Number.parseInt(parenMatch[2] ?? '', 10),
    )
    return {
      level,
      message: trimmed,
      sourcePath: mapped.sourcePath,
      line: Number.isFinite(mapped.line) ? mapped.line : undefined,
    }
  }

  const colonMatch = trimmed.match(
    /([^\s:()]+\.(?:html?|hhp|hhc|hhk|md)):(\d+):/i,
  )
  if (colonMatch) {
    const mapped = mapNavLine(
      ctx,
      normalizeLogPath(colonMatch[1] ?? '', ctx),
      Number.parseInt(colonMatch[2] ?? '', 10),
    )
    return {
      level,
      message: trimmed,
      sourcePath: mapped.sourcePath,
      line: Number.isFinite(mapped.line) ? mapped.line : undefined,
    }
  }

  return { level, message: trimmed }
}
