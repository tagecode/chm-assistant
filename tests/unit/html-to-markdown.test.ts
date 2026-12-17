import { describe, expect, it } from 'vitest'

import { htmlToMarkdown } from '../../src/lib/html-to-markdown'

describe('htmlToMarkdown', () => {
  it('converts headings, paragraphs, emphasis and inline code', () => {
    const { title, markdown } = htmlToMarkdown(`
      <html><head><title>页面 标题</title></head><body>
        <h1>总览</h1>
        <p>包含 <strong>加粗</strong>、<em>斜体</em> 与 <code>a*b</code> 的段落。</p>
        <h2>第二节</h2>
        <p>第二段。</p>
      </body></html>
    `)
    expect(title).toBe('页面 标题')
    expect(markdown).toContain('# 总览')
    expect(markdown).toContain('**加粗**')
    expect(markdown).toContain('*斜体*')
    expect(markdown).toContain('`a\\*b`'.replace('\\*', '*'))
    expect(markdown).toContain('## 第二节')
    expect(markdown.trim().split('\n\n').length).toBeGreaterThanOrEqual(4)
  })

  it('rewrites links and images via resolveRef and keeps external refs', () => {
    const html =
      '<body><p><a href="guide.htm#intro">指南</a> <a href="https://example.com">外链</a> <img src="images/logo.png" alt="标志"></p></body>'
    const { markdown } = htmlToMarkdown(html, {
      resolveRef: (kind, raw) => {
        if (kind === 'link' && raw === 'guide.htm#intro') return './guide.md#intro'
        if (kind === 'image' && raw === 'images/logo.png') return '../assets/images/logo.png'
        return null
      },
    })
    expect(markdown).toContain('[指南](./guide.md#intro)')
    expect(markdown).toContain('[外链](https://example.com)')
    expect(markdown).toContain('![标志](../assets/images/logo.png)')
  })

  it('converts nested lists, blockquotes, fenced code and tables', () => {
    const html = `<body>
      <ul><li>父项<ul><li>子项</li></ul></li><li>第二项</li></ul>
      <blockquote><p>引用文字</p></blockquote>
      <pre><code class="language-js">if (a &lt; b) {
  run()
}</code></pre>
      <table><tr><th>名称</th><th>值</th></tr><tr><td>A|B</td><td>1</td></tr></table>
    </body>`
    const { markdown } = htmlToMarkdown(html)
    expect(markdown).toContain('- 父项\n  - 子项')
    expect(markdown).toContain('- 第二项')
    expect(markdown).toContain('> 引用文字')
    expect(markdown).toContain('```js\nif (a < b) {\n  run()\n}\n```')
    expect(markdown).toContain('| 名称 | 值 |')
    expect(markdown).toContain('| A\\|B | 1 |')
  })

  it('drops scripts and styles and survives empty documents', () => {
    const { markdown } = htmlToMarkdown(
      '<body><script>alert(1)</script><style>p{}</style><h1>正文</h1></body>',
    )
    expect(markdown).not.toContain('alert')
    expect(markdown).not.toContain('p{}')
    expect(markdown).toContain('# 正文')
    expect(htmlToMarkdown('<body></body>').markdown).toBe('')
  })

  it('decodes HTML entities and keeps line-start characters safe', () => {
    const { markdown } = htmlToMarkdown(
      '<body><p>1 &lt; 2 &amp; 3 &gt; 0</p><pre># not heading</pre><p># text</p></body>',
    )
    expect(markdown).toContain('1 < 2 & 3 > 0')
    expect(markdown).toContain('```\n# not heading\n```')
    expect(markdown).toContain('\\# text')
  })
})
