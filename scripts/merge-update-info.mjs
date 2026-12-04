#!/usr/bin/env node
/**
 * 把各平台 electron-builder 的 latest*.yml 合并成 electron-updater 要的渠道文件。
 *
 *   node scripts/merge-update-info.mjs <artifacts-dir>
 *
 * 输入：update-info-<platform>-<arch>.yml
 * 输出：latest.yml、latest-mac.yml、latest-linux.yml、latest-linux-arm64.yml
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function unquoteYaml(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function parseUpdateYaml(text) {
  const doc = { version: '', releaseDate: '', files: [] }
  let current = null
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    const indent = raw.match(/^ */)?.[0].length ?? 0
    const line = raw.trim()
    if (indent === 0 && line.startsWith('version:')) {
      doc.version = unquoteYaml(line.slice('version:'.length))
      current = null
      continue
    }
    if (indent === 0 && line.startsWith('releaseDate:')) {
      doc.releaseDate = unquoteYaml(line.slice('releaseDate:'.length))
      current = null
      continue
    }
    if (line.startsWith('- url:')) {
      current = { url: unquoteYaml(line.slice('- url:'.length)) }
      doc.files.push(current)
      continue
    }
    if (!current || indent === 0) continue
    if (line.startsWith('sha512:')) current.sha512 = unquoteYaml(line.slice('sha512:'.length))
    else if (line.startsWith('size:')) current.size = Number(line.slice('size:'.length).trim())
    else if (line.startsWith('blockMapSize:')) {
      current.blockMapSize = Number(line.slice('blockMapSize:'.length).trim())
    }
  }
  return doc
}

export function yamlQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`
}

export function renderUpdateYaml(doc) {
  const lines = [`version: ${doc.version}`, 'files:']
  for (const file of doc.files) {
    lines.push(`  - url: ${yamlQuote(file.url)}`)
    lines.push(`    sha512: ${yamlQuote(file.sha512)}`)
    if (Number.isFinite(file.size)) lines.push(`    size: ${file.size}`)
    if (Number.isFinite(file.blockMapSize)) lines.push(`    blockMapSize: ${file.blockMapSize}`)
  }
  const primary = doc.files[0]
  lines.push(`path: ${yamlQuote(primary.url)}`)
  lines.push(`sha512: ${yamlQuote(primary.sha512)}`)
  if (doc.releaseDate) lines.push(`releaseDate: ${yamlQuote(doc.releaseDate)}`)
  lines.push('')
  return lines.join('\n')
}

export function channelFileName(platform, arch) {
  if (platform === 'win') return 'latest.yml'
  if (platform === 'mac') return 'latest-mac.yml'
  if (platform === 'linux' && arch === 'arm64') return 'latest-linux-arm64.yml'
  if (platform === 'linux') return 'latest-linux.yml'
  throw new Error(`未知平台: ${platform}`)
}

export function keepUpdateFile(platform, url) {
  const name = url.replace(/ /g, '-')
  if (platform === 'win') return /-win-x64\.exe$/i.test(name) && !/-portable\.exe$/i.test(name)
  if (platform === 'mac') return name.endsWith('.zip')
  if (platform === 'linux') return name.endsWith('.AppImage')
  return false
}

export function mergeUpdateDocuments(items) {
  const groups = new Map()
  for (const item of items) {
    const name = channelFileName(item.platform, item.arch)
    const files = item.doc.files
      .map((file) => ({ ...file, url: file.url.replace(/ /g, '-') }))
      .filter((file) => file.sha512 && keepUpdateFile(item.platform, file.url))
    if (files.length === 0) {
      throw new Error(`${item.platform}-${item.arch} 没有可用于自动更新的文件`)
    }
    let group = groups.get(name)
    if (!group) {
      group = { version: item.doc.version, releaseDate: item.doc.releaseDate || '', files: [] }
      groups.set(name, group)
    }
    if (item.doc.version && group.version && item.doc.version !== group.version) {
      throw new Error(`${name} 版本不一致: ${group.version} / ${item.doc.version}`)
    }
    if (!group.version) group.version = item.doc.version
    if (item.doc.releaseDate && item.doc.releaseDate > group.releaseDate) {
      group.releaseDate = item.doc.releaseDate
    }
    for (const file of files) {
      if (!group.files.some((existing) => existing.url === file.url)) group.files.push(file)
    }
  }
  return [...groups.entries()].map(([name, doc]) => {
    if (!doc.version) throw new Error(`${name} 缺少 version`)
    if (doc.files.length === 0) throw new Error(`${name} 没有文件`)
    return { name, body: renderUpdateYaml(doc) }
  })
}

function stagedName(fileName) {
  const match = /^update-info-(mac|win|linux)-(x64|arm64)\.yml$/.exec(fileName)
  if (!match) return null
  return { platform: match[1], arch: match[2] }
}

export function mergeUpdateInfoDir(dir) {
  const items = []
  for (const name of fs.readdirSync(dir)) {
    const staged = stagedName(name)
    if (!staged) continue
    const text = fs.readFileSync(path.join(dir, name), 'utf8')
    items.push({ ...staged, doc: parseUpdateYaml(text) })
  }
  if (items.length === 0) {
    throw new Error(`在 ${dir} 没找到 update-info-*.yml`)
  }
  const written = []
  for (const file of mergeUpdateDocuments(items)) {
    fs.writeFileSync(path.join(dir, file.name), file.body)
    written.push(file.name)
  }
  return written
}

function isDirectRun() {
  const entry = process.argv[1]
  if (!entry) return false
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url))
}

if (isDirectRun()) {
  const dir = process.argv[2]
  if (!dir) {
    console.error('[merge-update-info] 用法: node scripts/merge-update-info.mjs <artifacts-dir>')
    process.exit(1)
  }
  const written = mergeUpdateInfoDir(path.resolve(dir))
  for (const name of written) console.log(`[merge-update-info] ${name}`)
}
