import { describe, expect, it } from 'vitest'

import {
  chmInvertKey,
  resolveEffectiveChmInvert,
  resolveStoredChmInvert,
  withStoredChmInvert,
} from '../../electron/reader-invert'

describe('reader-invert', () => {
  it('normalizes the per-file key case-insensitively', () => {
    expect(chmInvertKey('C:\\Docs\\A.CHM')).toBe(chmInvertKey('c:\\docs\\a.chm'))
  })

  it('remembers and clears the switch per file', () => {
    const stored = withStoredChmInvert({}, 'C:\\docs\\a.chm', true)
    expect(resolveStoredChmInvert(stored, 'c:\\DOCS\\a.chm')).toBe(true)
    const cleared = withStoredChmInvert(stored, 'C:\\docs\\a.chm', false)
    expect(resolveStoredChmInvert(cleared, 'C:\\docs\\a.chm')).toBe(false)
    expect(Object.keys(cleared)).toHaveLength(0)
  })

  it('prefers the session override, then the stored value, then off', () => {
    const stored = { [chmInvertKey('C:\\docs\\a.chm')]: true }
    expect(
      resolveEffectiveChmInvert({ sessionOverride: false, stored, filePath: 'C:\\docs\\a.chm' }),
    ).toBe(false)
    expect(resolveEffectiveChmInvert({ stored, filePath: 'C:\\docs\\a.chm' })).toBe(true)
    expect(resolveEffectiveChmInvert({ stored, filePath: 'C:\\docs\\b.chm' })).toBe(false)
    expect(resolveEffectiveChmInvert({})).toBe(false)
  })
})
