import type { ChmTocItem, ReaderSidePanel, ReaderWidthMode } from '@/shared/electron'

export type { ReaderSidePanel, ReaderWidthMode }

export type ReaderUiState = {
  currentPath: string
  currentFragment?: string
  sidePanel: ReaderSidePanel
  zoomPercent: number
  widthMode: ReaderWidthMode
  /** 当前页的滚动位置（0–1 比例），用于重新打开标签时恢复阅读位置。 */
  scrollRatio?: number
}

export type WorkspaceTab =
  | {
      id: string
      kind: 'reader'
      title: string
      path: string
      chmTitle?: string
      sessionId: string
      entryInternalPath: string
      entryFragment?: string
      toc: ChmTocItem[]
      index: ChmTocItem[]
      /** 运行时 UI 状态（同步到会话持久化） */
      readerUi?: ReaderUiState
    }
  | {
      id: string
      kind: 'project'
      title: string
      path: string
    }
