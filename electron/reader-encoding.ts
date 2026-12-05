import path from 'node:path'

/** 阅读器正文可选编码：「自动」优先按 HTML meta / 字节探测，其余为显式覆盖。 */
export const CHM_ENCODING_PREFS = ['auto', 'utf-8', 'gb18030', 'cp950'] as const

export type ChmEncodingPref = (typeof CHM_ENCODING_PREFS)[number]

export function isChmEncodingPref(value: unknown): value is ChmEncodingPref {
  return typeof value === 'string' && (CHM_ENCODING_PREFS as readonly string[]).includes(value)
}

/** 按文件记忆编码时使用的稳定键（Windows 大小写不敏感）。 */
export function chmEncodingKey(filePath: string): string {
  return path.resolve(filePath).toLowerCase()
}

export function resolveStoredChmEncoding(
  map: Record<string, string> | undefined,
  filePath: string,
): ChmEncodingPref | undefined {
  if (!map) {
    return undefined
  }
  const value = map[chmEncodingKey(filePath)]
  return isChmEncodingPref(value) ? value : undefined
}

/** 写回「按文件记忆」的映射；选择「自动」时清除该文件的记忆。 */
export function withStoredChmEncoding(
  map: Record<string, string> | undefined,
  filePath: string,
  pref: ChmEncodingPref,
): Record<string, string> {
  const next = { ...(map ?? {}) }
  const key = chmEncodingKey(filePath)
  if (pref === 'auto') {
    delete next[key]
  } else {
    next[key] = pref
  }
  return next
}

/** 会话内有效编码：会话覆盖 → 按文件记忆 → 全局默认。 */
export function resolveEffectiveChmEncoding(
  opts: {
    sessionOverride?: string
    stored?: Record<string, string>
    filePath?: string
  },
  globalDefault: string,
): ChmEncodingPref {
  if (isChmEncodingPref(opts.sessionOverride)) {
    return opts.sessionOverride
  }
  if (opts.filePath) {
    const stored = resolveStoredChmEncoding(opts.stored, opts.filePath)
    if (stored) {
      return stored
    }
  }
  return isChmEncodingPref(globalDefault) ? globalDefault : 'auto'
}
