# MVP §7 人工验收签核表

对应 [mvp.md](./mvp.md) §7、[mvp-acceptance-checklist.md](./mvp-acceptance-checklist.md)。

**用法**：先运行 `pnpm run test:mvp`，再逐项人工勾选；全部 P0 项通过后，在文末签核。

---

## 自动化基线（须先通过）

| 命令 | 预期 | ✓ | 执行人 | 日期 |
|------|------|---|--------|------|
| `pnpm run test:mvp` | 0 失败；跳过项见报告说明 | ✓ | （自动化） | 2026-12-05 |
| 报告路径 | `test-results/mvp-acceptance-report.md` 已生成 | ✓ | （自动化） | 2026-12-05 |

**最近一次自动化摘要**（填写 `test:mvp` 输出或报告中的通过/失败/跳过数）：

```
通过: 33  失败: 0  跳过: 1  平台: win32-x64
```

> 唯一跳过项为人工项：超大 CHM（7.4.large，未设置 `CHM_ASSISTANT_LARGE_SAMPLE`）。GBK 样例（7.1）已入库 `test/fixtures/gbk/sample.chm`：打开、目录非空、正文中文、全文搜索「的」（5 条）、页内关键词「页内查找」（`/docs/search.html`）均自动通过。目录滚动同步回报锚点 `b`。7.5 安装包检查已改为「当前版本产物 + `latest.yml` 版本一致」，v0.2.0 NSIS/portable 已产出并实测启动。2026-12-05 完成 P1/P2 后新增 4 项静态检查（路径/IPC 防护、编码记忆、编译流式、外壳 CSP+sandbox），收尾 §1.5/§1.7/§6.2 后又补 2 项（错误脱敏、编辑器按需加载），并新增 1 项 IPC 入参白名单检查（`static.ipc.validation`），2026-12-05 又修复纯 ASCII 页面乱码并新增 `static.decode.ascii-safe`，界面重绘后补 `static.shell.frameless`，原生控件重绘后补 `static.ui.controls`，反色阅读后补 `static.reader.invert`，总计 34 项（33 通过 / 1 人工跳过）。下面各表的 ☐ 仍是界面与安装包的人工项，本次没有代替勾选。

## 2026-12-05 UI / 端到端复检记录（自动化 + 打包态 CDP）

复检对象：`docs/mvp.md` 中仍标 🟡 的项。证据来自 `pnpm run test:mvp`（30/0/1）、单元/集成/e2e 与对 `release/win-unpacked/CHM Assistant.exe` 的 CDP 实测。

| 项 | 复检方式 | 结果 |
|----|----------|------|
| §1.5 错误脱敏 | CDP 调 `readProjectMarkdown(root, '../escape.md')` / `readProjectMarkdown(root, 'docs/__nope__.md')` | 分别返回 `参数无效`、`文件不存在`；**不含绝对路径** ✓ |
| §1.5 IPC 入参白名单 | CDP 调 `getChmSessionEncoding('bad-session')`、`searchChmSession('bad-session','q')`、`openChmSession('relative/path.chm')`；`project:*` 非绝对 rootPath | 返回 `auto`、`[]`、`FS_INVALID`；非法负载被拒 ✓（`tests/unit/ipc-validate.test.ts` 9 组） |
| §1.7 Monaco 按需加载 | `static.composer.editor-lazy` + 代码路径（`editorReadyPath` 骨架屏 → 自动挂载） | 通过静态检查；2026-12-05 交互优化后改为骨架屏自动加载 |
| §2.5 i18n 缺 key | `tests/unit/ui-i18n.test.ts` 新增「falls back to the key」用例 | 三语均回退为 key 且不崩溃 ✓ |
| §3.4 侧栏面板 | 代码路径：目录/索引/搜索均渲染，书签为占位；`SidePanelTabs` 切换 | 结构存在；界面观感待人工 ☐ |
| §7.5 安装包启动 | `release/win-unpacked/CHM Assistant.exe --remote-debugging-port=9337` + CDP | 页面加载成功、CSP meta 生效、preload API 可用 ✓；安装器安装流程仍待人工 ☐ |
| 设置文件损坏恢复 | 把 `%APPDATA%\chm-assistant\chm-assistant.json` 写成非法 JSON 后启动 | 损坏文件改名 `*.corrupt-<时间戳>` 备份，应用以默认值正常启动 ✓ |

## 2026-12-05 macOS（darwin-x64）完整回归记录

| 检查 | 命令 | 结果 |
|------|------|------|
| 类型检查 / Lint | `pnpm exec tsc -b`、`pnpm run lint` | 0 错误 ✓ |
| 单元测试 | `pnpm run test:unit` | 11 文件 / 75 用例全部通过 ✓ |
| 集成测试 | `pnpm run test:integration` | 2 文件 / 6 用例全部通过 ✓ |
| 渲染进程 E2E | `pnpm run test:e2e` | 5 用例全部通过（Playwright + Desktop Chrome）✓ |
| MVP §7 验收 | `pnpm run test:mvp` | **33 通过 / 0 失败 / 0 警告 / 1 人工跳过**（7.4.large 超大 CHM，需 `CHM_ASSISTANT_LARGE_SAMPLE`）✓ |
| 打包 | `pnpm run dist:mac` | 产出 `release/CHM Assistant-v0.2.0-mac-x64.dmg|.zip`，`latest-mac.yml` 版本 0.2.0；未签名（本机无 Developer ID），DMG 可挂载、`.app` 可启动 ✓ |

打包态 CDP 实测（`release/mac/CHM Assistant.app` + `--remote-debugging-port=9337`）：

| 项 | 结果 |
|----|------|
| 版本 / 运行时 | `getAppMetadata` → 0.2.0 / Electron 41.2.0 / Chromium 146 / darwin-x64 ✓ |
| `window:get-state` | 返回 `{maximized:false, fullscreen:false, platform:'darwin'}` ✓ |
| `update:get-status` | 返回 `{phase:'current', version:'0.2.0'}` ✓（此前 dev 报「No handler registered」的同类问题在打包态不复现） |
| CSP | `dist/index.html` 注入 CSP meta，`script-src 'self'` ✓ |
| 内置编译器 | `getCompilerStatus` → `chmcmd`，`source:'bundled'`，路径位于 `Contents/Resources/compilers/darwin-x64/chmcmd` ✓ |
| 打开 GBK CHM | 打开 `test/fixtures/gbk/sample.chm` 成功；标题「GBK 验收样例」、目录 3 节点、正文 135 字符含中文、全文搜索「的」命中 5 条 ✓ |
| 打包态编译 | CDP 新建临时项目并 `compileProject` → 编译成功（`dist/打包验收.chm`），chmcmd 日志可读 ✓ |
| 未签名提示 | electron-builder 跳过签名（无 Developer ID）；**不签名/不公证为项目既定决策**（个人开源项目，不承担证书费用），用户侧说明见 [UNSIGNED_BUILD.md](./UNSIGNED_BUILD.md) ✓ |

> 附：验收脚本 `electron/mvp-smoke.ts` 的 7.5 检查改为按平台读取更新通道文件（darwin 读 `latest-mac.yml`，其余读 `latest.yml`），修复了 macOS 上「latest.yml 缺失」的误报。
> 各表 7.1–7.5 中的人工 UI 项（界面观感、安装器向导、三语切换）仍需人工勾选。

---

## 7.1 GBK 样例 CHM

样例路径：`________________________`（`test/fixtures/gbk/sample.chm` 或 `CHM_ASSISTANT_GBK_SAMPLE`）

| # | 项 | ✓ | 备注 |
|---|-----|---|------|
| 7.1.1 | 打开成功，无崩溃 | ☐ | |
| 7.1.2 | 侧栏目录中文正常，点击可跳转 | ☐ | |
| 7.1.3 | 正文无乱码 | ☐ | |
| 7.1.4 | 全文搜索中文有结果 | ☐ | |
| 7.1.5 | Ctrl/Cmd+F 页内 GBK 中文可命中 | ☐ | |
| 7.1.6 | 工具栏「复制」中文正确 | ☐ | |

---

## 7.2 UTF-8 创作链（UI 补充）

自动化已覆盖编译与阅读器中文；以下建议 UI 再走一遍。

| # | 项 | ✓ | 备注 |
|---|-----|---|------|
| 7.2.1 | 新建项目 → 编写中文 → 保存 | ☐ | |
| 7.2.2 | 编译成功，日志可读 | ☐ | |
| 7.2.3 | 编译后内置阅读器打开，中文正常 | ☐ | |
| 7.2.4 | 编译日志点击跳转到源 `.md` 行 | ☐ | |
| 7.2.5 | 项目树拖拽排序后编译，`.hhc` 顺序与树一致 | ☐ | |

---

## 7.3 简 / 繁 / 英界面

| # | 项 | ✓ | 备注 |
|---|-----|---|------|
| 7.3.1 | 简体中文：首页、阅读器、创作器、设置、关于 | ☐ | |
| 7.3.2 | 繁體中文：同上 | ☐ | |
| 7.3.3 | English：同上 | ☐ | |
| 7.3.4 | 跟随系统：改系统语言后重启验证 | ☐ | |
| 7.3.5 | 缺 key 显示 key 字符串，不崩溃 | ☐ | |

---

## 7.4 降级表现

| # | 项 | ✓ | 备注 |
|---|-----|---|------|
| 7.4.1 | 损坏 CHM：可读错误，不崩溃（自动化已测） | ☐ | |
| 7.4.2 | 超大 CHM：可打开或合理等待；关标签可取消 | ☐ | 样例路径：________ |

---

## 7.5 安装包（主目标平台）

| 平台 | 构建命令 | 安装/启动 | ✓ | 备注 |
|------|----------|-----------|---|------|
| macOS | `pnpm run dist:mac` | DMG/ZIP 安装后启动 | ☐ | |
| Windows | `pnpm run dist:win` | NSIS 安装后启动 | ☐ | |
| Linux | `pnpm run dist:linux`（若纳入） | AppImage/deb | ☐ | 可选 |

> 2026-12-05 v0.3.0 macOS x64 自动验证：`dist:mac` 产出 `CHM Assistant-v0.3.0-mac-x64.dmg|.zip` 与 `latest-mac.yml`（0.3.0）；DMG 可挂载、含 `Applications` 与应用；打包应用启动后 `getAppMetadata` 返回 0.3.0 / Electron 41.2.0 / darwin-x64。**人工安装启动仍未签核**。

---

## 签核

| 角色 | 姓名 | 日期 | 结论 |
|------|------|------|------|
| 开发 | | | ☐ 功能就绪 |
| 测试/验收 | | | ☐ MVP §7 通过 |
| 产品 | | | ☐ 同意标「MVP 可发布」 |

**已知遗留（不阻塞最小发布）**：*MVP-S* 5.4（搜索结果列表项关键词高亮）、5.6（大文件真实进度/惰性加载）、书签占位、§8 Post-MVP 项 — 见 [mvp.md](./mvp.md) §11。
