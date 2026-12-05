/**
 * IPC 入参校验：只做「形状 + 长度 + 路径安全」的白名单检查，业务合法性仍由
 * 各自的 service 负责。目的是让被注入的渲染层内容无法把任意字符串/超大负载
 * 送进主进程，也无法用会话 ID、相对路径之类的参数探测本机文件。
 */

import type { ChmProjectConfig, ProjectTocNode, TocMovePlacement } from '../src/shared/project'

export const IPC_LIMITS = {
  path: 4096,
  content: 5_000_000,
  query: 200,
  sessionId: 128,
  title: 300,
  id: 200,
  text: 1000,
  array: 5000,
  tocNodes: 5000,
  tocDepth: 16,
  placement: 64,
} as const

const THEME_MODES = new Set(['system', 'light', 'dark'])
const LOCALE_MODES = new Set(['system', 'zh-Hans', 'zh-Hant', 'en'])
const COMPILE_RESULT_SCAN = 200

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isBoundedString(value: unknown, max: number, min = 0): value is string {
  return (
    typeof value === 'string' &&
    value.length >= min &&
    value.length <= max &&
    !value.includes('\u0000')
  )
}

export function isBoundedStringArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxItems &&
    value.every((item) => isBoundedString(item, maxLength))
  )
}

/** 绝对路径：Windows 盘符/UNC 或 POSIX 根路径。 */
export function isAbsoluteFilePath(value: unknown): value is string {
  if (!isBoundedString(value, IPC_LIMITS.path, 3)) {
    return false
  }
  return (
    /^[A-Za-z]:[\\/]/.test(value) ||
    /^\\\\[^\\]+\\[^\\]+/.test(value) ||
    value.startsWith('/')
  )
}

/** 项目内相对路径：禁止绝对路径、盘符、`..` 段。 */
export function isSafeRelativePath(value: unknown): value is string {
  if (!isBoundedString(value, IPC_LIMITS.path, 1)) {
    return false
  }
  const normalized = value.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    return false
  }
  return normalized.split('/').every((seg) => seg !== '..' && !seg.includes('\u0000'))
}

/** CHM 内部路径（形如 `/docs/a.html`）：只拦 `..` 与空字节。 */
export function isChmInternalPath(value: unknown): value is string {
  if (!isBoundedString(value, IPC_LIMITS.path, 1)) {
    return false
  }
  if (value.includes('\u0000')) {
    return false
  }
  return !value.split('/').some((seg) => seg === '..')
}

/** 原生插件给出的会话 ID：GUID/十六进制一类，宽松限制字符集与长度。 */
export function isSessionId(value: unknown): value is string {
  return (
    isBoundedString(value, IPC_LIMITS.sessionId, 8) &&
    /^[A-Za-z0-9_-]+$/.test(value)
  )
}

/** 只允许 http/https/mailto，避免被注入内容拿去打开本地协议。 */
export function isSafeExternalUrl(value: unknown): value is string {
  if (!isBoundedString(value, IPC_LIMITS.path, 1)) {
    return false
  }
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:'
  } catch {
    return false
  }
}

export function isThemeMode(value: unknown): boolean {
  return typeof value === 'string' && THEME_MODES.has(value)
}

export function isLocaleMode(value: unknown): boolean {
  return typeof value === 'string' && LOCALE_MODES.has(value)
}

function isTocNode(value: unknown, depth: number, budget: { count: number }): boolean {
  if (depth > IPC_LIMITS.tocDepth || !isPlainObject(value)) {
    return false
  }
  if (++budget.count > IPC_LIMITS.tocNodes) {
    return false
  }
  if (!isBoundedString(value.id, IPC_LIMITS.id, 1)) {
    return false
  }
  if (!isBoundedString(value.title, IPC_LIMITS.title)) {
    return false
  }
  if (value.mdPath !== undefined && !isSafeRelativePath(value.mdPath)) {
    return false
  }
  if (value.dirPath !== undefined && !isSafeRelativePath(value.dirPath)) {
    return false
  }
  if (value.children !== undefined) {
    if (!Array.isArray(value.children)) {
      return false
    }
    for (const child of value.children) {
      if (!isTocNode(child, depth + 1, budget)) {
        return false
      }
    }
  }
  return true
}

export function isValidToc(value: unknown): value is ProjectTocNode[] {
  if (!Array.isArray(value) || value.length > IPC_LIMITS.array) {
    return false
  }
  const budget = { count: 0 }
  return value.every((node) => isTocNode(node, 0, budget))
}

export function isValidProjectConfig(value: unknown): value is ChmProjectConfig {
  if (!isPlainObject(value)) {
    return false
  }
  if (value.version !== 1) {
    return false
  }
  if (!isBoundedString(value.title, IPC_LIMITS.title)) {
    return false
  }
  if (!isBoundedString(value.language, 32, 1)) {
    return false
  }
  if (value.charset !== 'utf-8') {
    return false
  }
  if (!isSafeRelativePath(value.defaultPage)) {
    return false
  }
  if (!isBoundedString(value.createdAt, 64)) {
    return false
  }
  if (value.updatedAt !== undefined && !isBoundedString(value.updatedAt, 64)) {
    return false
  }
  if (value.author !== undefined && !isBoundedString(value.author, IPC_LIMITS.text)) {
    return false
  }
  if (value.docsDir !== undefined && !isSafeRelativePath(value.docsDir)) {
    return false
  }
  if (value.assetsDir !== undefined && !isSafeRelativePath(value.assetsDir)) {
    return false
  }
  if (!isValidToc(value.toc)) {
    return false
  }
  if (value.window !== undefined && !isPlainObject(value.window)) {
    return false
  }
  if (value.compile !== undefined && !isPlainObject(value.compile)) {
    return false
  }
  return true
}

export function isValidMovePlacement(value: unknown): value is TocMovePlacement {
  if (!isPlainObject(value)) {
    return false
  }
  if (value.kind === 'before' || value.kind === 'after') {
    return isBoundedString(value.targetId, IPC_LIMITS.id, 1)
  }
  if (value.kind === 'inside') {
    return isBoundedString(value.parentId, IPC_LIMITS.id, 1)
  }
  return false
}

/** 工作区会话：只做浅校验 + 体积上限，具体字段由渲染层自身恢复。 */
export function isValidWorkspaceSession(value: unknown): boolean {
  if (value === null) {
    return true
  }
  if (!isPlainObject(value)) {
    return false
  }
  const tabs = value.tabs
  if (tabs !== undefined) {
    if (!Array.isArray(tabs) || tabs.length > 200) {
      return false
    }
  }
  try {
    return JSON.stringify(value).length <= 1_000_000
  } catch {
    return false
  }
}

/** 导入资源的源路径数组：数量与单项长度受限。 */
export function isValidSourcePaths(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= COMPILE_RESULT_SCAN &&
    value.every((item) => isAbsoluteFilePath(item))
  )
}
