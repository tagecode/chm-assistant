/**
 * 阅读器页内查找的 postMessage 通道定义。
 *
 * 两端共用：`electron/chm-find-bridge.ts` 注入到 CHM 页面里的脚本，
 * 以及 `src/views/reader-view.tsx` 的父窗口消息处理。
 */

/** 注入脚本在 iframe 内收到 Ctrl/Cmd+F、Escape 时上报给父窗口。 */
export const FIND_HOTKEY_CHANNEL = 'chm-assistant-find-hotkey'

export type FindHotkeyKind = 'open' | 'close'

export interface FindHotkeyMessage {
  channel: typeof FIND_HOTKEY_CHANNEL
  kind: FindHotkeyKind
}

/** 页内查找选项：区分大小写 / 全词匹配（由查找栏传入注入脚本）。 */
export interface FindOptions {
  caseSensitive: boolean
  wholeWord: boolean
}

/** 把选项压成可比较的键，供注入脚本判断是否需要重算命中。 */
export function findOptionsKey(options: FindOptions | undefined): string {
  if (!options) return '00'
  return `${options.caseSensitive ? '1' : '0'}${options.wholeWord ? '1' : '0'}`
}
