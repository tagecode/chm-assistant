import path from 'node:path'

/**
 * 反色阅读是按文件记住的显示偏好：默认关闭，打开深色主题时用户可手动开启，
 * 用 CSS 滤镜把白底黑字的 CHM 页面反成深底浅字，不修改页面本身。
 */

/** 按文件记忆反色阅读时使用的稳定键（Windows 大小写不敏感）。 */
export function chmInvertKey(filePath: string): string {
  return path.resolve(filePath).toLowerCase()
}

export function resolveStoredChmInvert(
  map: Record<string, boolean> | undefined,
  filePath: string,
): boolean {
  return map?.[chmInvertKey(filePath)] === true
}

/** 写回「按文件记忆」的反色开关；关闭时直接移除该文件的记录。 */
export function withStoredChmInvert(
  map: Record<string, boolean> | undefined,
  filePath: string,
  enabled: boolean,
): Record<string, boolean> {
  const next = { ...(map ?? {}) }
  const key = chmInvertKey(filePath)
  if (enabled) {
    next[key] = true
  } else {
    delete next[key]
  }
  return next
}

/** 会话内有效开关：会话覆盖 → 按文件记忆 → 默认关闭。 */
export function resolveEffectiveChmInvert(opts: {
  sessionOverride?: boolean
  stored?: Record<string, boolean>
  filePath?: string
}): boolean {
  if (typeof opts.sessionOverride === 'boolean') {
    return opts.sessionOverride
  }
  if (opts.filePath) {
    return resolveStoredChmInvert(opts.stored, opts.filePath)
  }
  return false
}
