# CHM 助手

> 一款跨平台 CHM 文件阅读、使用 Markdown 进行创作与一键编译成 CHM 文件的桌面应用

[CI](https://github.com/tagecode/chm-assistant/actions/workflows/ci.yml)
[License: MIT](LICENSE)
[Release](https://github.com/tagecode/chm-assistant/releases)
[Electron](https://www.electronjs.org/)
[pnpm](https://pnpm.io/)

[English](README.en.md) · [安装](#安装) · [功能](#功能) · [开发](#开发) · [文档](#文档) · [贡献](#贡献) · [许可](#许可)

---

## 简介

**CHM 助手**将 CHM 阅读与 Markdown 创作整合在同一款桌面应用中：打开 `.chm` 文件阅读，用 Markdown 维护帮助项目，一键编译并在内置阅读器中预览成品。

当前最新版本 **v0.3.0**：以交互体验重构为主（命令面板、完整快捷键、沉浸式阅读器、可撤销删除、暖色品牌），功能范围见 [docs/feature.md](docs/feature.md)，变更记录见 [CHANGELOG.md](CHANGELOG.md)。

### 界面一览

应用采用无边框自绘窗口（macOS 为 `hiddenInset` 原生红绿灯，Windows/Linux 为自绘最小化/最大化/关闭），外壳、浮层、下拉与复选框全部自绘，浅色 / 深色 / 护眼主题一致：

| 首页（浅色） | 阅读器（深色 + 反色阅读） |
| --- | --- |
| ![首页浅色](docs/screenshots/ui-home-light.png) | ![反色阅读](docs/screenshots/ui-reader-invert.png) |

| 编码切换（自绘下拉） | 创作页（按需加载 Monaco） |
| --- | --- |
| ![编码下拉](docs/screenshots/ui-encoding-select-light.png) | ![创作页](docs/screenshots/ui-composer-light-editor.png) |

---

## 功能

- **CHM 阅读** — 目录 / 索引导航、前进后退、全文搜索、页内查找、GBK / UTF-8 编码、多主题；工具栏默认收起、侧栏默认折叠，悬停或聚焦即展开，也可用图钉固定
- **Markdown 创作** — Monaco 编辑器、项目树、资源管理、实时预览、编译日志行号跳转
- **CHM 转 Markdown** — 首页「从 CHM 导入项目」选择 `.chm` 与空目录，将页面、目录树与引用资源转换为可编辑的 Markdown 创作项目（可用菜单或命令面板触发）
- **一键编译** — 生成 `.hhp` / `.hhc` / `.hhk`，调用平台编译器产出 `.chm`，编译完成后在内置阅读器中打开
- **跨平台** — macOS、Windows、Linux 统一体验；安装包内置 `chmcmd`，一般无需额外配置编译器

### 键盘快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Cmd/Ctrl + K` | 命令面板：打开 CHM / 项目、新建、保存、编译、查找、切换标签 |
| `Cmd/Ctrl + S` | 保存当前创作页面 |
| `Cmd/Ctrl + W` | 关闭当前标签（有未保存修改时先确认） |
| `Cmd/Ctrl + Shift + T` | 重新打开关闭的标签 |
| `Cmd/Ctrl + Shift + W` | 关闭窗口（有未保存修改时先确认） |
| `Cmd/Ctrl + 1…9` | 切换到第 N 个标签（`9` 为最后一个） |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 循环切换标签 |
| `Cmd/Ctrl + F` | 阅读器页内查找（显示命中数） |
| `Cmd/Ctrl + G` / `Shift + Cmd/Ctrl + G` | 页内查找下一个 / 上一个 |
| `Space` / `Shift + Space` | 阅读器向下 / 向上翻一屏 |
| `[` / `]`、`PageUp` / `PageDown` | 阅读器上一页 / 下一页 |
| `Cmd/Ctrl + 0` / `=` / `-` | 阅读器缩放重置 / 放大 / 缩小 |
| `Cmd/Ctrl + Enter` | 编译当前创作项目 |
| `Cmd/Ctrl + /` | 快捷键帮助 |
| `Alt + ↑/↓` | 项目树中上移/下移当前节点（也可拖拽） |
| `Alt + →` / `Alt + ←` | 项目树中移入前一个文件夹 / 移出到父节点之后 |
| `Cmd/Ctrl + ,` | 打开设置 |

关闭窗口或退出应用时，如果存在未保存的创作页面会先弹出确认，避免误丢草稿。

技术栈：[Electron](https://www.electronjs.org/) · [React](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Vite](https://vite.dev/) · [Tailwind CSS](https://tailwindcss.com/) · [shadcn/ui](https://ui.shadcn.com/)

CHM 解析基于 [CHMLib](https://github.com/jedwing/CHMLib)（LGPL-2.1），通过 Node 原生模块（N-API）封装。

---

## 平台支持


| 平台      | 架构        | 安装包格式             |
| ------- | --------- | ----------------- |
| macOS   | arm64、x64 | `.dmg`、`.zip`     |
| Windows | x64       | NSIS 安装包 (`.exe`) |
| Linux   | x64、arm64 | AppImage、`.deb`   |


---

## 安装

从 [GitHub Releases](https://github.com/tagecode/chm-assistant/releases/latest) 下载最新版本（当前 **v0.3.0**）：

| 平台 | 架构 | 文件 |
| --- | --- | --- |
| macOS | Apple Silicon | `CHM-Assistant-v0.3.0-mac-arm64.dmg`（或 `.zip`） |
| macOS | Intel | `CHM-Assistant-v0.3.0-mac-x64.dmg`（或 `.zip`） |
| Windows | x64 | `CHM-Assistant-v0.3.0-win-x64.exe`（安装版）/ `CHM-Assistant-v0.3.0-win-x64-portable.exe`（绿色版） |
| Linux | x64 | `CHM-Assistant-v0.3.0-linux-x86_64.AppImage` / `CHM-Assistant-v0.3.0-linux-amd64.deb` |
| Linux | arm64 | `CHM-Assistant-v0.3.0-linux-arm64.AppImage` / `CHM-Assistant-v0.3.0-linux-arm64.deb` |

产物命名：`CHM-Assistant-v{version}-{os}-{arch}.{ext}`，例如 `CHM-Assistant-v0.3.0-win-x64.exe`。

### 快速上手

1. 安装并启动 CHM 助手
2. **阅读 CHM** — 首页选择「打开 CHM 文件」，或直接拖拽 `.chm` 到窗口
3. **创作与编译** — 新建或打开创作项目，编写 Markdown 后点击编译；成品会在内置阅读器中打开

> ⚠️ 本项目是个人开源项目，安装包**不做代码签名与 Apple 公证**。系统可能提示“未知开发者”，升级也以手动下载为主；首次打开、自动更新限制与升级方式见 [docs/UNSIGNED_BUILD.md](docs/UNSIGNED_BUILD.md)。

> **说明**
>
> - 仅阅读 CHM **不需要**安装任何编译器
> - 创作模块编译 CHM 时，官方安装包已内置 `chmcmd`；Windows 用户也可在设置中指定 `hhc.exe`（HTML Help Workshop）
> - macOS 安装步骤见 [docs/mac-install.md](docs/mac-install.md)

编译器详情：[docs/compiler-setup.md](docs/compiler-setup.md)

---

## 开发

### 环境要求


| 依赖      | 版本 / 说明                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------ |
| Node.js | **24**（与 CI 一致）                                                                                  |
| pnpm    | **9**                                                                                            |
| 原生构建工具  | macOS：Xcode CLT · Windows：VS Build Tools（C++） · Linux：见 `scripts/ci-install-linux-build-deps.sh` |


### 本地运行

```bash
git clone https://github.com/tagecode/chm-assistant.git
cd chm-assistant
pnpm install
pnpm run native:rebuild   # 首次克隆或 native 代码变更后
pnpm run dev
```

### 常用命令


| 命令                    | 说明                        |
| --------------------- | ------------------------- |
| `pnpm run build`      | 类型检查 + 前端 / 主进程构建         |
| `pnpm run lint`       | ESLint                    |
| `pnpm run test:mvp`   | 构建 + 静态检查 + Electron 原生冒烟 |
| `pnpm run dist:mac`   | 打包 macOS 安装包              |
| `pnpm run dist:win`   | 打包 Windows 安装包            |
| `pnpm run dist:linux` | 打包 Linux 安装包              |


打包前会自动执行 `compilers:stage` 将 `chmcmd` 打入安装包。CI 与发版流程见 [docs/ci.md](docs/ci.md)。

发版：更新 `package.json` 中的 `version`，推送同名标签（如 `v0.1.0`）触发 Release 构建。

---

## 文档


| 文档                                                                   | 说明                   |
| -------------------------------------------------------------------- | -------------------- |
| [docs/prd.md](docs/prd.md)                                           | 产品需求（PRD）            |
| [docs/feature.md](docs/feature.md)                                   | 功能规划                 |
| [docs/mvp.md](docs/mvp.md)                                           | MVP 任务清单             |
| [docs/mac-install.md](docs/mac-install.md)                           | macOS 安装与 Gatekeeper 放行 |
| [docs/UNSIGNED_BUILD.md](docs/UNSIGNED_BUILD.md)                     | 未签名构建与升级             |
| [docs/compiler-setup.md](docs/compiler-setup.md)                     | CHM 编译器安装与许可         |
| [docs/ci.md](docs/ci.md)                                             | GitHub Actions 打包与发版 |
| [docs/mvp-acceptance-checklist.md](docs/mvp-acceptance-checklist.md) | MVP 验收清单             |
| [public/NOTICES.md](public/NOTICES.md)                               | 第三方组件许可              |


---

## 贡献

欢迎通过 [Issue](https://github.com/tagecode/chm-assistant/issues) 反馈问题或讨论功能，通过 Pull Request 提交改进。

1. Fork 本仓库，从 `main` 创建分支
2. 本地运行 `pnpm run lint` 与 `pnpm run test:mvp`
3. 提交 PR 并说明变更内容与测试情况

较大改动请先开 Issue 对齐范围。

---

## 许可


| 组件                                          | 许可                                         |
| ------------------------------------------- | ------------------------------------------ |
| 本仓库应用代码                                     | [MIT](LICENSE) · Copyright © 2026 TageCode |
| [CHMLib](https://github.com/jedwing/CHMLib) | LGPL-2.1                                   |
| 安装包内置 `chmcmd`                              | GPL-2                                      |


完整第三方许可说明见 [public/NOTICES.md](public/NOTICES.md)。