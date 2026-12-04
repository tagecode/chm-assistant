#!/usr/bin/env node
/**
 * CI / 指定架构打包：dist:prepare → compilers:stage → build → electron-builder --{platform} --{arch}
 *
 * 环境变量：
 *   CI_PLATFORM  mac | win | linux
 *   CI_ARCH      x64 | arm64
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const platform = process.env.CI_PLATFORM?.trim()
const arch = process.env.CI_ARCH?.trim()

if (!platform || !arch) {
  console.error('[ci-package] 需要环境变量 CI_PLATFORM 与 CI_ARCH')
  process.exit(1)
}

if (!['mac', 'win', 'linux'].includes(platform)) {
  console.error(`[ci-package] 无效 CI_PLATFORM: ${platform}`)
  process.exit(1)
}

if (!['x64', 'arm64'].includes(arch)) {
  console.error(`[ci-package] 无效 CI_ARCH: ${arch}`)
  process.exit(1)
}

const env = {
  ...process.env,
  NATIVE_REBUILD_ARCH: arch,
}

function run(cmd) {
  console.log(`[ci-package] ▶ ${cmd}`)
  execSync(cmd, { stdio: 'inherit', env, shell: true })
}

const iconFiles = [
  'build/icon.png',
  'build/icon.ico',
  'build/icon.icns',
  'build/icons/256x256.png',
]

for (const rel of iconFiles) {
  if (!fs.existsSync(path.join(process.cwd(), rel))) {
    console.error(`[ci-package] 缺少打包图标: ${rel}`)
    console.error('[ci-package] 请运行 pnpm run icons:generate（macOS 可生成 .icns），并提交 build/ 目录')
    process.exit(1)
  }
}

run('pnpm run dist:prepare')
run('pnpm run compilers:stage')
run('pnpm run build')
// 发布由 release workflow 统一上传。这里禁止 electron-builder 再推一次 GitHub Release。
run(`pnpm exec electron-builder --${platform} --${arch} --publish never`)

const releaseDir = path.join(process.cwd(), 'release')
const stagedDir = path.join(process.cwd(), 'release-out')
fs.mkdirSync(stagedDir, { recursive: true })
const installerRe = /^CHM Assistant-v\d.*\.(dmg|zip|exe|AppImage|deb)$/
const staged = []
for (const name of fs.readdirSync(releaseDir)) {
  const full = path.join(releaseDir, name)
  if (!fs.statSync(full).isFile() || !installerRe.test(name)) {
    continue
  }
  const destName = name.replace(/ /g, '-')
  const dest = path.join(stagedDir, destName)
  if (fs.existsSync(dest)) {
    console.error(`[ci-package] 重复的安装包文件名: ${destName}`)
    process.exit(1)
  }
  fs.copyFileSync(full, dest)
  staged.push(destName)
  console.log(`[ci-package] stage ${destName}`)
}

const ymlNames = fs
  .readdirSync(releaseDir)
  .filter((name) => /^latest.*\.yml$/.test(name) && fs.statSync(path.join(releaseDir, name)).isFile())
if (ymlNames.length !== 1) {
  console.error(
    `[ci-package] 期望 1 个 latest*.yml，实际 ${ymlNames.length}: ${ymlNames.join(', ') || '(空)'}`,
  )
  process.exit(1)
}
const ymlDest = path.join(stagedDir, `update-info-${platform}-${arch}.yml`)
fs.copyFileSync(path.join(releaseDir, ymlNames[0]), ymlDest)
console.log(`[ci-package] stage update-info-${platform}-${arch}.yml <= ${ymlNames[0]}`)

for (const name of fs.readdirSync(releaseDir)) {
  if (!name.endsWith('.blockmap')) continue
  const full = path.join(releaseDir, name)
  if (!fs.statSync(full).isFile()) continue
  const destName = name.replace(/ /g, '-')
  fs.copyFileSync(full, path.join(stagedDir, destName))
  console.log(`[ci-package] stage ${destName}`)
}

const expected = 2
if (staged.length !== expected) {
  console.error(
    `[ci-package] 期望 ${expected} 个安装包，实际 ${staged.length}: ${staged.join(', ') || '(空)'}`,
  )
  process.exit(1)
}

console.log(`[ci-package] done: ${platform}-${arch}`)
