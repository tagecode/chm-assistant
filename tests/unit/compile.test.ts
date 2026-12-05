import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  defaultFontForCharset,
  encodingLabel,
  resolveCompileEncodingProfile,
  resolveHhpCharset,
  validateLegacyEncodingCompile,
} from '../../electron/chm-build/compile-encoding'
import {
  isAsciiPathSegment,
  needsCompilerAsciiStaging,
  pathHasNonAsciiSegments,
  validateCompileTempDir,
} from '../../electron/chm-build/compile-paths'
import {
  compilerOutputIndicatesFailure,
  pickCompilerErrorLine,
} from '../../electron/chm-build/compiler-output'
import { generateHhc, generateHhcWithLineMap } from '../../electron/chm-build/hhc-generator'
import { generateHhk, generateHhkWithLineMap } from '../../electron/chm-build/hhk-generator'
import {
  formatHhpInputPath,
  generateHhp,
  resolveChmCompilerPathProfile,
} from '../../electron/chm-build/hhp-generator'
import { markdownToHtmlBody, wrapHtmlDocument } from '../../electron/chm-build/md-to-html'
import { parseCompilerLogLine } from '../../electron/chm-build/parse-compiler-log'
import { sanitizeDirName } from '../../electron/project-docs'
import {
  decodeResourceRef,
  extractMarkdownResourceRefs,
  mdRelToBuildHtmlRel,
  toBuildSafeResourceRel,
} from '../../electron/project-resources'
import { locateTocNode } from '../../electron/project-toc'
import type { ChmProjectConfig, ProjectTocNode } from '../../src/shared/project'

function projectConfig(language: string): ChmProjectConfig {
  return {
    version: 1,
    title: '手册 <1>',
    language,
    charset: 'utf-8',
    defaultPage: 'docs/index.md',
    createdAt: '2026-01-01T00:00:00.000Z',
    toc: [],
  }
}

describe('compile encoding profiles', () => {
  it('uses UTF-8 unless Windows viewer compatibility is requested', () => {
    const utf8 = resolveCompileEncodingProfile('zh-Hans', false)
    expect(utf8).toMatchObject({
      encoding: 'utf-8',
      charset: '65001',
      htmlMetaCharset: 'UTF-8',
      htmlLang: 'zh-CN',
    })
    expect(encodingLabel(utf8)).toBe('UTF-8 (65001)')

    const gbk = resolveCompileEncodingProfile('zh-Hans', true)
    expect(gbk).toMatchObject({ encoding: 'gb18030', charset: '936', htmlLang: 'zh-CN' })
    expect(encodingLabel(gbk)).toBe('GBK (936)')

    const big5 = resolveCompileEncodingProfile('zh-Hant', true)
    expect(big5).toMatchObject({ encoding: 'cp950', charset: '950', htmlLang: 'zh-TW' })
    expect(encodingLabel(big5)).toBe('Big5 (950)')
    expect(resolveCompileEncodingProfile('en', true).htmlLang).toBe('en')
  })

  it('writes Charset only for chmcmd and picks a CJK default font', () => {
    const utf8 = resolveCompileEncodingProfile('zh-Hans', false)
    expect(resolveHhpCharset(utf8, 'chmcmd')).toBe('65001')
    expect(resolveHhpCharset(utf8, 'hhc')).toBeUndefined()
    expect(defaultFontForCharset('936')).toContain('YaHei')
    expect(defaultFontForCharset('950')).toContain('JhengHei')
    expect(defaultFontForCharset('65001')).toBeUndefined()
  })

  it('rejects legacy encodings when chmcmd cannot compile them', () => {
    const gbk = resolveCompileEncodingProfile('zh-Hans', true)
    expect(validateLegacyEncodingCompile(gbk, 'hhc')).toEqual({ ok: true })
    const utf8 = resolveCompileEncodingProfile('zh-Hans', false)
    expect(validateLegacyEncodingCompile(utf8, 'chmcmd')).toEqual({ ok: true })
    if (process.platform !== 'win32') {
      const blocked = validateLegacyEncodingCompile(gbk, 'chmcmd')
      expect(blocked.ok).toBe(false)
    }
  })
})

describe('compile paths', () => {
  it('treats ASCII segments as safe and CJK or reserved characters as unsafe', () => {
    expect(isAsciiPathSegment('docs')).toBe(true)
    expect(isAsciiPathSegment('C:')).toBe(true)
    expect(isAsciiPathSegment('帮助')).toBe(false)
    expect(isAsciiPathSegment('a<b')).toBe(false)
    expect(isAsciiPathSegment('')).toBe(false)
  })

  it('detects a non-ASCII path segment and validates the temp directory', () => {
    const ascii = path.join(path.parse(process.cwd()).root, 'chm-assistant-test')
    const cjk = path.join(ascii, '帮助')
    expect(pathHasNonAsciiSegments(cjk)).toBe(true)
    expect(needsCompilerAsciiStaging([ascii, cjk])).toBe(true)
    expect(needsCompilerAsciiStaging([ascii])).toBe(pathHasNonAsciiSegments(ascii))
    expect(validateCompileTempDir('')).toEqual({ ok: true, path: '' })
    expect(validateCompileTempDir(cjk)).toEqual({ ok: false, code: 'non_ascii' })
  })
})

describe('compiler output and logs', () => {
  it('treats HHC failures and chmcmd Error lines as failures', () => {
    expect(compilerOutputIndicatesFailure('HHC5003: missing', '')).toBe(true)
    expect(compilerOutputIndicatesFailure('Note: compiled', 'Warning: extra')).toBe(false)
    expect(compilerOutputIndicatesFailure('', 'Error: seems corrupt')).toBe(true)
    expect(
      pickCompilerErrorLine('HHC0000: ignored\nHHC5003: boom', 'Error: last'),
    ).toBe('HHC5003: boom')
    expect(pickCompilerErrorLine('', 'Error: last')).toBe('Error: last')
    expect(pickCompilerErrorLine('ok', 'HHC5010: gone')).toBe('HHC5010: gone')
    expect(pickCompilerErrorLine('Note: fine', '')).toBeNull()
  })

  it('extracts a source file and line from hhc output', () => {
    const line = parseCompilerLogLine(
      'docs/index.html(12) : error HHC5003: cannot open',
      { rootPath: 'D:\\proj', buildDir: 'D:\\proj\\.chm-build' },
    )
    expect(line.level).toBe('error')
    expect(line.sourcePath).toBe('docs/index.md')
    expect(line.line).toBe(12)
  })

  it('maps generated .hhc line numbers back to markdown paths', () => {
    const toc: ProjectTocNode[] = [
      {
        id: '1',
        title: 'A',
        mdPath: 'docs/a.md',
        children: [{ id: '2', title: '子页', mdPath: 'docs/子页.md' }],
      },
    ]
    const mdToHtml = (md: string) => md.replace(/\.md$/i, '.html')
    const { text, lineMap } = generateHhcWithLineMap(toc, mdToHtml)
    expect(text).toBe(generateHhc(toc, mdToHtml))
    expect([...lineMap.values()].sort()).toEqual(['docs/a.md', 'docs/子页.md'])

    const targetLine =
      text.split('\n').findIndex((line) => line.includes('docs/a.html')) + 1
    expect(lineMap.get(targetLine)).toBe('docs/a.md')

    const parsed = parseCompilerLogLine(
      `toc.hhc(${targetLine}) : error HHC5003: cannot open`,
      {
        rootPath: 'D:\\proj',
        buildDir: 'D:\\proj\\.chm-build',
        navLineMaps: { 'toc.hhc': lineMap },
      },
    )
    expect(parsed.level).toBe('error')
    expect(parsed.sourcePath).toBe('docs/a.md')
    expect(parsed.line).toBeUndefined()

    const hhk = generateHhkWithLineMap(toc, mdToHtml)
    expect(hhk.text).toBe(generateHhk(toc, mdToHtml))
    expect([...hhk.lineMap.values()].sort()).toEqual(['docs/a.md', 'docs/子页.md'])
  })
})

describe('project file generators', () => {
  const buildDir = path.join(path.parse(process.cwd()).root, 'build')
  const toc: ProjectTocNode[] = [
    {
      id: '1',
      title: 'A & B',
      mdPath: 'docs/a.md',
      children: [{ id: '2', title: '子页', mdPath: 'docs/子页.md' }],
    },
  ]

  it('emits an hhp for chmcmd with a language id and charset', () => {
    const profile = resolveChmCompilerPathProfile(buildDir, buildDir, 'chmcmd')
    const hhp = generateHhp(projectConfig('zh-Hant'), {
      buildDir,
      compiledFile: path.join(buildDir, 'out.chm'),
      contentsFile: path.join(buildDir, 'toc.hhc'),
      indexFile: path.join(buildDir, 'index.hhk'),
      defaultTopicHtml: path.join(buildDir, 'docs', 'index.html'),
      htmlFiles: [path.join(buildDir, 'docs', 'index.html')],
      profile,
      hhpCharset: '65001',
    })
    expect(hhp).toContain('Language=0x404')
    expect(hhp).toContain('Charset=65001')
    expect(hhp).toContain('Title=手册 <1>')
    expect(hhp).toContain('Default Topic=docs/index.html')
    expect(hhp).not.toContain('\\')

    const hans = generateHhp(projectConfig('zh-Hans'), {
      buildDir,
      compiledFile: path.join(buildDir, 'out.chm'),
      contentsFile: path.join(buildDir, 'toc.hhc'),
      indexFile: path.join(buildDir, 'index.hhk'),
      defaultTopicHtml: path.join(buildDir, 'docs', 'index.html'),
      htmlFiles: [],
      profile,
    })
    expect(hans).toContain('Language=0x804')
    const english = generateHhp(projectConfig('en'), {
      buildDir,
      compiledFile: path.join(buildDir, 'out.chm'),
      contentsFile: path.join(buildDir, 'toc.hhc'),
      indexFile: path.join(buildDir, 'index.hhk'),
      defaultTopicHtml: path.join(buildDir, 'docs', 'index.html'),
      htmlFiles: [],
      profile,
    })
    expect(english).toContain('Language=0x409')
  })

  it('formats hhc paths with backslashes', () => {
    const profile = {
      kind: 'hhc' as const,
      hhpPathBaseDir: buildDir,
      navLocalBaseDir: buildDir,
      compilerWorkingDir: buildDir,
      pathStyle: 'win32' as const,
    }
    expect(formatHhpInputPath(profile, buildDir, path.join(buildDir, 'docs', 'a.html'))).toBe(
      'docs\\a.html',
    )
  })

  it('escapes titles in hhc and sorts hhk entries', () => {
    const hhc = generateHhc(toc, (md) => md.replace(/\.md$/i, '.html'))
    expect(hhc).toContain('value="A &amp; B"')
    expect(hhc).toContain('docs/a.html')
    const hhk = generateHhk(toc, (md) => md.replace(/\.md$/i, '.html'))
    expect(hhk).toContain('A &amp; B')
    expect(hhk).toContain('子页')
    expect(hhk.indexOf('A &amp; B')).not.toBe(hhk.indexOf('子页'))
  })
  it('reflects toc reordering (drag) in the generated hhc', () => {
    const dragged: ProjectTocNode[] = [
      { id: 'b', title: 'B', mdPath: 'docs/b.md' },
      { id: 'a', title: 'A', mdPath: 'docs/a.md' },
    ]
    const hhc = generateHhc(dragged, (md) => md.replace(/\.md$/i, '.html'))
    expect(hhc.indexOf('docs/b.html')).toBeLessThan(hhc.indexOf('docs/a.html'))
  })
})

describe('markdown compile helpers', () => {
  it('renders markdown and escapes the document title', () => {
    const body = markdownToHtmlBody('# 你好\n\n- 一\n')
    expect(body).toContain('<h1>你好</h1>')
    expect(body).toContain('<li>一</li>')
    const html = wrapHtmlDocument('<script>', '<p>正文</p>', { lang: 'zh-CN' })
    expect(html).toContain('<title>&lt;script&gt;</title>')
    expect(html).toContain('charset="UTF-8"')
    expect(html).toContain('lang="zh-CN"')
  })

  it('rewrites unsafe build paths and extracts local resource refs', () => {
    expect(mdRelToBuildHtmlRel('docs/index.md')).toBe('docs/index.html')
    const safe = toBuildSafeResourceRel('docs/插图.png')
    expect(safe.startsWith('docs/_')).toBe(true)
    expect(safe.endsWith('.png')).toBe(true)
    expect(safe).not.toContain('插图')
    expect(
      extractMarkdownResourceRefs('![图](./a.png) [外链](https://example.com/a) [锚](#s)'),
    ).toEqual(['./a.png'])
    expect(decodeResourceRef('%E6%8F%92%E5%9B%BE.png')).toBe('插图.png')
  })

  it('sanitizes folder names and locates a toc node', () => {
    expect(sanitizeDirName(' 章节/一 ')).toBe('章节_一')
    expect(sanitizeDirName('   ')).toBe('folder')
    const nodes: ProjectTocNode[] = [
      {
        id: 'root',
        title: '根',
        children: [{ id: 'child', title: '子', mdPath: 'docs/a.md' }],
      },
    ]
    expect(locateTocNode(nodes, 'child')?.node.mdPath).toBe('docs/a.md')
    expect(locateTocNode(nodes, 'missing')).toBeNull()
  })
})
