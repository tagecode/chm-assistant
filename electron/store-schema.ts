import type {
  AppSettings,
  ReaderPageTheme,
  RecentEntry,
  ThemeMode,
  WorkspaceSession,
} from '../src/shared/electron'
import { RECENT_MAX_COUNT_DEFAULT } from '../src/shared/recent'

export interface PersistedState extends AppSettings {
  recent: RecentEntry[]
  workspace: WorkspaceSession | null
  /** 按 CHM 文件记忆的正文编码（键为小写绝对路径） */
  readerEncodingByFile: Record<string, string>
  /** 按 CHM 文件记忆的「反色阅读」开关（键为小写绝对路径，仅记录开启过的文件） */
  readerInvertByFile: Record<string, boolean>
}

export const storeDefaults: PersistedState = {
  theme: 'system' as ThemeMode,
  locale: 'system',
  readerEncoding: 'auto',
  readerPageTheme: 'auto' as ReaderPageTheme,
  readerEncodingByFile: {},
  readerInvertByFile: {},
  /** 空字符串表示自动检测（Unix 优先内置 chmcmd） */
  chmCompilerPath: '',
  /** 编译中转根目录（空为系统默认）；须为纯 ASCII 路径 */
  compileTempDir: '',
  recentMaxCount: RECENT_MAX_COUNT_DEFAULT,
  recent: [],
  workspace: null,
}
