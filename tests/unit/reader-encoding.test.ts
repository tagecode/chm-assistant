import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  CHM_ENCODING_PREFS,
  chmEncodingKey,
  isChmEncodingPref,
  resolveEffectiveChmEncoding,
  resolveStoredChmEncoding,
  withStoredChmEncoding,
} from '../../electron/reader-encoding'

describe('reader encoding preferences', () => {
  it('accepts only the supported encodings', () => {
    for (const value of CHM_ENCODING_PREFS) {
      expect(isChmEncodingPref(value)).toBe(true)
    }
    expect(isChmEncodingPref('utf8')).toBe(false)
    expect(isChmEncodingPref('gbk')).toBe(false)
    expect(isChmEncodingPref(undefined)).toBe(false)
  })

  it('keys files case-insensitively', () => {
    const file = path.join(path.parse(process.cwd()).root, 'Docs', 'Manual.CHM')
    expect(chmEncodingKey(file)).toBe(chmEncodingKey(file.toLowerCase()))
    expect(chmEncodingKey(file)).toContain('manual.chm')
  })

  it('remembers encodings per file and forgets them on auto', () => {
    const file = path.join(path.parse(process.cwd()).root, 'docs', 'manual.chm')
    const stored = withStoredChmEncoding({}, file, 'gb18030')
    expect(resolveStoredChmEncoding(stored, file)).toBe('gb18030')
    expect(resolveStoredChmEncoding(stored, file.toUpperCase())).toBe('gb18030')
    expect(resolveStoredChmEncoding(stored, `${file}-other`)).toBeUndefined()

    const cleared = withStoredChmEncoding(stored, file, 'auto')
    expect(cleared).toEqual({})
    expect(resolveStoredChmEncoding(cleared, file)).toBeUndefined()
  })

  it('resolves session override → per-file memory → global default', () => {
    const file = path.join(path.parse(process.cwd()).root, 'docs', 'manual.chm')
    const stored = withStoredChmEncoding({}, file, 'cp950')

    expect(
      resolveEffectiveChmEncoding({ sessionOverride: 'gb18030', stored, filePath: file }, 'utf-8'),
    ).toBe('gb18030')
    expect(resolveEffectiveChmEncoding({ stored, filePath: file }, 'utf-8')).toBe('cp950')
    expect(resolveEffectiveChmEncoding({ stored: {}, filePath: file }, 'utf-8')).toBe('utf-8')
    expect(resolveEffectiveChmEncoding({}, 'bogus')).toBe('auto')
  })
})
