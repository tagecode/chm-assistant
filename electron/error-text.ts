/**
 * 把主进程异常转成可安全回显给渲染层的文案：
 * - Node 的 fs 错误码映射为固定中文；
 * - 去掉本机绝对路径（Windows 盘符路径、POSIX 绝对路径）；
 * - 其余可读信息原样保留，避免吞掉有用提示。
 */

const NODE_CODE_TEXT: Record<string, string> = {
  ENOENT: '文件或目录不存在',
  EACCES: '没有权限访问该文件',
  EPERM: '没有权限执行该操作',
  EISDIR: '目标是一个目录，不能按文件读取',
  ENOTDIR: '路径中包含非目录项',
  ENOSPC: '磁盘空间不足',
  EMFILE: '同时打开的文件过多',
  EBUSY: '文件正被其他程序占用',
  EXDEV: '不能跨磁盘移动文件',
}

const WINDOWS_ABS_PATH = /[A-Za-z]:\\[^\s'",;]+/g
const POSIX_ABS_PATH = /(^|\s)\/(?:[\w.@+-]+\/)+[\w.@+-]*/g

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string') {
      return code
    }
  }
  return ''
}

export function toUserMessage(error: unknown, fallback = '操作失败'): string {
  const code = errorCode(error)
  if (code && NODE_CODE_TEXT[code]) {
    return NODE_CODE_TEXT[code]
  }
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  const stripped = raw
    .replace(WINDOWS_ABS_PATH, '<路径>')
    .replace(POSIX_ABS_PATH, '$1<路径>')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!stripped) {
    return fallback
  }
  if (/^(?:Error:\s*)?<?路径>?$/i.test(stripped)) {
    return fallback
  }
  if (
    /(?:No such file or directory|Permission denied|operation not permitted)/i.test(
      stripped,
    ) &&
    stripped.length < 120
  ) {
    return fallback
  }
  return stripped
}
