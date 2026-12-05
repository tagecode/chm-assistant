import iconv from 'iconv-lite'
import { describe, expect, it } from 'vitest'

import { pickFirstHhcPath, parseHhcToTree } from '../../electron/chm-hhc'
import { flattenTocLinks, pickFirstHhkPath } from '../../electron/chm-hhk'
import { normalizeChmInternalPath } from '../../electron/chm-path'
import { findSystemInternalPath, parseChmSystem } from '../../electron/chm-system'
import {
  decodeChmNavText,
  decodeChmText,
  detectEncodingHeuristic,
  extractHtmlTitle,
  htmlToPlainText,
  sniffHtmlCharset,
} from '../../electron/chm-text'

function systemEntry(code: number, text: string): Buffer {
  const data = Buffer.from(`${text}\0`, 'utf8')
  const head = Buffer.alloc(4)
  head.writeUInt16LE(code, 0)
  head.writeUInt16LE(data.length, 2)
  return Buffer.concat([head, data])
}

describe('CHM path and charset sniffing', () => {
  it('normalizes internal paths to a leading slash', () => {
    expect(normalizeChmInternalPath('docs\\a.html')).toBe('/docs/a.html')
    expect(normalizeChmInternalPath('/docs/a.html')).toBe('/docs/a.html')
  })

  it('reads a charset from the HTML head', () => {
    const buf = Buffer.from('<meta charset="gb2312">', 'latin1')
    expect(sniffHtmlCharset(buf)).toBe('gb2312')
    expect(sniffHtmlCharset(Buffer.from('<html></html>'))).toBeNull()
  })
})

describe('CHM text decoding', () => {
  it('keeps valid UTF-8 Chinese text', () => {
    const buf = Buffer.from('<p>你好世界</p>', 'utf8')
    expect(detectEncodingHeuristic(buf, true)).toBe('utf-8')
    expect(decodeChmText(buf, 'auto', true)).toContain('你好世界')
  })

  it('decodes GB2312 HTML when the meta charset says so', () => {
    const html = iconv.encode(
      '<html><head><meta charset="gb2312"></head><body>帮助文档</body></html>',
      'gb18030',
    )
    expect(detectEncodingHeuristic(html, true)).toBe('gb18030')
    expect(decodeChmText(html, 'auto', true)).toContain('帮助文档')
    expect(decodeChmText(html, 'gb18030', true)).toContain('帮助文档')
  })

  it('decodes GBK pages without a meta tag in auto mode', () => {
    const html = iconv.encode('<html><body>帮助文档</body></html>', 'gb18030')
    expect(decodeChmText(html, 'auto', true)).toContain('帮助文档')
    expect(decodeChmNavText(html, 'auto')).toContain('帮助文档')
  })

  it('keeps ASCII pages declared as Windows-1252 intact (7-zip.chm regression)', () => {
    // 取自 C:\Program Files\7-Zip\7-zip.chm 的页面：纯 ASCII，meta 声明 Windows-1252。
    // 旧逻辑会把 ASCII 字节对按 UTF-16LE 解释成大量汉字，导致整页乱码。
    const html = Buffer.from(
      [
        '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 3.2 Final//EN">',
        '<HTML><HEAD><META http-equiv="Content-Type" content="text/html; charset=Windows-1252">',
        '<TITLE>x (Extract with full paths) command</TITLE></HEAD>',
        '<BODY><H1>x (Extract with full paths) command</H1>',
        '<P>Extracts files from an archive with their full paths.</P></BODY></HTML>',
      ].join('\r\n'),
      'latin1',
    )
    for (const decoded of [
      decodeChmText(html, 'auto', true),
      decodeChmNavText(html, 'auto'),
    ]) {
      expect(decoded).toContain('Extract with full paths')
      expect(decoded).toContain('command')
      // 不应出现任何非 ASCII 字符（尤其是汉字）
      expect(/[^\u0000-\u007f]/.test(decoded)).toBe(false)
    }
  })

  it('decodes non-ASCII Windows-1252 text per its meta charset', () => {
    const html = Buffer.concat([
      Buffer.from('<html><head><meta charset="windows-1252"></head><body>Caf', 'latin1'),
      Buffer.from([0xe9]),
      Buffer.from('</body></html>', 'latin1'),
    ])
    expect(decodeChmText(html, 'auto', true)).toContain('Café')
  })

  it('decodes UTF-16 LE navigation written by hhc.exe', () => {
    const text = '<UL><LI>目录</LI></UL>'
    const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
    expect(decodeChmNavText(buf, 'auto')).toContain('目录')
  })

  it('strips scripts when converting HTML to plain text and prefers the title', () => {
    const html = '<html><head><title> 章节一 </title><style>p{}</style></head><body><script>secret()</script><h1>备用</h1><p>正文</p></body></html>'
    const plain = htmlToPlainText(html)
    expect(plain).toContain('章节一')
    expect(plain).toContain('备用')
    expect(plain).toContain('正文')
    expect(plain).not.toContain('secret')
    expect(extractHtmlTitle(html)).toBe('章节一')
    expect(extractHtmlTitle('<html><body><h1>只有标题</h1></body></html>')).toBe('只有标题')
    expect(extractHtmlTitle('<html></html>')).toBeNull()
  })
})

describe('CHM navigation trees', () => {
  const hhc = `<!DOCTYPE HTML><HTML><BODY><UL>
    <LI><OBJECT type="text/sitemap">
      <param name="Name" value="入门">
      <param name="Local" value="intro.html#start">
    </OBJECT>
      <UL>
        <LI><OBJECT type="text/sitemap">
          <param name="Name" value="安装">
          <param name="Local" value="setup.html">
        </OBJECT></LI>
      </UL>
    </LI>
  </UL></BODY></HTML>`

  it('parses .hhc into a tree with fragments', () => {
    const tree = parseHhcToTree(hhc, '/toc.hhc', () => null, 'utf-8')
    expect(tree).toHaveLength(1)
    expect(tree[0]).toMatchObject({
      title: '入门',
      path: '/intro.html',
      fragment: 'start',
    })
    expect(tree[0]?.children?.[0]).toMatchObject({
      title: '安装',
      path: '/setup.html',
    })
  })

  it('flattens links and picks the first nav file', () => {
    const tree = parseHhcToTree(hhc, '/toc.hhc', () => null, 'utf-8')
    const titles = flattenTocLinks(tree).map((n) => n.title)
    expect(titles).toEqual(
      ['安装', '入门'].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    )
    expect(pickFirstHhcPath(['/b.hhc', '/a.HHC', '/index.html'])).toBe('/a.HHC')
    expect(pickFirstHhkPath(['/z.hhk', '/a.hhk'])).toBe('/a.hhk')
    expect(pickFirstHhcPath(['/index.html'])).toBeNull()
  })
})

describe('#SYSTEM stream', () => {
  it('reads contents, index, default topic, and title', () => {
    const buf = Buffer.concat([
      Buffer.alloc(4),
      systemEntry(0, 'contents.hhc'),
      systemEntry(1, 'index.hhk'),
      systemEntry(2, 'docs/index.html'),
      systemEntry(3, '产品手册'),
    ])
    expect(parseChmSystem(buf, 'utf-8')).toEqual({
      contentsFile: 'contents.hhc',
      indexFile: 'index.hhk',
      defaultTopic: 'docs/index.html',
      title: '产品手册',
    })
    expect(parseChmSystem(Buffer.alloc(2))).toEqual({})
  })

  it('finds the internal #SYSTEM path', () => {
    expect(findSystemInternalPath(['/index.html', '/#SYSTEM'])).toBe('/#SYSTEM')
    expect(findSystemInternalPath(['/#WINDOWS'])).toBeNull()
  })
})
