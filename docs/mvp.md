# CHM 助手 — MVP 开发任务清单

| 属性 | 内容 |
|------|------|
| 依据文档 | [prd.md](./prd.md) v1.7 |
| MVP 范围说明 | 以 PRD **§13 里程碑 M1～M3** 为边界：**能可靠打开与阅读 CHM（含中文编码）**、**全文搜索与基础会话恢复**、**Markdown 项目撰写与一键编译并在内置阅读器中打开成品**；**不包含** M4（系统文件关联、命令行、导出、反编译等）及未列入下列条目的 P1/P2 增强。**IF-05 自动更新已提前列入 §2.6**（2026-12-05）。 |

---

## 1. 工程与架构（跨功能）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 1.1 | 搭建 **Electron + React + TypeScript** 工程，区分主进程 / 预加载 / 渲染进程 | §4 |
| 1.2 | 集成 **shadcn/ui**，建立设计令牌（浅色 / 深色 / 护眼）与全局主题（IF-01） | IF-01 |
| 1.3 | 建立 **CHMLib** 源码纳入方式（submodule / vendoring）与跨平台 **node-gyp/CMake** 构建脚本 | §4.2.1 |
| 1.4 | 实现 **C++ Node Addon（node-addon-api）**：封装 CHMLib，向主进程暴露窄 IPC API（打开、读元数据、枚举目录/索引、读资源流等） | §4.2.2，RD-02 |
| 1.5 | 主进程 **IPC 契约** 与安全校验（路径白名单、错误码不泄漏细节至渲染层） | §4.1 |
| 1.6 | 阅读器 **沙盒 WebView/iframe** 策略：CSP、受限本地访问、CHM 内脚本默认策略文档化 | RD-07，§10.1 |
| 1.7 | **按需加载**：阅读模式勿默认加载 Monaco；创作模式勿默认加载 CHM Addon（除非预览能力开启） | §4.1，IF-11（策略落地） |
| 1.8 | 内置 **关于 / NOTICES**：CHMLib **LGPL-2.1**；若打包内置 **chmcmd** 则 **GPL-2** 署名 | §4.2.1，§12.1 |

---

## 2. 国际化与设置（M1 必读）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 2.1 | **i18n** 脚手架：zh-Hans / zh-Hant / en 资源结构、懒加载或分包策略（TDD 定目录） | §9.4 段首，IF-07 |
| 2.2 | 翻译 **核心路径**：首页、阅读器壳、创作器壳、设置、关于 | IF-07 |
| 2.3 | **界面语言**：默认「跟随系统」、设置内固定简中/繁中/英/恢复跟随、持久化 | §9.4，§11 |
| 2.4 | **设置页**：阅读器默认字符编码提示与覆盖（关联 RD-08）；主题切换（IF-01） | §11，RD-15，RD-08 |
| 2.5 | 缺 key **不崩溃**；冒烟用例覆盖跟随系统 + 手动切换 | IF-07 验收 |
| 2.6 | **自动更新**（提前自 M4）：`electron-updater` 静默检查并下载；安装版退出或重启时安装；设置页可手动检查。Windows NSIS、macOS zip、Linux AppImage 走 `latest*.yml`；绿色版不自动更新 | IF-05 |

---

## 3. 统一入口与工作区（M1～M2）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 3.1 | **启动首页**三主入口卡片：打开 CHM、新建/打开创作项目、最近记录（含 `.chm` 与项目区分） | FE-01，FE-02 |
| 3.2 | **多标签**：`.chm` 与创作项目标签共存；关闭前未保存确认 | FE-05 |
| 3.3 | **模式切换**：阅读 / 创作在同一窗口内切换，主题与侧栏策略一致 | FE-03 |
| 3.4 | **全局导航**：阅读侧为目录/索引/书签面板；创作侧为文件树/编译面板占位符合 FE-07 | FE-07 |
| 3.5 | 打开 CHM：**菜单、拖拽**（RD-01）；**命令行 `--read`** 可作为 MVP 后快速跟进，本清单以 M1 正文为准时 **菜单+拖拽为 MVP 必达**，关联见下条 | RD-01 |

---

## 4. CHM 阅读器（M1）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 4.1 | 调用 Addon **打开并校验** CHM，展示可读错误（损坏不崩溃） | RD-01，RD-02 |
| 4.2 | **树形目录（.hhc）**、**索引（.hhk）**、锚点跳转；导航文案与正文 **同一套解码链** | RD-04 |
| 4.3 | **前进 / 后退**、**面包屑** | RD-05 |
| 4.4 | **沙盒内渲染** HTML/CSS/JS/多媒体 | RD-07 |
| 4.5 | **RD-08 解码链**：charset 优先级 + 启发式（含 GBK/GB2312/GB18030/UTF-8 等）+ **手动指定编码** + 按文件记忆策略 | RD-08 |
| 4.6 | 纯文本/摘要/复制与当前解码 **一致** | RD-08a |
| 4.7 | **缩放**（25%～500%）、**宽度模式**；状态持久化策略按设计定稿 | RD-09 |
| 4.8 | **浅色 / 深色 / 护眼** 与阅读样式（RD-15 基础）；与 IF-01 联动 | RD-15，IF-01 |

---

## 5. 搜索、查找与会话（M2）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 5.1 | **全文搜索**：CHMLib 索引与/或 Addon 自建策略（TDD 定首版）；结果列表含标题/摘要 | RD-11 |
| 5.2 | **页面内查找（Ctrl+F）** | RD-10 |
| 5.3 | **会话恢复**：上次打开文件、标签、阅读位置、侧栏状态（冷启动可复现） | RD-17 |
| 5.4 | （**MVP 内建议完成，PRD P1**）搜索结果 **高亮**、进入页后关键词高亮（RD-12）— 若工期紧可标为 *MVP-S* 冲刺项 | RD-12 |
| 5.5 | （**MVP 内建议完成，PRD P1**）目录与正文 **滚动同步**高亮（RD-06）— 可标 *MVP-S* | RD-06 |
| 5.6 | （**MVP 内建议完成，PRD P1**）大文件打开 **进度/惰性加载**（RD-03）— 可标 *MVP-S* | RD-03 |
| 5.7 | **RD-08b**（GBK 页内中文搜索命中）PRD 为 P1；MVP 力争实现，否则在版本说明中声明「首版仅限 UTF-8 页内搜索」 | RD-08b |

---

## 6. Markdown 创作与编译（M3）

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 6.1 | 集成 **Monaco**，Markdown 语法能力；**UTF-8 无 BOM** 默认读写 | CR-01 |
| 6.2 | **项目树**：无限层级、节点绑定 `.md`、新建/重命名/删除；同步 `.hhc` 结构 | CR-02 |
| 6.3 | **项目元数据**编辑（标题、作者、语言、编码默认 UTF-8、默认页、窗口与导航字段）；**`.chmproj` 或等价** 持久化 | CR-03 |
| 6.4 | **资源导入**与相对路径；编译时打包；缺失资源在日志可定位 | CR-04 |
| 6.5 | **markdown-it** 管道：`UTF-8 无 BOM` `.md` → `UTF-8 无 BOM` HTML + `<meta charset="UTF-8">` | §4，CR-06 |
| 6.6 | 生成 **`.hhp` / `.hhc` / `.hhk`**，字段与 **Windows `hhc.exe` / macOS/Linux chmcmd** 对齐（首版以 **主目标平台** 跑通为准） | CR-06 |
| 6.7 | **调用外部编译器**产出 `.chm`；失败时人类可读错误；**务实路线**：Win 不捆绑 `hhc`（检测+引导），Unix 可内置 `chmcmd`，设置页自定义路径 | CR-06，§12.1，[compiler-setup.md](./compiler-setup.md) |
| 6.8 | 编译完成 **内置阅读器自动打开**（可设置关闭） | CR-07 |
| 6.9 | **编译面板**：进度、详细日志、错误高亮、**点击跳转源码** | CR-09 |
| 6.10 | **CR-08a 验收**：编译出的 CHM 在内置阅读器中 **中文无乱码**（与 RD-08 一致） | CR-08a |
| 6.11 | **新建/打开项目**（目录 + `.chmproj`）；最近项目列表（**另存模板 CR-10 为 P1**，MVP 可仅实现新建/打开/最近） | CR-10 |
| 6.12 | **编译器打包与设置**：`compilers:stage` + electron-builder `extraResources`；设置页状态/浏览/清除/打开 Win 安装说明 | [compiler-setup.md](./compiler-setup.md) |

---

## 7. 测试与验收（MVP 出口）

**清单与脚本**：[mvp-acceptance-checklist.md](./mvp-acceptance-checklist.md) · 签核表：[mvp-acceptance-signoff.md](./mvp-acceptance-signoff.md) · 自动化：`pnpm run test:mvp`

| 序号 | 任务 | 对应 PRD |
|------|------|----------|
| 7.1 | **中文 GBK 样例 CHM**：打开、目录、正文、搜索（按 RD-08b 达标口径） | M1，§10.3 |
| 7.2 | **默认 UTF-8 无 BOM**：新建项目 → 编译 → 内置阅读器打开 — 中文回归 | M3，CR-06 |
| 7.3 | **简/繁/英** 界面核心路径冒烟 | M1，IF-07 |
| 7.4 | 损坏 CHM、超大 CHM 的 **降级表现**（不崩溃、可取消） | RD-02，§10.2 |
| 7.5 | Windows / macOS **主目标平台** 构建与安装包冒烟（Linux 若未纳入 MVP 则文档声明） | §5.1 |

---

## 8. 明确不包含在本 MVP（Post-MVP / M4）

以下保留在 **M4 或后续版本**，**不**列入本 `mvp.md` 完成条件：

- 系统 **文件关联**（IF-03）、**`.chmproj` 双击关联**（IF-04）  
- **崩溃遥测**（IF-06）— *可按项目需要提前，但不阻塞 MVP 定义*。**IF-05 自动更新已提前到 §2.6**  
- **`--project` / `--compile` CLI**（IF-09～IF-10）  
- **导出** PDF/HTML/全书（RD-16）  
- **反编译为 Markdown**（RD-18）及阅读↔创作增强（RD-19～20，CR-11）  
- **书签/标注**进阶（RD-13～14）  
- **内置多主题 CSS 包与自定义 CSS**（CR-05）— *MVP 可用单一默认样式 + 后续 CR-05*  
- **CR-08 非 UTF-8 编译输出**（P1，旧环境兼容）  
- **IF-02 可自定义快捷键**（P1）  

---

## 9. 任务依赖建议（简图）

```text
CHMLib Addon (1.4) → 阅读器主链 (4.x) → 全文搜索 (5.1)
                   ↘ 创作编译链 (6.6～6.7) 依赖同 Addon 亦可仅读 CHM 验证

i18n (2.x) 与 首页 (3.1) 可与 4.x 并行
Monaco 与 markdown-it (6.1, 6.5) 在 6.6 前完成
```

---

## 10. 文档维护

- 若 PRD 升版导致需求 ID 变更，请同步更新本表「对应 PRD」列。  
- *MVP-S* 条目标记表示 **冲刺项**：不阻塞「MVP 最小发布」但强烈建议在首版前完成。
- **CHM 编译器**安装、打包与许可：见 [compiler-setup.md](./compiler-setup.md)；用户向说明见仓库 [README.md](../README.md)。
- **GBK 验收样例**的生成路径与复现：见 [gbk-fixture.md](./gbk-fixture.md)。
- **完成度**见下文 §11，发版前请同步更新状态列。

---

## 11. 完成度跟踪

| 属性 | 内容 |
|------|------|
| 最近评估 | 2026-12-05 |
| 评估依据 | 仓库实现 + `pnpm run test:mvp`（33 通过 / 0 失败 / 1 跳过，跳过为超大 CHM 人工项；2026-12-05 复核修复见 §11.11～§11.19） |
| 范围 | §1～§7（不含 §8 Post-MVP） |

### 11.1 状态图例

| 标记 | 含义 |
|------|------|
| ✅ | 已完成，满足 MVP 验收口径 |
| 🟡 | 部分完成，有已知缺口 |
| ❌ | 未完成或未开始 |
| ⚠️ | 实现路径已有，**待人工回归/冒烟**（§7） |
| *MVP-S* | 冲刺项，不阻塞最小发布（见 §10） |

**负责人**列留空，由项目组在 issue/看板中填写。

### 11.2 总览（按章节）

| 章节 | 条目数 | ✅ | 🟡 | ❌ | ⚠️ | 章节完成度（粗估） |
|------|--------|----|----|----|----|-------------------|
| §1 工程与架构 | 8 | 6 | 2 | 0 | 0 | ~90% |
| §2 国际化与设置 | 6 | 5 | 1 | 0 | 0 | ~92% |
| §3 统一入口与工作区 | 5 | 4 | 1 | 0 | 0 | ~90% |
| §4 CHM 阅读器 | 8 | 8 | 0 | 0 | 0 | ~100% |
| §5 搜索与会话 | 7 | 7 | 0 | 0 | 0 | ~100% |
| §6 Markdown 创作 | 12 | 12 | 0 | 0 | 0 | ~100% |
| §7 测试与验收 | 5 | 2 | 2 | 0 | 1 | 自动化 33/0/1 通过；人工签核待完成 |
| **合计（§1～§7）** | **51** | **44** | **6** | **0** | **1** | **按条目自评约 87%；⚠️ 与 🟡 过半折算约 88%。2026-12-05 已修 4 个 P0（§11.11）、完成 P1/P2 共 6 项（§11.12）并收尾 3 个缺口（§11.13），剩余缺口集中在 §7 人工签核与 mac/linux 安装包验证** |

**里程碑粗估**：M1 阅读 ~100% · M2 搜索/会话 ~100%（5.6 真实进度已补） · M3 创作/编译 ~100%。

**发布建议**：主链路可演示；`test:mvp` 33/0/1 通过（2026-12-05，win32-x64；GBK 打开/目录/正文/全文搜索/页内关键词、目录滚动同步、编译中文闭环均自动通过）。2026-12-05 已修复 4 个 P0（§11.11）、完成 P1/P2 共 6 项（§11.12）、收尾 3 个缺口（§11.13）、IPC 白名单（§11.14）、纯 ASCII 解码修复（§11.15）、Windows 启动 GPU 探测噪声修复（§11.16）、界面重绘（§11.17）、原生控件重绘（§11.18）、反色阅读（§11.19），并产出可启动的 v0.2.0 安装包。请按 [mvp-acceptance-signoff.md](./mvp-acceptance-signoff.md) 完成 §7 人工签核后再标「MVP 可发布」。

### 11.3 §1 工程与架构

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 1.1 | ✅ | | Electron + React + TS，主/预加载/渲染分离 |
| 1.2 | ✅ | | shadcn/ui；浅色/深色/护眼（`sepia`） |
| 1.3 | ✅ | | CHMLib vendoring；`native:rebuild` |
| 1.4 | ✅ | | `chm_addon.node`；打开/枚举/读对象 |
| 1.5 | 🟡 | | IPC + 错误码；`resolveMdPath` 已改为 `path.relative` + `isAbsolute` 判越界并对已存在文件做 realpath 校验（堵住兄弟目录前缀逃逸与符号链接）；所有 IPC 经 `registerHandler` 只接受主窗口主框架（`UNTRUSTED_IPC_SENDER`）；错误信息已脱敏（§11.13）、IPC 入参已加白名单与长度上限（§11.14） |
| 1.6 | ✅ | | 新增 [rd-07-iframe-sandbox.md](./rd-07-iframe-sandbox.md)（信任层级、iframe sandbox、`chm:` CSP、注入桥、IPC 边界、已知限制）；构建期注入应用外壳 CSP（`script-src 'self'`，不含 unsafe-eval）；`BrowserWindow` 启用 `sandbox: true` |
| 1.7 | ✅ | | Monaco `lazy`；编辑器骨架屏自动加载（v0.3.0，§11.13） |
| 1.8 | ✅ | | `public/NOTICES.md`；关于页「打开 NOTICES」调用 `app:open-notices`。打包后经 `extraResources` 复制到 `resources/NOTICES.md`（asar 内文件 `shell.openPath` 打不开） |

### 11.4 §2 国际化与设置

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 2.1 | ✅ | | zh-Hans / zh-Hant / en |
| 2.2 | ✅ | | 首页、阅读器、创作器、设置、关于 |
| 2.3 | ✅ | | 跟随系统 + 固定语言 + `setLocale` 持久化 |
| 2.4 | ✅ | | 阅读编码、主题、CHM 编译器设置 |
| 2.5 | 🟡 | | 缺 key 回退为 key 不崩溃；三语 key 一致性有单测（`tests/unit/ui-i18n.test.ts`） |
| 2.6 | ✅ | | `electron-updater`：安装版启动后静默下载，退出或设置页重启时安装；绿色版不更新。渠道文件 `latest.yml` / `latest-mac.yml` / `latest-linux.yml` / `latest-linux-arm64.yml`。v0.2.0 Release 已补这四个文件；v0.3.0 安装包起包含更新器（未签名 macOS 安装包的自动更新会失败，见 [UNSIGNED_BUILD.md](./UNSIGNED_BUILD.md)） |

### 11.5 §3 统一入口与工作区

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 3.1 | ✅ | | 三主入口 + 最近（CHM / 项目区分） |
| 3.2 | ✅ | | 多标签；创作 dirty 关标签与切换页同一套保存确认 |
| 3.3 | ✅ | | 同窗口阅读/创作标签 |
| 3.4 | 🟡 | | 阅读：目录/索引/搜索（书签面板已移除）。创作：树 + 编译面板 |
| 3.5 | ✅ | | 菜单 + 首页拖放 `.chm` |

### 11.6 §4 CHM 阅读器

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 4.1 | ✅ | | 打开/校验/可读错误 |
| 4.2 | ✅ | | `.hhc` / `.hhk`；导航与正文同解码链 |
| 4.3 | ✅ | | 前进/后退、面包屑 |
| 4.4 | ✅ | | 沙盒 iframe + `chm://` |
| 4.5 | ✅ | | charset + 启发式 + 设置覆盖；正文与 `.hhc/.hhk` 导航共用同一套解码（UTF-16 → 显式 meta → 多候选打分，含 UTF-8 合法性加分与乱码惩罚）；纯 ASCII 页与 `Windows-1252` 页不会被误判为 UTF-16（§11.15）；支持按文件记忆编码（会话覆盖 → 按文件 → 全局默认），阅读器工具栏可切换并即时刷新正文 |
| 4.6 | ✅ | | 工具栏「复制」：优先选区，否则经 RD-08 解码链取页面纯文本 |
| 4.7 | ✅ | | 缩放 25%～500%、宽度模式、会话持久化 |
| 4.8 | ✅ | | 主题与阅读样式、IF-01 联动 |

### 11.7 §5 搜索、查找与会话

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 5.1 | ✅ | | `searchChmSession` 线性扫描 + 摘要 |
| 5.2 | ✅ | | Ctrl/Cmd+F 页内查找；2026-12-05 修复焦点在 `chm:` iframe 内时热键失效：注入桥捕获 keydown 并 postMessage 转发，父窗口打开查找框 |
| 5.3 | ✅ | | 冷启动恢复标签与阅读 UI 状态 |
| 5.4 | ✅ | | `HighlightedText` 对搜索结果标题与摘要按查询词着色（大小写不敏感、多命中 `<mark>`），点击命中仍走 `pendingFind` 进入页并调用 find bridge 二遍高亮 |
| 5.5 | ✅ | *MVP-S* | 滚动同步桥注入 + 父窗口 `scrollSyncAnchor` 高亮；`test:mvp` `5.5.toc-scroll-sync` 自动验证（滚动→回报激活锚点） |
| 5.6 | ✅ | *MVP-S* | 打开 CHM 分阶段进度（读取/枚举/目录/索引/标题）经 `chm:open-progress` 上报；全文搜索每 12 页回报 `chm:search-progress`（已扫/总页数）；目录树分块渲染（每批 300 节点，可「加载更多」） |
| 5.7 | ✅ | | `test:mvp` 7.1 自动覆盖：GBK 样例打开/目录/正文/全文搜索均通过（`CHM_ASSISTANT_GBK_SAMPLE` 已由内置 fixture 满足） |

### 11.8 §6 Markdown 创作与编译

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 6.1 | ✅ | | Monaco 本地打包（`monaco-bundle` + 内联 editor worker，不依赖 jsdelivr CDN，离线可用）；UTF-8 无 BOM 读写 |
| 6.2 | ✅ | | 树展示、新建/重命名/删除；**拖拽排序**（同级/移入文件夹，立即落盘 `.chmproj`）。`.hhc/.hhk` 为编译中间产物：编译时按内存中最新的目录树生成，拖拽后的顺序会原样进入导航文件（回归用例 `compile.test.ts`「reflects toc reordering」） |
| 6.3 | ✅ | | 元数据 + `.chmproj` |
| 6.4 | ✅ | | 资源导入、编译打包、缺失日志 |
| 6.5 | ✅ | | markdown-it + UTF-8 HTML |
| 6.6 | ✅ | | `.hhp` / `.hhc` / `.hhk` 生成 |
| 6.7 | ✅ | | 外部编译器；[compiler-setup.md](./compiler-setup.md) 务实路线 |
| 6.8 | ✅ | | 编译后内置阅读器打开（可关） |
| 6.9 | ✅ | | 编译器输出按行实时回调（`runChmCompiler({ onLine })`），创作页日志逐行追加且编译结束不再整段覆盖；`.hhc/.hhk` 生成时记录行号→md 映射，`toc.hhc(12)` 类报错可跳到真正出错的 Markdown（无精确行号时跳文件首行）；错误高亮与点击跳转保留 |
| 6.10 | ✅ | | `test:mvp` 自动闭环：编译→内置阅读器打开→正文中文无乱码（7.2） |
| 6.11 | ✅ | | 新建/打开/最近项目 |
| 6.12 | ✅ | | `compilers:stage`、`extraResources`；Windows 已内置 chmcmd（GPL-2，NOTICES 声明） |

### 11.9 §7 测试与验收（MVP 出口）

| 序号 | 状态 | 负责人 | 备注 |
|------|------|--------|------|
| 7.1 | ✅ | | `test:mvp` 自动通过：GBK 样例打开/目录/正文/全文搜索（fixture `test/fixtures/gbk/sample.chm` 已入库，`pnpm run fixture:gbk` 可重新生成，见 [gbk-fixture.md](./gbk-fixture.md)） |
| 7.2 | ✅ | | `test:mvp` 自动通过：UTF-8 无 BOM + 编译 + 产物中文（已装 chmcmd/hhc） |
| 7.3 | ⚠️ | | 核心 i18n key 三语自动（`static.i18n.core` 通过）；界面路径人工表未签核 |
| 7.4 | 🟡 | | 损坏样例自动通过；121 节长文档已完成端到端验证（阅读滚动与创作编辑）；人工超大样例仍缺 `CHM_ASSISTANT_LARGE_SAMPLE` |
| 7.5 | 🟡 | | 校验改为「产物版本号 = 当前版本 + `latest.yml` version 一致」，v0.1.0 旧产物不再假通过；v0.2.0 NSIS + portable 已实测启动（win-x64）；v0.3.0 macOS x64 已自动构建并挂载验证（人工未签核）；win/linux 未人工安装验证 |

### 11.10 建议优先补齐（发版前）

1. **§7 人工签核**：`test:mvp` 已于 2026-12-05 在 win32-x64 上 33/0/1 通过（跳过为超大 CHM 人工项），v0.3.0 在 macOS x64 上同样 33/0/1。自动化基线已写入 [mvp-acceptance-signoff.md](./mvp-acceptance-signoff.md)，7.1～7.5 的界面与安装包勾选仍待人工完成。
2. **超大样例（7.4.large）**：设置 `CHM_ASSISTANT_LARGE_SAMPLE` 解锁最后一项自动用例。
3. **§7.5**：mac / linux 安装包构建后人工安装验证（win-x64 NSIS 已通过自动检测）。
4. （可选）**§1.5 进一步收紧**：IPC 入参白名单/长度上限（当前已做越界与 sender 校验，错误信息已脱敏）。

*P1/P2 已完成的 5.4、5.6、4.5、6.9、1.6 不再列为待补；§8 Post-MVP 按排期迭代。*

### 11.15 2026-12-18 发版链路修复与文档对齐

- **Windows 包管理器发布链路**：`publish-windows-packages.yml` 原触发条件 `release: types: [released]` 对 `release.yml` 用 `GITHUB_TOKEN` 创建的 Release 不会触发（GitHub 抑制递归），导致 v0.2.0/v0.3.0 的 Chocolatey/WinGet 包未更新，最近一次成功运行停留在 2026-05-24（v0.1.0）。已新增 `workflow_run`（`Build & Release` 完成后触发，仅成功时执行）并保留 `release` 与 `workflow_dispatch`，通过 `v[0-9]*` 校验 tag；同步更新 [distribution.md](./distribution.md)。v0.3.0 的包管理器发布已用 `workflow_dispatch` 补发。
- **文档对齐**：重写 [interaction-review.md](./interaction-review.md) 的剩余清单，删除已完成的条目；本表 §1.5、§1.7、§2.5、§2.6、§3.4、§7.4、§7.5 状态按实际实现更新。
- **死代码**：删除未被引用的旧脚手架 `src/components/app-shell.tsx`（249 行）。

### 11.11 2026-12-05 复核修复记录

本次按「主链路是否真的可用」复核 §1～§7，修复 4 个 P0，并补 2 项自动检查：

| 编号 | 问题 | 修复 | 验证 |
|------|------|------|------|
| P0-1 | 焦点在 `chm:` iframe 内时 Ctrl/Cmd+F 无效（父窗口监听 + Edit 菜单无 Find 加速键） | 注入桥捕获 keydown → `postMessage`（`chm-assistant-find-hotkey`）→ 父窗口校验 `event.source` 后打开查找框并聚焦；Esc 转发关闭 | `tests/unit/find-hotkey.test.ts`（4 用例）+ bridge 注入幂等性 |
| P0-2 | 创作编辑器 Monaco 走 `cdn.jsdelivr.net`，离线/被墙时编辑器空白 | 新增 `src/components/composer/monaco-bundle.tsx`：本地 `monaco-editor`（editor.api + editor.all + markdown），worker `?worker&inline`（file:// 下独立 worker 文件会被 Chromium 拒绝），`loader.config({ monaco })` | `static.monaco.local`；产物 `monaco-bundle-*.js` 3.94 MB；打包态 CDP 实测 chunk 可加载、worker 可构造 |
| P0-3 | 打包后「打开 NOTICES」指向 asar 内文件，`shell.openPath` 打不开 | `extraResources` 复制 `public/NOTICES.md` → `resources/NOTICES.md`；主进程优先读 `process.resourcesPath` | `static.notices.packaged`；`release/win-unpacked/resources/NOTICES.md` 存在 |
| P0-4 | `7.5.packaged` 只看 `release/` 下任意 `.exe`，v0.1.0 旧产物也让检查通过 | 校验文件名版本 = `package.json` version 且 `latest.yml` version 一致；重新 `dist:win` 产出 v0.2.0 | `test:mvp` 7.5 通过（26/0/1）；win-unpacked 实测可启动 |

**P1/P2 完成后仍待处理的真实缺口**：见 §11.13 收尾记录（§1.5 错误信息脱敏、§1.7 编辑器按需加载、§6.2 `.hhc` 说明均已于 2026-12-05 收尾）；剩余 §7 人工签核与 mac/linux 安装包验证。

### 11.12 2026-12-05 P1/P2 完成记录

在 §11.11 之后继续按优先级清单完成 P1 四项与 P2 两项，`test:mvp` 由 22 项升至 **26 通过 / 0 失败 / 1 跳过**：

| 编号 | 问题 | 修复 | 验证 |
|------|------|------|------|
| P1-⑤ | 正文 `auto` 只按「meta / UTF-8 合法 / 高字节占比」猜，与 `.hhc/.hhk` 的多候选打分是两套算法；无按文件记忆，改编码后目录不重解码 | `transcodeBuffer` 统一委托 `decodeChmString`（UTF-16 → 显式 meta → 候选打分，新增 UTF-8 合法性加分与假名/韩文/扩展区乱码惩罚）；新增 `electron/reader-encoding.ts`（会话覆盖 → `readerEncodingByFile` → 全局默认）；新增 `chm:get/set-session-encoding`；阅读器工具栏编码下拉框切换后即时刷新正文 | `tests/unit/reader-encoding.test.ts`（4）+ `chm-decode` 新增无 meta GBK 用例 + `static.reader.encoding-memory` |
| P1-⑥ | 编译器 stdout/stderr 全量缓冲、退出后才回放；`.hhc` 报错行号被硬套到 `.md` 同行 | `runChmCompiler({ onLine })` 按行流式回调；`compile-project` 逐行 emit；`generateHhcWithLineMap`/`generateHhkWithLineMap` 生成行号→md 映射，`parseCompilerLogLine` 按模板名回填 `sourcePath` 并去掉误导行号；创作页日志不再整段覆盖，无精确行号时跳文件首行 | `tests/unit/compile.test.ts` 新增映射用例；`static.compile.streaming`；`test:mvp` 7.2 编译闭环通过 |
| P1-⑦ | 打开大 CHM 只有不确定进度条；目录树一次性递归渲染 | `chm:open-session` 分阶段（读取/枚举/目录/索引/标题）上报 `chm:open-progress`；目录树扁平化分块（每批 300 节点 + 加载更多） | 打开遮罩文案随阶段变化；`test:mvp` 7.1 打开链路通过 |
| P1-⑧ | 搜索结果列表项无关键词着色 | 新增 `src/lib/highlight.ts` + `src/components/highlighted-text.tsx`，标题与摘要多命中 `<mark>` 高亮 | `tests/unit/highlight.test.ts`（3） |
| P2-⑨ | RD-07 沙盒策略无独立文档 | 新增 [rd-07-iframe-sandbox.md](./rd-07-iframe-sandbox.md)（信任层级、iframe sandbox、协议 CSP、注入桥、IPC/路径边界、已知限制、变更检查清单） | 文档评审 |
| P2-⑩ | `resolveMdPath` 前缀比较放过兄弟目录；IPC 无 sender 校验；外壳无 CSP、渲染进程未 sandbox | `path.relative` + `isAbsolute` 判越界并对已存在文件做 realpath；`registerHandler` 只接受主窗口主框架（`UNTRUSTED_IPC_SENDER`）；构建期注入外壳 CSP（`script-src 'self'`）；`BrowserWindow { sandbox: true }` | `static.security.guards`、`static.app.csp`；`pnpm run test:e2e` 5 通过；`test:mvp` 全绿 |

### 11.13 2026-12-05 收尾缺口修复记录

在 §11.12 之后继续清理「仍待处理」清单，`test:mvp` 由 26 项升至 **28 通过 / 0 失败 / 1 跳过**（新增 2 项静态检查）：

| 编号 | 问题 | 修复 | 验证 |
|------|------|------|------|
| §1.5 脱敏 | IPC 把 `e.message` 原样回显，Node 的 `ENOENT ... 'D:\…'` 会暴露本机绝对路径；编译日志也打印绝对路径 | 新增 `electron/error-text.ts` 的 `toUserMessage()`（错误码映射 + 剥离 Windows/POSIX 绝对路径 + 空消息兜底），在 `project-service`/`project-toc`/`project-resources`/`compile-project`/`compile-paths` 统一使用；编译日志改用 `projectRelativePath(root, chm)`，CHM 被占用提示只显示文件名 | `tests/unit/error-text.test.ts`（3）+ `static.errors.sanitized` |
| §1.7 按需加载 | 进入创作标签即加载 3.9 MB 的 `monaco-bundle` 动态 chunk | 2026-12-05 收尾时先采用「点击加载」占位；同日交互优化后改为**骨架屏自动挂载**（Monaco 仍为独立动态 chunk），从编译日志跳转行号时自动展开 | `static.composer.editor-lazy`（已同步新实现）；`tests/unit/ui-i18n` 三语 key 对齐 |
| §6.2 `.hhc` 同步 | 文档口径写成「拖拽后不写 `.hhc`」 | 明确 `.hhc/.hhk` 为编译中间产物：拖拽立即写 `.chmproj`，编译按内存中最新树生成导航；新增回归用例证明拖拽后的顺序进入 `toc.hhc` | `tests/unit/compile.test.ts`「reflects toc reordering (drag)」 |

**收尾后仍待处理**：仅 §7 人工签核（含 mac/linux 安装包人工验证）与 §7.4 超大样例（需 `CHM_ASSISTANT_LARGE_SAMPLE`）。

### 11.14 2026-12-05 IPC 入参白名单加固

在 §11.13 之后按用户要求补「可选」的 IPC 边界校验，`test:mvp` 由 28 项升至 **29 通过 / 0 失败 / 1 跳过**（新增 1 项静态检查）：

| 项 | 问题 | 修复 | 验证 |
|----|------|------|------|
| IPC 入参 | 渲染进程一旦被注入（恶意 CHM 页面等），可向主进程发送任意形状/超长负载，或用工整的字符串探测本机文件 | 新增 `electron/ipc-validate.ts`：`IPC_LIMITS` 统一长度上限 + `isAbsoluteFilePath`/`isSafeRelativePath`/`isChmInternalPath`/`isSessionId`/`isSafeExternalUrl`/`isValidProjectConfig`/`isValidToc`/`isValidMovePlacement`/`isValidWorkspaceSession` 等白名单校验；`main.ts` 每个 `ipcMain.handle` 前置校验（`project:*` 统一走 `hasProjectRoot` + `isValidProjectConfig`），非法负载直接返回错误码或空结果，不进入业务层 | `tests/unit/ipc-validate.test.ts`（9 组用例）+ `static.ipc.validation` |
| 设置文件损坏 | `chm-assistant.json` 被写坏（非法 JSON）时 `electron-store` 构造抛错，主进程启动即失败 | `createSettingsStore()` 捕获构造异常，把损坏文件改名为 `*.corrupt-<时间戳>` 保留现场后用默认值重建 | 代码路径 + 手工破坏 `settings.json` 启动验证 |

**加固后仍待处理**：仅 §7 人工签核（含 mac/linux 安装包人工验证）与 §7.4 超大样例（需 `CHM_ASSISTANT_LARGE_SAMPLE`）。

### 11.15 2026-12-05 纯 ASCII / Windows-1252 页面乱码修复

用户实测 `C:\Program Files\7-Zip\7-zip.chm`（“自动”编码）整页乱码，`test:mvp` 由 29 项升至 **30 通过 / 0 失败 / 1 跳过**（新增 1 项静态检查）：

| 项 | 问题 | 修复 | 验证 |
|----|------|------|------|
| 自动编码误判 | 该 CHM 的页面是纯 ASCII，却声明 `charset=Windows-1252`。旧打分只按「汉字数」择优：ASCII 字节按 UTF-16LE 两两组合会产出大量汉字而拿到最高分，且 `encodingCandidates` 对任何偶数长度都把 UTF-16LE 列入候选，于是整页按 UTF-16LE 解码 | `electron/chm-text.ts`：新增 `isPureAscii` 短路（纯 ASCII 直接按 ASCII 返回）；UTF-16LE 候选仅在 `looksLikeUtf16Le`（BOM 或 ASCII+NUL 交错）为真时参与；打分增加控制字符惩罚；meta 声明 `windows-1252/iso-8859-1/latin1` 时改用 cp1252 解码 | `tests/unit/chm-decode.test.ts`「keeps ASCII pages declared as Windows-1252 intact (7-zip.chm regression)」「decodes non-ASCII Windows-1252 text per its meta charset」+ `static.decode.ascii-safe`；打包应用内打开 7-zip.chm 人工复核 |

**修复后仍待处理**：仅 §7 人工签核（含 mac/linux 安装包人工验证）与 §7.4 超大样例（需 `CHM_ASSISTANT_LARGE_SAMPLE`）。

### 11.16 2026-12-05 Windows 启动日志 AMD VideoProcessor 探测噪声

Windows 上部分 AMD 显卡驱动在 Chromium 探测 DirectComposition 视频叠层能力时返回 `E_FAIL`，开发态启动会打印：

```text
[29736:1205/112203.505:ERROR:ui\gl\direct_composition_support.cc:612] AMD VideoProcessorGetOutputExtension failed: 未指定的错误 (0x80004005)
```

该探测只用于视频 overlay 路径（`ui/gl/dc_layer_tree.cc` 的 `DCLayerTree::InitializeVideoProcessor`），失败后 Chromium 会调用 `DisableDirectCompositionOverlays()` 回退到普通合成，窗口照常渲染，属于无害日志而非崩溃原因。修复：`electron/main.ts` 在 app ready 之前对 Windows 追加 `app.commandLine.appendSwitch('disable-direct-composition-video-overlays')`，彻底跳过这条探测；CHM 阅读器不涉及视频叠层，无功能损失。

验证：`app.commandLine.hasSwitch()` 探针返回 `true`；`pnpm dev` 正常起窗口、`pnpm run test:e2e` 5 项通过、`pnpm run test:mvp` 30/0/1、`pnpm run build` 通过。若后续需要浏览器视频 overlay 能力（如内嵌视频），删除该开关即可。

### 11.17 2026-12-05 界面重绘：无边框窗口 + 跨平台统一外观

问题：窗口使用系统原生标题栏与窗体，工具条由各视图自己拼装（阅读器工具栏换行、创作页按钮拥挤），三套主题的色板与字体在不同平台上观感不一致。

改动：

- **无边框窗口**：`electron/main.ts` 改为 `frame: false`，macOS 用 `titleBarStyle: 'hiddenInset'` + `trafficLightPosition` 保留系统红绿灯；窗口 `show: false` + `ready-to-show` 后再显示，避免白屏闪烁；`backgroundColor` 随主题给出浅/深底色。
- **自绘标题栏**：新增 `src/components/app-title-bar.tsx`。40px 高、整条 `-webkit-app-region: drag`（按钮 `no-drag`），左侧应用标识，右侧 Windows/Linux 显示最小化、最大化/还原、关闭（Windows 风格方框字形），macOS 留出红绿灯内边距；双击拖拽区由系统处理最大化。
- **窗口控制 IPC**：新增 `window:get-state` / `window:minimize` / `window:toggle-maximize` / `window:close` 与广播 `window:state-changed`（经 `window:state-changed` 让自绘按钮同步最大化/全屏状态），类型见 `WindowState`，`BrowserWindow` 的 `maximize`/`unmaximize`/`enter-full-screen`/`leave-full-screen` 事件驱动广播。
- **统一外壳**：`app-root.tsx` 改为「标题栏 + 48px 导航条 + 可滚动主区」；导航条常驻已打开的标签（不再只在工作台显示），首页/设置/关于为同一套按钮样式；`body` 不再滚动，滚动收敛到主区。
- **视觉系统**：`src/index.css` 暖中性底色 + 靛蓝主色（暗色主题对应提亮的同色相）、`--radius` 统一圆角、跨平台字体栈（Inter → -apple-system → Segoe UI → PingFang/微软雅黑 → Noto Sans CJK）、统一细滚动条与选中色。
- **阅读器/创作页工具条**：阅读器合并为单行 48px 分组工具条（导航 / 缩放 / 适宽分段控件 / 查找复制 / 编码下拉 / 面包屑右对齐），侧栏标签改为胶囊式；创作页工具条同高、侧栏同底色；首页 hero 卡片化、操作卡片等高；设置与关于改为分组卡片。

验证：`tsc -b` 0、`lint` 0、`build` 0；打包态 CDP 截图复核（首页/阅读器/设置/关于、浅色与深色、最大化与还原），`window:get-state` 与 `toggle-maximize` 往返状态正确；`test:e2e` 5 项通过（浏览器预览下自绘按钮自动隐藏）；`test:mvp` 升为 **31 通过 / 0 失败 / 1 跳过**（新增 `static.shell.frameless`）。已知取舍：无边框窗口不再显示系统菜单栏（`autoHideMenuBar` 保留快捷键），全屏时自绘按钮隐藏。

### 11.18 2026-12-05 原生控件重绘：下拉、复选与页面级视觉收口

问题：界面外壳重绘后，阅读器工具条的编码下拉仍是系统原生 `<select>`（Windows 弹出的是操作系统菜单），项目属性里的两个选项是原生 `<input type="checkbox">`，设置页数字输入带系统步进箭头；CHM 页面内的滚动条与选中色来自页面自身，与外壳不一致；Monaco 编辑器硬编码深色，浅色主题下与外壳割裂。

改动：

- **下拉组件**：新增 `src/components/ui/select.tsx`（基于 `radix-ui` 的 `Select`，含 `Trigger/Value/Content/Item/Label/Separator` 与上下滚动按钮，`variant: 'outline' | 'ghost'`、`size: 'sm' | 'default'`）。阅读器「正文字符编码」改为 ghost 变体下拉，弹层为应用内浮层（对齐、阴影、选中勾选、键盘导航与屏幕阅读器语义均由 Radix 提供）。
- **复选框组件**：新增 `src/components/ui/checkbox.tsx`（Radix `Checkbox`），替换项目属性对话框中的「编译完成后用阅读器打开」「兼容 Windows 帮助查看器」。
- **页面级样式**：新增 `electron/chm-page-style.ts`，在 `chm:` 响应 HTML 时注入 `<style data-chm-assistant-style>`，统一 CHM 页面滚动条（10px 细条、圆角、半透明滑块）与文本选中色；`electron/chm-protocol.ts` 在链接改写后、脚本注入前调用，重复注入自动跳过，并有 `tests/unit/chm-page-style.test.ts` 覆盖 head 注入 / body 兜底 / 幂等。
- **编辑器主题**：`composer-editor.tsx` 用 `MutationObserver` 监听 `document.documentElement` 的 class，深色主题用 `vs-dark`、浅色与护眼用 `light`，切换主题即时生效。
- **数字输入**：`src/index.css` 隐藏 `input[type=number]` 的系统步进箭头（`appearance: textfield`），保留输入与失焦钳制逻辑。
- **右键菜单**：项目树右键菜单改为圆角面板 + 圆角菜单项 + `hover:bg-accent`，与下拉弹层同一视觉语言。

验证：`tsc -b` 0；打包态/开发态 CDP 截图复核（编码下拉展开态浅色与深色、项目属性复选框、浅色主题下 Monaco 背景 `rgb(255,255,254)`、数字输入 `appearance: textfield`）；单元测试新增 3 例；`test:mvp` 升为 **32 通过 / 0 失败 / 1 跳过**（新增 `static.ui.controls`：视图内无原生 `<select>`/checkbox，且存在自绘 Select/Checkbox、页面样式注入与 Monaco 主题跟随）。已知取舍：CHM 正文保持作者原始配色（阅读保真优先，深色主题只作用于外壳与浮层）；需要深底正文时用 §11.19 的「反色阅读」显示层开关。

### 11.19 2026-12-05 反色阅读：深色主题下的正文显示层开关

问题：切到深色/护眼主题后，外壳与浮层变深，但 CHM 正文 iframe 仍是作者的白底黑字，夜间阅读刺眼且视觉割裂。

改动：

- **显示层反色**：阅读器工具条新增「反色阅读」开关（`Contrast` 图标，`aria-pressed`），开启后给 `iframe` 加 `.chm-invert-content { filter: invert(1) hue-rotate(180deg) }`——只反转显示，`hue-rotate(180deg)` 把色相转回，图片与链接不会变成负片，不改页面 HTML/CSS，打印与复制不受影响。
- **默认关闭 + 按文件记忆**：`electron/reader-invert.ts` 提供 `chmInvertKey`/`resolveStoredChmInvert`/`withStoredChmInvert`/`resolveEffectiveChmInvert`；`electron-store` 新增 `readerInvertByFile`；主进程新增 `chm:get-session-invert`、`chm:set-session-invert`（会话覆盖 → 按文件记忆 → 默认 false），关闭会话时清理会话级覆盖。
- **不自动跟随主题**：仅在用户点击后生效，避免浅色主题下误反色；切换 CHM 文件时各文件记住自己的选择。

验证：`tsc -b` 0；`tests/unit/reader-invert.test.ts` 3 例（键归一化、记忆写入与清除、三级优先级）；`test:mvp` 升为 **33 通过 / 0 失败 / 1 跳过**（新增 `static.reader.invert`：存在 `reader-invert.ts`、主进程有 `chm:set-session-invert`、视图有 `toggleInvert` 与 `chm-invert-content`、样式含 `hue-rotate(180deg)`）。已知取舍：反色是像素级反相，照片/截图颜色不保真；若个别页面已自带深色背景，反色后反而变浅。


---

*本清单为研发排期输入，优先级与人力分配由项目组在 issue/看板中细拆。*
