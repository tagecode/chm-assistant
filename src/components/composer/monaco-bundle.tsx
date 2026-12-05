import Editor, { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/editor/editor.all.js'
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker&inline'

/**
 * Monaco 本地打包入口。
 *
 * 之前 `@monaco-editor/react` 默认从 jsdelivr CDN 拉 monaco，离线/内网环境编辑器空白；
 * 这里显式把 monaco 与 editor worker 打进 bundle，并交给 loader 使用。
 *
 * 只引入 editor.all（编辑器能力）+ markdown 基础语法，避免把 ts/html/css/json
 * 语言服务及其 worker 一并打进桌面安装包（能省约 9MB）。
 *
 * worker 用 `?worker&inline`：生产环境走 file:// 加载，Chromium 不允许从 file://
 * 构造独立 worker 文件（origin 'null'），内联成 blob/data URL 才能正常工作。
 */
const environment = {
  getWorker() {
    return new EditorWorker()
  },
}
;(self as unknown as { MonacoEnvironment: typeof environment }).MonacoEnvironment =
  environment

loader.config({ monaco })

export default Editor
