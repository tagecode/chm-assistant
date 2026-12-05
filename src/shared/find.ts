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
