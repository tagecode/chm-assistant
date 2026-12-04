import fs from 'node:fs'
import iconv from 'iconv-lite'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  pathHasNonAsciiSegments,
  removeCompileStagingRoot,
  resolveCompileWorkspace,
  STAGING_CHM_OUTPUT_NAME,
} from '../../electron/chm-build/compile-paths'
import { writeCompileTextFile } from '../../electron/chm-build/compile-encoding'
import { makeTempDir, removeTempDir } from '../helpers/temp-dir'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeTempDir(dir)
  }
})

describe('compile workspace and encoded output', () => {
  it('keeps an ASCII project in place and stages a project whose path is not ASCII', () => {
    const asciiRoot = makeTempDir('chm-ascii-')
    dirs.push(asciiRoot)
    const local = resolveCompileWorkspace(asciiRoot, 'chmcmd', path.join(asciiRoot, 'out.chm'))
    if (!pathHasNonAsciiSegments(asciiRoot)) {
      expect(local.staged).toBe(false)
      expect(local.buildDir).toBe(path.join(path.resolve(asciiRoot), '.chm-build'))
      expect(local.stagingRoot).toBeNull()
    }

    const base = makeTempDir('chm-cjk-')
    dirs.push(base)
    const cjkRoot = path.join(base, '帮助项目')
    fs.mkdirSync(cjkRoot)
    const staged = resolveCompileWorkspace(cjkRoot, 'hhc', path.join(cjkRoot, '手册.chm'))
    expect(staged.staged).toBe(true)
    expect(staged.stagingRoot).toBeTruthy()
    expect(path.basename(staged.compilerChmPath)).toBe(STAGING_CHM_OUTPUT_NAME)
    expect(pathHasNonAsciiSegments(staged.buildDir)).toBe(false)
    expect(pathHasNonAsciiSegments(staged.compilerChmPath)).toBe(false)

    fs.mkdirSync(staged.stagingRoot!, { recursive: true })
    fs.writeFileSync(path.join(staged.stagingRoot!, 'marker.txt'), 'x')
    removeCompileStagingRoot(staged.stagingRoot)
    expect(fs.existsSync(staged.stagingRoot!)).toBe(false)
  })

  it('writes UTF-8 without a BOM and round-trips GB18030', () => {
    const root = makeTempDir('chm-enc-')
    dirs.push(root)
    const utf8File = path.join(root, 'nested', 'page.html')
    writeCompileTextFile(utf8File, '<p>你好</p>', 'utf-8')
    const utf8 = fs.readFileSync(utf8File)
    expect(utf8.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(false)
    expect(utf8.toString('utf8')).toBe('<p>你好</p>')

    const gbkFile = path.join(root, 'page-gbk.html')
    writeCompileTextFile(gbkFile, '<p>帮助</p>', 'gb18030')
    expect(iconv.decode(fs.readFileSync(gbkFile), 'gb18030')).toBe('<p>帮助</p>')
  })
})
