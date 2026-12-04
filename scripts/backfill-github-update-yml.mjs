#!/usr/bin/env node
/**
 * 给已经发布、但没有 latest*.yml 的 GitHub Release 补自动更新清单。
 *
 *   node scripts/backfill-github-update-yml.mjs <asset-dir> --version 0.2.0 --date 2026-12-05T00:00:00.000Z --out <dir>
 *   GH_TOKEN=... node scripts/backfill-github-update-yml.mjs --github-tag v0.2.0 --out <dir>
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { mergeUpdateDocuments } from './merge-update-info.mjs'

function sha512File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512')
    const stream = fs.createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('base64')))
  })
}

function classify(name) {
  if (/-win-x64\.exe$/i.test(name) && !/-portable\.exe$/i.test(name)) {
    return { platform: 'win', arch: 'x64' }
  }
  if (/-mac-arm64\.zip$/i.test(name)) return { platform: 'mac', arch: 'arm64' }
  if (/-mac-x64\.zip$/i.test(name)) return { platform: 'mac', arch: 'x64' }
  if (/-linux-(x86_64|x64)\.AppImage$/i.test(name)) return { platform: 'linux', arch: 'x64' }
  if (/-linux-arm64\.AppImage$/i.test(name)) return { platform: 'linux', arch: 'arm64' }
  return null
}

function argValue(flag) {
  const index = process.argv.indexOf(flag)
  return index === -1 ? '' : (process.argv[index + 1] ?? '')
}

function addFile(groups, kind, version, releaseDate, file) {
  const key = `${kind.platform}-${kind.arch}`
  const doc = groups.get(key) ?? {
    platform: kind.platform,
    arch: kind.arch,
    doc: { version, releaseDate, files: [] },
  }
  doc.doc.files.push(file)
  groups.set(key, doc)
}

async function hashDownload(url, headers) {
  const response = await fetch(url, { headers, redirect: 'follow' })
  if (!response.ok || !response.body) {
    throw new Error(`下载失败 ${response.status}`)
  }
  const hash = crypto.createHash('sha512')
  let size = 0
  let reported = 0
  for await (const chunk of response.body) {
    hash.update(chunk)
    size += chunk.length
    if (size - reported >= 20 * 1024 * 1024) {
      reported = size
      console.log(`[backfill-github-update-yml] ... ${size}`)
    }
  }
  return { sha512: hash.digest('base64'), size }
}

const tag = argValue('--github-tag')
const assetDir = process.argv[2]?.startsWith('--') ? '' : process.argv[2]
const versionFlag = argValue('--version')
let releaseDate = argValue('--date')
const outDir = argValue('--out') || assetDir

if (!tag && (!assetDir || !versionFlag)) {
  console.error(
    '[backfill-github-update-yml] 用法: node scripts/backfill-github-update-yml.mjs <asset-dir> --version 0.2.0 [--date ISO] [--out dir]',
  )
  console.error(
    '[backfill-github-update-yml]    或: GH_TOKEN=... node scripts/backfill-github-update-yml.mjs --github-tag v0.2.0 --out <dir>',
  )
  process.exit(1)
}

const groups = new Map()
let version = versionFlag

if (tag) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (!token) {
    console.error('[backfill-github-update-yml] --github-tag 需要 GH_TOKEN')
    process.exit(1)
  }
  if (!outDir) {
    console.error('[backfill-github-update-yml] --github-tag 需要 --out')
    process.exit(1)
  }
  version = versionFlag || tag.replace(/^v/, '')
  const apiHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'chm-assistant-backfill',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const releaseResponse = await fetch(
    `https://api.github.com/repos/tagecode/chm-assistant/releases/tags/${tag}`,
    { headers: apiHeaders },
  )
  if (!releaseResponse.ok) {
    console.error(`[backfill-github-update-yml] 读取 ${tag} 失败: ${releaseResponse.status}`)
    process.exit(1)
  }
  const release = await releaseResponse.json()
  if (!releaseDate) releaseDate = release.published_at || ''
  const downloadHeaders = { ...apiHeaders, Accept: 'application/octet-stream' }
  for (const asset of release.assets ?? []) {
    const kind = classify(asset.name)
    if (!kind) continue
    console.log(`[backfill-github-update-yml] download ${asset.name}`)
    const hashed = await hashDownload(asset.url, downloadHeaders)
    if (hashed.size !== asset.size) {
      throw new Error(`${asset.name} 大小不符: ${hashed.size} / ${asset.size}`)
    }
    addFile(groups, kind, version, releaseDate, { url: asset.name, ...hashed })
    console.log(`[backfill-github-update-yml] ${asset.name} ${hashed.size}`)
  }
} else {
  for (const name of fs.readdirSync(assetDir)) {
    const kind = classify(name)
    if (!kind) continue
    const full = path.join(assetDir, name)
    if (!fs.statSync(full).isFile()) continue
    const sha512 = await sha512File(full)
    const size = fs.statSync(full).size
    addFile(groups, kind, version, releaseDate, { url: name, sha512, size })
    console.log(`[backfill-github-update-yml] ${name} ${size}`)
  }
}

const written = mergeUpdateDocuments([...groups.values()])
fs.mkdirSync(outDir, { recursive: true })
for (const file of written) {
  const dest = path.join(outDir, file.name)
  fs.writeFileSync(dest, file.body)
  console.log(`[backfill-github-update-yml] wrote ${dest}`)
}
