# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 新增

- **CHM 转 Markdown 项目**：首页「从 CHM 导入项目」、应用菜单「文件 → 从 CHM 导入项目…」与命令面板均可触发；把 CHM 的 HTML 页面、HHC 目录树和引用图片转换为可编辑的 Markdown 创作项目（`chm-assistant.chmproj`），支持 GBK/UTF-8 自动检测、目录层级保留、资源下载到 `assets/`、导入后可直接编译。
- 新增 `project:import-chm` IPC 与 `importChmToMarkdownProject` 桥接方法，返回值含 `pages/assets/warnings`。
- 新增 HTML→Markdown 转换库（`src/lib/html-to-markdown.ts`，无 Electron 依赖、可单测）。

## [0.3.0] - 2026-12-05

以「交互体验深度优化」为主的版本，覆盖评审文档 [docs/interaction-review.md](./docs/interaction-review.md) 的 P0 / P1 与大部分 P2 项。

### 新增

- **命令面板**：`Cmd/Ctrl+K` 搜索并执行命令、切换标签、打开最近记录。
- **Toast 通道**：保存、复制、清空最近记录（可撤销）、同步目录、导入资源、编译完成等操作有反馈；最近记录清空支持撤销。
- **标签页增强**：未保存圆点、中键关闭、右键菜单（关闭/其他/右侧/全部/复制路径/在文件管理器中显示）、标签溢出菜单、`Cmd/Ctrl+Shift+T` 重开、`Cmd/Ctrl+1..9` 切换、`Ctrl/Cmd+Tab` 循环。
- **快捷键**：`Cmd/Ctrl+S` 保存、`Cmd/Ctrl+Enter` 编译、`Cmd/Ctrl+/` 快捷键帮助、`Cmd/Ctrl+G` 与 `Shift+Cmd/Ctrl+G` 查找上一个/下一个。
- **阅读器优先**：工具栏自动收起（悬停展开，可固定）、侧栏默认折叠并可拖拽宽度、目录过滤、`Space/Shift+Space` 与 `[`/`]`/`PageUp`/`PageDown` 翻页、打开中可取消、阅读位置（滚动比例）按 CHM 记忆、页面外观（自动/浅色/反色）按文件记忆。
- **深色页面**：反色改为页面内实现并保留图片原色；大面积白底图片按亮度分级在深色页面中变暗。
- **创作页**：预览与编辑器双向滚动同步、编辑器骨架屏自动加载、编译日志停靠底部并可调高度、错误/警告计数与一键复制、项目属性右抽屉并分组、删除页面移入 `.chm-trash/` 可撤销、文件树键盘移动（`Alt+↑/↓/←/→`）、`F2` 重命名、树过滤。
- **首页**：去掉装饰性 hero 与重复入口，最近记录行内支持复制路径/在文件管理器中显示/移除（新增 `recent:remove` IPC），空态引导；支持把创作项目目录拖入窗口；新建项目先命名再选位置。
- **设置**：左侧分节导航 + 页内搜索，随滚动高亮。

### 变更

- **品牌色**：界面 token 由冷板岩蓝改为与图标同族的暖色（墨棕主色、沙金强调），深色主题中性色改为暖石墨；图标保持原始插画，仅将白底转透明。
- 编辑器工具条按主次分层：保存/编译为主操作，其余为 ghost 图标。
- 项目属性抽屉替代模态框；设置/关于浮层关闭后焦点返回触发按钮。

### 修复

- 窗口关闭无守卫导致未保存草稿丢失：`Cmd/Ctrl+W` 改为关闭标签，关窗/退出前汇总未保存标签并确认（保存全部 / 不保存 / 取消）。
- 打开对话框（命令面板、退出确认等）在脏状态下触发 React 无限更新（`Maximum update depth exceeded`）。
- 项目树「移动到兄弟之后」插入位置错误（拖拽排序同样受影响）。
- 删除页面会污染渲染端项目配置副本。

### 验证

- 单元测试 94、集成测试 8、E2E 9 通过；`test:mvp` 33 通过 / 0 失败 / 1 人工跳过（macOS x64）。
- `dist:mac` 产出未签名 DMG/ZIP 与 `latest-mac.yml`（0.3.0），DMG 可挂载，打包应用元数据版本为 0.3.0。
- `test:mvp` 的目录滚动同步用例改为轮询等待桥接回报，修复 Linux CI 上的时序偶发失败。

## 更早版本

0.2.0 及之前见 [Releases](https://github.com/tagecode/chm-assistant/releases)。
