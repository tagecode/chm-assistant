import { describe, expect, it } from 'vitest'

import { injectChmPageStyle } from '../../electron/chm-page-style'

describe('injectChmPageStyle', () => {
  it('injects the page style before </head>', () => {
    const html = '<html><head><title>t</title></head><body>hi</body></html>'
    const out = injectChmPageStyle(html)
    const styleAt = out.indexOf('data-chm-assistant-style')
    expect(styleAt).toBeGreaterThan(-1)
    expect(styleAt).toBeLessThan(out.indexOf('</head>'))
    expect(out).toContain('<body>hi</body>')
  })

  it('falls back to the <body> when there is no head', () => {
    const out = injectChmPageStyle('<body>hi</body>')
    const styleAt = out.indexOf('data-chm-assistant-style')
    expect(styleAt).toBeGreaterThan(out.indexOf('<body>'))
    expect(out.endsWith('</body>')).toBe(true)
  })

  it('is idempotent for pages that already carry the style', () => {
    const once = injectChmPageStyle('<html><head></head><body>x</body></html>')
    expect(injectChmPageStyle(once)).toBe(once)
  })
})
