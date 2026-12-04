#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  channelFileName,
  keepUpdateFile,
  mergeUpdateDocuments,
  mergeUpdateInfoDir,
  parseUpdateYaml,
} from '../merge-update-info.mjs'

assert.equal(channelFileName('win', 'x64'), 'latest.yml')
assert.equal(channelFileName('mac', 'arm64'), 'latest-mac.yml')
assert.equal(channelFileName('linux', 'x64'), 'latest-linux.yml')
assert.equal(channelFileName('linux', 'arm64'), 'latest-linux-arm64.yml')

assert.equal(keepUpdateFile('win', 'CHM Assistant-v0.2.0-win-x64.exe'), true)
assert.equal(keepUpdateFile('win', 'CHM-Assistant-v0.2.0-win-x64-portable.exe'), false)
assert.equal(keepUpdateFile('mac', 'CHM-Assistant-v0.2.0-mac-arm64.dmg'), false)
assert.equal(keepUpdateFile('mac', 'CHM-Assistant-v0.2.0-mac-arm64.zip'), true)
assert.equal(keepUpdateFile('linux', 'CHM-Assistant-v0.2.0-linux-amd64.deb'), false)
assert.equal(keepUpdateFile('linux', 'CHM-Assistant-v0.2.0-linux-x86_64.AppImage'), true)

const parsed = parseUpdateYaml(`version: 0.2.0
files:
  - url: 'CHM Assistant-v0.2.0-win-x64.exe'
    sha512: 'abc+/= '
    size: 10
  - url: CHM-Assistant-v0.2.0-win-x64-portable.exe
    sha512: def
    size: 9
path: 'CHM Assistant-v0.2.0-win-x64.exe'
sha512: 'abc+/='
releaseDate: '2026-12-05T00:00:00.000Z'
`)
assert.equal(parsed.version, '0.2.0')
assert.equal(parsed.files.length, 2)
assert.equal(parsed.files[0].size, 10)

const merged = mergeUpdateDocuments([
  { platform: 'win', arch: 'x64', doc: parsed },
  {
    platform: 'mac',
    arch: 'arm64',
    doc: {
      version: '0.2.0',
      releaseDate: '2026-12-05T00:00:00.000Z',
      files: [{ url: 'CHM Assistant-v0.2.0-mac-arm64.zip', sha512: 'arm', size: 3 }],
    },
  },
  {
    platform: 'mac',
    arch: 'x64',
    doc: {
      version: '0.2.0',
      releaseDate: '2026-12-05T01:00:00.000Z',
      files: [
        { url: 'CHM-Assistant-v0.2.0-mac-x64.dmg', sha512: 'dmg', size: 4 },
        { url: 'CHM-Assistant-v0.2.0-mac-x64.zip', sha512: 'x64', size: 5 },
      ],
    },
  },
])

const byName = Object.fromEntries(merged.map((file) => [file.name, file.body]))
assert.match(byName['latest.yml'], /CHM-Assistant-v0\.2\.0-win-x64\.exe/)
assert.doesNotMatch(byName['latest.yml'], /portable/)
assert.match(byName['latest-mac.yml'], /mac-arm64\.zip/)
assert.match(byName['latest-mac.yml'], /mac-x64\.zip/)
assert.doesNotMatch(byName['latest-mac.yml'], /\.dmg/)
assert.match(byName['latest-mac.yml'], /2026-12-05T01:00:00\.000Z/)

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chm-update-'))
fs.writeFileSync(
  path.join(dir, 'update-info-linux-x64.yml'),
  `version: 0.2.0
files:
  - url: app.AppImage
    sha512: aa
    size: 1
  - url: app.deb
    sha512: bb
    size: 2
releaseDate: '2026-12-05T00:00:00.000Z'
`,
)
const written = mergeUpdateInfoDir(dir)
assert.deepEqual(written, ['latest-linux.yml'])
const linux = fs.readFileSync(path.join(dir, 'latest-linux.yml'), 'utf8')
assert.match(linux, /app\.AppImage/)
assert.doesNotMatch(linux, /app\.deb/)
fs.rmSync(dir, { recursive: true, force: true })

console.log('merge-update-info: ok')
