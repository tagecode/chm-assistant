import { describe, expect, it } from 'vitest'

import { buildMarkdownPreviewHtml } from '../../electron/project-service'

describe('markdown preview scroll sync markers', () => {
  it('marks top-level blocks with data-line so the preview can follow the editor', () => {
    const html = buildMarkdownPreviewHtml(
      '/tmp/chm-preview',
      'docs/a.md',
      '# One\n\ntext\n\n```js\ncode\n```\n\n## Two\n',
    )
    expect(html).toContain('data-line="1"')
    expect(html).toContain('data-line="3"')
    expect(html).toContain('data-line="9"')
  })

  it('only marks the outermost block of nested lists', () => {
    const html = buildMarkdownPreviewHtml('/tmp/chm-preview', 'docs/a.md', '- a\n  - b\n')
    expect((html.match(/data-line=/g) ?? []).length).toBe(1)
  })
})
