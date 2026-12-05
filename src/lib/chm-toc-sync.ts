import type { ChmTocItem } from '@/shared/electron'

/** 目录滚动同步消息通道（与 electron/chm-toc-sync.ts bridge 对应）。 */

export const TOC_SYNC_ANCHORS_CHANNEL = 'chm-assistant-toc-anchors'
export const TOC_SYNC_ACTIVE_CHANNEL = 'chm-assistant-toc-active'
export const SCROLL_RESTORE_CHANNEL = 'chm-assistant-scroll-restore'
export const PAGE_SCROLL_CHANNEL = 'chm-assistant-page-scroll'
export const READER_KEY_CHANNEL = 'chm-assistant-reader-key'

/** 解析 iframe 转发的翻页按键。 */
export function parseReaderKey(data: unknown): { key: string } | null {
  if (!data || typeof data !== 'object') return null
  const payload = data as { channel?: unknown; key?: unknown }
  if (payload.channel !== READER_KEY_CHANNEL || typeof payload.key !== 'string') return null
  return { key: payload.key }
}

/** 让 iframe 内容按视口滚动（阅读器空格翻页）。 */
export function sendPageScroll(iframe: HTMLIFrameElement | null, dy: number): void {
  const win = iframe?.contentWindow
  if (!win) return
  win.postMessage({ channel: PAGE_SCROLL_CHANNEL, dy }, '*')
}

/** 下发当前页面的目录锚点列表给 iframe（RD-06 滚动同步）。 */
export function sendTocSyncAnchors(
  iframe: HTMLIFrameElement | null,
  anchorIds: string[],
): void {
  const win = iframe?.contentWindow
  if (!win) return
  win.postMessage({ channel: TOC_SYNC_ANCHORS_CHANNEL, anchorIds }, '*')
}

/** 从目录树中收集「当前页面」可导航到的锚点 id（含 fragment 的目录项，去重保序）。 */
export function collectPageAnchors(
  toc: ChmTocItem[],
  currentPath: string,
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const walk = (nodes: ChmTocItem[]) => {
    for (const n of nodes) {
      if (n.path && n.path === currentPath && n.fragment) {
        if (!seen.has(n.fragment)) {
          seen.add(n.fragment)
          out.push(n.fragment)
        }
      }
      if (n.children?.length) {
        walk(n.children)
      }
    }
  }
  walk(toc)
  return out
}

/** 通知 iframe 恢复到给定滚动比例（0–1），用于重新打开标签时恢复阅读位置。 */
export function sendScrollRestore(iframe: HTMLIFrameElement | null, ratio: number): void {
  const win = iframe?.contentWindow
  if (!win) return
  win.postMessage({ channel: SCROLL_RESTORE_CHANNEL, ratio }, '*')
}

/** 判断 isTocActive 消息（来自 iframe bridge），返回激活锚点与滚动比例。 */
export function parseTocSyncActive(
  data: unknown,
): { anchor: string | null; scrollRatio: number | null } | null {
  if (!data || typeof data !== 'object') return null
  const d = data as { channel?: unknown; anchor?: unknown; scrollRatio?: unknown }
  if (d.channel !== TOC_SYNC_ACTIVE_CHANNEL) return null
  const anchor = typeof d.anchor === 'string' ? d.anchor : null
  const scrollRatio =
    typeof d.scrollRatio === 'number' && Number.isFinite(d.scrollRatio)
      ? Math.max(0, Math.min(1, d.scrollRatio))
      : null
  return { anchor, scrollRatio }
}
