import { describe, expect, it } from 'vitest'

import { CHM_TOC_SYNC_SCRIPT, injectTocSyncBridge } from '../../electron/chm-toc-sync'

describe('CHM page scroll bridge', () => {
  it('reports scroll ratio alongside the active toc anchor', () => {
    expect(CHM_TOC_SYNC_SCRIPT).toContain('scrollRatio: ratio')
    expect(CHM_TOC_SYNC_SCRIPT).toContain('currentRatio')
  })

  it('accepts restore commands from the parent window', () => {
    expect(CHM_TOC_SYNC_SCRIPT).toContain('chm-assistant-scroll-restore')
    expect(CHM_TOC_SYNC_SCRIPT).toContain('window.scrollTo')
  })

  it('is injected once before </body>', () => {
    const html = injectTocSyncBridge('<html><body><p>hi</p></body></html>')
    expect(html).toContain('chm-assistant-toc-sync')
    expect(injectTocSyncBridge(html)).toBe(html)
  })
})
