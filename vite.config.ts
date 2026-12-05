import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'vite-plugin-electron/simple'

const srcPath = fileURLToPath(new URL('./src', import.meta.url))
const electronPath = fileURLToPath(new URL('./electron', import.meta.url))

/**
 * 应用外壳 CSP（仅构建产物注入，开发模式保持不变以兼容 Vite HMR）。
 * - 脚本只允许打包产物；样式允许内联（React style 属性 / Tailwind）。
 * - worker 允许 blob:（Monaco 内联 worker 通过 object URL 创建）。
 * - frame 只允许 chm:（阅读器 iframe）。
 */
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src chm:",
  "worker-src 'self' blob:",
  "media-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

function appCspPlugin(): Plugin {
  return {
    name: 'chm-app-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${APP_CSP}" />`,
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    appCspPlugin(),
    electron({
      main: {
        entry: 'electron/main.ts',
      },
      preload: {
        input: path.join(electronPath, 'preload.ts'),
      },
    }),
  ],
  resolve: {
    alias: {
      '@': srcPath,
    },
  },
})
