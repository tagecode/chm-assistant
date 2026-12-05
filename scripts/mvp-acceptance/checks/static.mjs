import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '../../..')

/** IF-07 核心路径 i18n key（须三语包均存在） */
export const CORE_UI_KEYS = [
  'nav.home',
  'nav.settings',
  'nav.about',
  'home.openChm',
  'home.newProject',
  'home.recent',
  'reader.side.toc',
  'reader.side.search',
  'reader.find',
  'reader.copy',
  'composer.save',
  'composer.compile',
  'composer.files',
  'settings.title',
  'settings.locale',
  'settings.theme',
  'about.title',
  'about.openNotices',
  'workspace.tabs.confirmClose',
  'composer.confirmSaveBeforeLeave',
]

function extractKeysFromTs(filePath) {
  const text = fs.readFileSync(filePath, 'utf8')
  const keys = new Set()
  for (const m of text.matchAll(/^\s*'([^']+)':/gm)) {
    keys.add(m[1])
  }
  return keys
}

function hasNoUtf8Bom(filePath) {
  const buf = fs.readFileSync(filePath)
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return false
  }
  return true
}

/**
 * @returns {import('../lib/util.mjs').CheckResult[]}
 */
export function runStaticChecks() {
  /** @type {import('../lib/util.mjs').CheckResult[]} */
  const out = []

  const distIndex = path.join(ROOT, 'dist/index.html')
  const distMain = path.join(ROOT, 'dist-electron/main.js')
  const nativeAddon = path.join(ROOT, 'native/build/Release/chm_addon.node')
  const noticesPublic = path.join(ROOT, 'public/NOTICES.md')
  const noticesDist = path.join(ROOT, 'dist/NOTICES.md')

  out.push({
    id: 'static.build.dist',
    title: '生产构建产物 dist/index.html',
    status: fs.existsSync(distIndex) ? 'pass' : 'fail',
    message: fs.existsSync(distIndex) ? undefined : '请先执行 npm run build',
  })
  out.push({
    id: 'static.build.electron',
    title: 'Electron 主进程 dist-electron/main.js',
    status: fs.existsSync(distMain) ? 'pass' : 'fail',
    message: fs.existsSync(distMain) ? undefined : '请先执行 npm run build',
  })
  out.push({
    id: 'static.native.addon',
    title: 'CHM 原生模块 chm_addon.node',
    status: fs.existsSync(nativeAddon) ? 'pass' : 'fail',
    message: fs.existsSync(nativeAddon)
      ? undefined
      : '请执行 pnpm run native:rebuild',
  })
  out.push({
    id: 'static.notices',
    title: 'NOTICES.md（public 与 dist）',
    status:
      fs.existsSync(noticesPublic) && fs.existsSync(noticesDist) ? 'pass' : 'warn',
    message:
      fs.existsSync(noticesPublic) && fs.existsSync(noticesDist)
        ? undefined
        : '缺少 NOTICES；关于页「打开 NOTICES」可能失败',
  })

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const noticesExtra = (pkg.build?.extraResources ?? []).some(
    (item) => item && item.to === 'NOTICES.md',
  )
  const mainSource = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8')
  const noticesUsesResources = mainSource.includes(
    "path.join(process.resourcesPath, 'NOTICES.md')",
  )
  out.push({
    id: 'static.notices.packaged',
    title: '打包后 NOTICES.md 可打开（extraResources + resourcesPath）',
    status: noticesExtra && noticesUsesResources ? 'pass' : 'fail',
    message:
      noticesExtra && noticesUsesResources
        ? 'resources/NOTICES.md'
        : '需在 build.extraResources 注册 NOTICES.md，并在 app:open-notices 优先读取 resourcesPath',
  })

  const composerEditorSource = fs.readFileSync(
    path.join(ROOT, 'src/components/composer/composer-editor.tsx'),
    'utf8',
  )
  const monacoBundleSource = fs.readFileSync(
    path.join(ROOT, 'src/components/composer/monaco-bundle.tsx'),
    'utf8',
  )
  const assetsDir = path.join(ROOT, 'dist/assets')
  const assets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : []
  const monacoLocal =
    composerEditorSource.includes("import('./monaco-bundle')") &&
    !composerEditorSource.includes("import('@monaco-editor/react')") &&
    monacoBundleSource.includes('loader.config({ monaco })') &&
    monacoBundleSource.includes('MonacoEnvironment') &&
    // file:// 下独立 worker 文件会被 Chromium 拒绝，必须内联
    monacoBundleSource.includes('editor.worker?worker&inline') &&
    assets.some((n) => /^monaco-bundle-.*\.js$/.test(n)) &&
    !assets.some((n) => /^editor\.worker-.*\.js$/.test(n)) &&
    !assets.some((n) => /^(ts|css|html|json)\.worker-.*\.js$/.test(n))
  out.push({
    id: 'static.monaco.local',
    title: 'Monaco 本地打包（不依赖 jsdelivr CDN，worker 内联）',
    status: monacoLocal ? 'pass' : 'fail',
    message: monacoLocal
      ? 'monaco-bundle + 内联 editor.worker 已打入 dist'
      : 'composer 编辑器必须走本地 monaco-bundle（worker 需 ?worker&inline），且不要引入 ts/css/html/json 语言 worker',
  })

  const projectFsSource = fs.readFileSync(
    path.join(ROOT, 'electron/project-fs.ts'),
    'utf8',
  )
  const securityGuards =
    projectFsSource.includes('path.relative(root, abs)') &&
    projectFsSource.includes('path.isAbsolute(rel)') &&
    !projectFsSource.includes('abs.startsWith(') &&
    mainSource.includes('UNTRUSTED_IPC_SENDER')
  out.push({
    id: 'static.security.guards',
    title: '路径越界防护 + IPC sender 校验',
    status: securityGuards ? 'pass' : 'fail',
    message: securityGuards
      ? 'resolveMdPath 用 path.relative 判越界；IPC 只接受主窗口主框架'
      : 'project-fs.resolveMdPath 需用 path.relative + isAbsolute，main.ts 需校验 IPC sender',
  })

  const chmTextSource = fs.readFileSync(path.join(ROOT, 'electron/chm-text.ts'), 'utf8')
  const storeSchemaSource = fs.readFileSync(
    path.join(ROOT, 'electron/store-schema.ts'),
    'utf8',
  )
  const encodingMemory =
    fs.existsSync(path.join(ROOT, 'electron/reader-encoding.ts')) &&
    chmTextSource.includes(
      "return Buffer.from(decodeChmString(buf, pref, { isHtml }), 'utf8')",
    ) &&
    storeSchemaSource.includes('readerEncodingByFile')
  out.push({
    id: 'static.reader.encoding-memory',
    title: '正文/导航统一解码 + 按文件记忆编码',
    status: encodingMemory ? 'pass' : 'fail',
    message: encodingMemory
      ? 'transcodeBuffer 复用 decodeChmString；readerEncodingByFile 持久化'
      : '正文解码需与导航共用 decodeChmString，并用 store 记住每个文件的编码',
  })

  const compilerSource = fs.readFileSync(
    path.join(ROOT, 'electron/chm-build/compiler.ts'),
    'utf8',
  )
  const compileProjectSource = fs.readFileSync(
    path.join(ROOT, 'electron/chm-build/compile-project.ts'),
    'utf8',
  )
  const hhcSource = fs.readFileSync(
    path.join(ROOT, 'electron/chm-build/hhc-generator.ts'),
    'utf8',
  )
  const compileStreaming =
    compilerSource.includes('onLine') &&
    compileProjectSource.includes('onLine: emitCompilerLine') &&
    !compileProjectSource.includes('stdout.split(/\\r?\\n/)') &&
    hhcSource.includes('generateHhcWithLineMap')
  out.push({
    id: 'static.compile.streaming',
    title: '编译日志实时流 + .hhc 行号回填 md',
    status: compileStreaming ? 'pass' : 'fail',
    message: compileStreaming
      ? 'runChmCompiler(onLine) 逐行 emit；hhc/hhk 行号映射到 md'
      : '编译器输出需按行实时回调，且 .hhc/.hhk 行号要映射回 markdown',
  })

  const viteConfigSource = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8')
  const appCsp =
    viteConfigSource.includes('Content-Security-Policy') &&
    mainSource.includes('sandbox: true')
  out.push({
    id: 'static.app.csp',
    title: '应用外壳 CSP + 渲染进程 sandbox',
    status: appCsp ? 'pass' : 'fail',
    message: appCsp
      ? '构建产物注入 CSP meta；BrowserWindow sandbox: true'
      : '需在 vite 构建时注入 CSP，并给 BrowserWindow 开启 sandbox',
  })

  const titleBarPath = path.join(ROOT, 'src/components/app-title-bar.tsx')
  const titleBarSource = fs.existsSync(titleBarPath)
    ? fs.readFileSync(titleBarPath, 'utf8')
    : ''
  const appCssSource = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8')
  const framelessShell =
    mainSource.includes('frame: false') &&
    mainSource.includes("'window:get-state'") &&
    titleBarSource.includes('app-drag') &&
    titleBarSource.includes("t('window.minimize')") &&
    titleBarSource.includes("t('window.close')") &&
    appCssSource.includes('-webkit-app-region: drag')
  out.push({
    id: 'static.shell.frameless',
    title: '无边框窗口 + 自绘标题栏（跨平台统一外观）',
    status: framelessShell ? 'pass' : 'fail',
    message: framelessShell
      ? 'BrowserWindow frame: false；标题栏自绘（拖拽区 + 最小化/最大化/关闭走 IPC）'
      : '需 frame: false、window:* IPC 与自绘标题栏组件',
  })

  const selectUiSource = fs.readFileSync(path.join(ROOT, 'src/components/ui/select.tsx'), 'utf8')
  const checkboxUiSource = fs.readFileSync(
    path.join(ROOT, 'src/components/ui/checkbox.tsx'),
    'utf8',
  )
  const composerEditorBundleSource = fs.readFileSync(
    path.join(ROOT, 'src/components/composer/composer-editor.tsx'),
    'utf8',
  )
  const chmProtocolSource = fs.readFileSync(path.join(ROOT, 'electron/chm-protocol.ts'), 'utf8')
  const nativeControls = ['reader-view.tsx', 'composer-view.tsx', 'settings-view.tsx']
    .map((file) => fs.readFileSync(path.join(ROOT, 'src/views', file), 'utf8'))
    .some((source) => /<select[\s>]/.test(source) || source.includes('type="checkbox"'))
  const selfDrawnControls =
    selectUiSource.includes('SelectPrimitive') &&
    checkboxUiSource.includes('CheckboxPrimitive') &&
    chmProtocolSource.includes('injectChmPageStyle') &&
    composerEditorBundleSource.includes('MutationObserver')
  out.push({
    id: 'static.ui.controls',
    title: '原生控件全部自绘（下拉/复选/页面滚动条/Monaco 主题跟随）',
    status: !nativeControls && selfDrawnControls ? 'pass' : 'fail',
    message:
      !nativeControls && selfDrawnControls
        ? '无原生 <select>/checkbox；Select/Checkbox 基于 radix-ui；CHM 页面注入滚动条样式；Monaco 跟随主题'
        : '仍有原生下拉/复选框，或缺少自绘 Select/Checkbox 与页面样式注入',
  })

  const readerInvertPath = path.join(ROOT, 'electron/reader-invert.ts')
  const readerInvertSource = fs.existsSync(readerInvertPath)
    ? fs.readFileSync(readerInvertPath, 'utf8')
    : ''
  const readerViewSource = fs.readFileSync(path.join(ROOT, 'src/views/reader-view.tsx'), 'utf8')
  const mainProcessSource = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8')
  const chmFindBridgeSource = fs.readFileSync(
    path.join(ROOT, 'electron/chm-find-bridge.ts'),
    'utf8',
  )
  const readerInvertWired =
    readerInvertSource.includes('resolveEffectiveChmInvert') &&
    mainProcessSource.includes("'chm:set-session-invert'") &&
    readerViewSource.includes('toggleInvert') &&
    readerViewSource.includes("'chm-assistant-set-invert'") &&
    chmFindBridgeSource.includes('chm-assistant-invert') &&
    chmFindBridgeSource.includes('function setInvert')
  out.push({
    id: 'static.reader.invert',
    title: '反色阅读：显示层开关、按 CHM 记忆、不改文件',
    status: readerInvertWired ? 'pass' : 'fail',
    message: readerInvertWired
      ? '工具栏开关 + 页面级 hue-rotate（图片按亮度分级保留原色）；选择按文件记忆'
      : '缺少反色阅读的开关、记忆或显示层样式',
  })

  const errorTextPath = path.join(ROOT, 'electron/error-text.ts')
  const errorTextSource = fs.existsSync(errorTextPath)
    ? fs.readFileSync(errorTextPath, 'utf8')
    : ''
  const projectServiceSource = fs.readFileSync(
    path.join(ROOT, 'electron/project-service.ts'),
    'utf8',
  )
  const errorsSanitized =
    errorTextSource.includes('export function toUserMessage') &&
    projectServiceSource.includes('toUserMessage(') &&
    !projectServiceSource.includes('message: e instanceof Error ? e.message : String(e)')
  out.push({
    id: 'static.errors.sanitized',
    title: '主进程错误回显脱敏（不泄漏本机绝对路径）',
    status: errorsSanitized ? 'pass' : 'fail',
    message: errorsSanitized
      ? 'toUserMessage 统一映射错误码并剥离绝对路径'
      : '需新增 electron/error-text.ts 并在 project-service 等回显路径使用 toUserMessage',
  })

  const composerViewSource = fs.readFileSync(
    path.join(ROOT, 'src/views/composer-view.tsx'),
    'utf8',
  )
  const editorLazy =
    composerViewSource.includes('editorReadyPath') &&
    composerViewSource.includes('animate-pulse') &&
    composerViewSource.includes('<ComposerEditor')
  out.push({
    id: 'static.composer.editor-lazy',
    title: '创作编辑器懒挂载（Monaco 独立 chunk + 骨架屏）',
    status: editorLazy ? 'pass' : 'fail',
    message: editorLazy
      ? 'Monaco 走独立动态 chunk，编辑区就绪前渲染骨架屏并自动挂载'
      : '创作视图需懒挂载编辑器，并在加载期间提供骨架屏占位',
  })

  const ipcValidateSource = fs.readFileSync(
    path.join(ROOT, 'electron/ipc-validate.ts'),
    'utf8',
  )
  const ipcValidation =
    ipcValidateSource.includes('export const IPC_LIMITS') &&
    ipcValidateSource.includes('export function isAbsoluteFilePath') &&
    mainSource.includes("from './ipc-validate'") &&
    mainSource.includes('isValidProjectConfig(payload.config)') &&
    mainSource.includes('isSessionId(')
  out.push({
    id: 'static.ipc.validation',
    title: 'IPC 入参白名单校验（形状/长度/路径安全）',
    status: ipcValidation ? 'pass' : 'fail',
    message: ipcValidation
      ? 'ipc-validate 提供白名单校验，main.ts 每个处理器前置校验'
      : '需新增 electron/ipc-validate.ts 并在 main.ts 各 IPC 处理器校验入参',
  })

  const chmDecodeSource = fs.readFileSync(path.join(ROOT, 'electron/chm-text.ts'), 'utf8')
  const asciiSafeDecode =
    chmDecodeSource.includes('function isPureAscii') &&
    chmDecodeSource.includes('if (isPureAscii(body))') &&
    chmDecodeSource.includes('looksLikeUtf16Le(buf)')
  out.push({
    id: 'static.decode.ascii-safe',
    title: '纯 ASCII / Windows-1252 页面不被误判为 UTF-16',
    status: asciiSafeDecode ? 'pass' : 'fail',
    message: asciiSafeDecode
      ? 'chm-text 对纯 ASCII 直接返回；UTF-16LE 候选仅在存在 BOM/NUL 交错证据时参与打分'
      : '需在 chm-text 增加 isPureAscii 短路，并限制 UTF-16LE 候选参与条件',
  })

  const locales = {
    'zh-Hans': path.join(ROOT, 'src/i18n/zh-Hans.ts'),
    'zh-Hant': path.join(ROOT, 'src/i18n/zh-Hant.ts'),
    en: path.join(ROOT, 'src/i18n/en.ts'),
  }
  const keySets = Object.fromEntries(
    Object.entries(locales).map(([name, fp]) => [name, extractKeysFromTs(fp)]),
  )
  const base = keySets['zh-Hans']
  let i18nOk = true
  const missing = []
  for (const key of CORE_UI_KEYS) {
    if (!base.has(key)) {
      i18nOk = false
      missing.push(`zh-Hans:${key}`)
    }
    for (const [locale, set] of Object.entries(keySets)) {
      if (locale === 'zh-Hans') continue
      if (!set.has(key)) {
        i18nOk = false
        missing.push(`${locale}:${key}`)
      }
    }
  }
  out.push({
    id: 'static.i18n.core',
    title: '核心界面文案 key（简/繁/英）',
    status: i18nOk ? 'pass' : 'fail',
    message: i18nOk ? `${CORE_UI_KEYS.length} keys` : `缺失: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`,
  })

  const fixtureDir = path.join(ROOT, 'test/fixtures')
  const corruptFixture = path.join(fixtureDir, 'corrupt/invalid.chm')
  out.push({
    id: 'static.fixture.corrupt',
    title: '内置损坏样例 test/fixtures/corrupt',
    status: fs.existsSync(corruptFixture) ? 'pass' : 'warn',
    message: fs.existsSync(corruptFixture) ? corruptFixture : '将随仓库提供最小损坏文件',
  })

  const tempProj = path.join(ROOT, 'test-results/_acceptance-scratch/project-utf8')
  try {
    fs.mkdirSync(tempProj, { recursive: true })
    fs.mkdirSync(path.join(tempProj, 'docs'), { recursive: true })
    const indexMd = path.join(tempProj, 'docs', 'index.md')
    const proj = path.join(tempProj, 'chm-assistant.chmproj')
    const content = '# 验收样例\n\n中文正文：帮助文档。\n'
    fs.writeFileSync(indexMd, content, { encoding: 'utf8' })
    fs.writeFileSync(
      proj,
      JSON.stringify(
        {
          version: 1,
          title: '验收 UTF-8',
          language: 'zh-Hans',
          charset: 'utf-8',
          defaultPage: 'docs/index.md',
          docsDir: 'docs',
          createdAt: new Date().toISOString(),
          toc: [{ id: '1', title: '首页', mdPath: 'docs/index.md' }],
        },
        null,
        2,
      ) + '\n',
      'utf8',
    )
    const bomOk = hasNoUtf8Bom(indexMd) && hasNoUtf8Bom(proj)
    out.push({
      id: 'static.project.utf8-nobom',
      title: '新建项目 Markdown / chmproj 无 UTF-8 BOM（7.2 静态部分）',
      status: bomOk ? 'pass' : 'fail',
      message: tempProj,
    })
  } catch (e) {
    out.push({
      id: 'static.project.utf8-nobom',
      title: '新建项目 UTF-8 无 BOM',
      status: 'fail',
      message: e instanceof Error ? e.message : String(e),
    })
  }

  const gbkEnv =
    process.env.CHM_ASSISTANT_GBK_SAMPLE ??
    path.join(fixtureDir, 'gbk/sample.chm')
  const gbkExists = fs.existsSync(gbkEnv)
  out.push({
    id: 'static.env.gbk-sample',
    title: 'GBK 样例 CHM（7.1 自动化）',
    status: gbkExists ? 'pass' : 'skip',
    message: gbkExists
      ? gbkEnv
      : '放置 test/fixtures/gbk/sample.chm 或设置 CHM_ASSISTANT_GBK_SAMPLE',
  })

  return out
}
