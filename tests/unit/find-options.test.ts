import { describe, expect, it } from 'vitest'

import { findOptionsKey, type FindOptions } from '@/shared/find'
import {
  CHM_FIND_BRIDGE_SCRIPT,
  CHM_FIND_BRIDGE_STYLE,
} from '../../electron/chm-find-bridge'

describe('findOptionsKey', () => {
  it('把选项压成两位可比较键', () => {
    const off: FindOptions = { caseSensitive: false, wholeWord: false }
    expect(findOptionsKey(off)).toBe('00')
    expect(findOptionsKey({ caseSensitive: true, wholeWord: false })).toBe('10')
    expect(findOptionsKey({ caseSensitive: false, wholeWord: true })).toBe('01')
    expect(findOptionsKey({ caseSensitive: true, wholeWord: true })).toBe('11')
  })

  it('缺省选项按全不开启处理', () => {
    expect(findOptionsKey(undefined)).toBe('00')
  })
})

describe('CHM find bridge', () => {
  it('支持区分大小写与全词匹配', () => {
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('caseSensitive')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('wholeWord')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('isWordChar')
  })

  it('反色在页面内应用并保留图片颜色', () => {
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('chm-assistant-set-invert')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('chm-assistant-invert')
    expect(CHM_FIND_BRIDGE_STYLE).toContain('html.chm-assistant-invert img')
    expect(CHM_FIND_BRIDGE_STYLE).toContain('.chm-assistant-invert-image')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('tuneImage')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('bigLight')
  })
})
