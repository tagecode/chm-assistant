# RD-07 沙箱与信任边界

> 适用版本：CHM Assistant v0.2.x（Electron 41 / Chromium）
> 目的：说明阅读器如何隔离不可信的 CHM 内容，以及应用外壳的信任边界。

## 1. 信任层级

| 层 | 内容 | 信任度 | 隔离手段 |
| --- | --- | --- | --- |
| 应用外壳 | `dist/index.html` + 打包 JS | 可信 | 构建产物 CSP、`BrowserWindow` sandbox |
| 渲染进程 | React UI | 可信但按最小权限运行 | `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true` |
| 预加载 | `preload.mjs` | 桥接层 | 仅通过 `contextBridge` 暴露白名单方法 |
| 主进程 | `electron/**` | 可信 | IPC sender 校验 |
| CHM 内容 | 用户打开的 `.chm` 解包页面 | **不可信** | `chm:` 自定义协议 + iframe `sandbox` |

## 2. 阅读器 iframe

`src/views/reader-view.tsx` 中的正文 iframe：

```html
<iframe
  sandbox="allow-scripts allow-same-origin allow-popups"
  src="chm://local/<sessionId>/<internalPath>"
/>
```

- `allow-scripts`：CHM 页面自身的脚本（目录跳转、老式 `onload`）需要运行。
- `allow-same-origin`：使 `chm://local/<sessionId>/...` 下的相对链接、锚点、`history.back/forward` 正常工作；**不同 session 之间仍是不同 origin**。
- `allow-popups`：允许页面用 `window.open` 打开外部链接（由主进程 `setWindowOpenHandler`/协议层兜底）。
- 不允许 `allow-top-navigation`：CHM 页面不能把整个应用导航走。
- iframe 的父窗口与 `chm:` 页面不同源，父窗口的 `window.electronAPI` 对页面脚本不可见；页面只能通过 postMessage 与父窗口通信。

## 3. `chm:` 协议

`electron/chm-protocol.ts` 用 `protocol.handle('chm', ...)` 提供内容：

- URL 形如 `chm://local/<sessionId>/<internal-path>#<fragment>`，只解析当前已打开会话内的路径；越界路径直接 404。
- 响应统一带 CSP：

```
default-src 'self' data: blob:;
script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http:;
style-src 'self' 'unsafe-inline' https: http:;
img-src 'self' data: blob: https: http:;
font-src 'self' data: https: http:;
connect-src 'self' https: http:;
```

  旧 CHM（hhc.exe 生成）大量依赖内联脚本与宽松资源加载，因此对**页面内容**保留 `unsafe-inline` / `unsafe-eval` 与 http(s) 引用；该 CSP 只作用于 `chm:` 文档，不影响应用外壳。

- 文本页面按当前会话编码（`resolveSessionEncoding`：会话覆盖 → 按文件记忆 → 全局默认）解码后再输出，避免把 GBK/Big5 字节直接当 UTF-8 交给浏览器。
- 注入两段桥脚本（幂等，按 `id` 去重）：
  - 查找桥：实现 `find` / `find-preview` / `find-clear`，并捕获 Ctrl/Cmd+F、Escape 转发给父窗口。
  - 滚动同步桥：把当前可见锚点回传给父窗口，用于目录高亮。

## 4. 父子通信

- 父 → iframe：`postMessage({ channel: 'chm-assistant-find' | 'chm-assistant-find-preview' | 'chm-assistant-find-clear' | 'chm-assistant-toc-sync' }, '*')`。
- iframe → 父：`chm-assistant-find-hotkey`（Ctrl/Cmd+F、Escape）与 `chm-assistant-scroll-sync`。
- 父窗口监听时校验 `event.source === iframe.contentWindow`，避免其他 frame 伪造消息。
- 消息体只包含字符串/数字，不传递可执行代码。

## 5. 主进程信任边界

- 所有 `ipcMain.handle` 经 `registerHandler` 包装：只接受主窗口 `webContents` 的**主框架**调用，其他 sender 抛 `UNTRUSTED_IPC_SENDER`。
- 预加载只暴露白名单方法（`src/shared/electron.ts` 的 `ElectronApi`），不向页面暴露 `ipcRenderer` 原始对象。
- 项目文件访问统一走 `resolveMdPath`：`path.relative` 判定越界，拒绝 `..`、绝对路径与（已存在时的）符号链接逃逸。
- 外部链接经 `shell:open-external` 白名单校验后才交给系统浏览器。

## 6. 已知限制

1. `chm:` 页面 CSP 仍需 `unsafe-inline`/`unsafe-eval`（兼容旧 CHM），因此恶意 CHM 页面可以在**自己的 iframe 内**执行脚本；它能读取的只有自己会话的页面内容，无法触达 `electronAPI` 或主进程能力。
2. `allow-same-origin` + `allow-scripts` 组合让注入桥脚本可修改页面 DOM（查找高亮即依赖此能力）；这是阅读功能的必要代价。
3. 应用外壳 CSP 不允许 `unsafe-eval`，若未来引入需要 eval 的第三方库需重新评估并向 CSP 增补。
4. 本地文件路径错误信息可能包含绝对路径（仅主进程日志与开发者可见的报错文本），未做脱敏。
5. 未启用 `enableRemoteModule`、未加载任何远程页面；`webSecurity` 保持默认开启。

## 7. 变更检查清单

修改以下内容时需同步更新本文档并跑 `pnpm run test:mvp`：

- `src/views/reader-view.tsx` 的 iframe `sandbox` 属性；
- `electron/chm-protocol.ts` 的响应 CSP 或 URL 解析；
- `electron/main.ts` 的 `webPreferences` / `registerHandler`；
- `electron/project-fs.ts` 的路径校验；
- 注入桥的 postMessage channel 常量（`src/shared/find.ts` 等）。
