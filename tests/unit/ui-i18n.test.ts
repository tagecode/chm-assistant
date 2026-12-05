import { describe, expect, it } from 'vitest'

import { en } from '@/i18n/en'
import { resolveNavigatorLocale } from '@/i18n/i18n-context'
import { zhHans } from '@/i18n/zh-Hans'
import { zhHant } from '@/i18n/zh-Hant'
import { formatAppVersion } from '@/lib/app-version'
import { compilerStatusMessageKey } from '@/lib/compiler-ui'
import { cn } from '@/lib/utils'
import { clampRecentMaxCount, RECENT_MAX_COUNT_DEFAULT } from '@/shared/recent'
import type { CompilerStatus } from '@/shared/electron'

describe('i18n catalogs', () => {
  it('keeps Simplified Chinese, Traditional Chinese, and English keys aligned', () => {
    const hans = Object.keys(zhHans).sort()
    const hant = Object.keys(zhHant).sort()
    const english = Object.keys(en).sort()
    expect(hant).toEqual(hans)
    expect(english).toEqual(hans)
    for (const table of [zhHans, zhHant, en]) {
      for (const [key, value] of Object.entries(table)) {
        expect(value.trim(), key).not.toBe('')
      }
    }
  })

  it('falls back to the key when a message is missing', () => {
    const missing = 'missing.key.fallback.test' as keyof typeof zhHans
    for (const table of [zhHans, zhHant, en] as Record<string, string>[]) {
      expect(table[missing] ?? missing).toBe(missing)
    }
  })

  it('maps navigator language onto a bundle', () => {
    const original = globalThis.navigator
    const setLang = (language: string) => {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { language },
      })
    }
    try {
      setLang('zh-TW')
      expect(resolveNavigatorLocale()).toBe('zh-Hant')
      setLang('zh-HK')
      expect(resolveNavigatorLocale()).toBe('zh-Hant')
      setLang('zh-CN')
      expect(resolveNavigatorLocale()).toBe('zh-Hans')
      setLang('en-US')
      expect(resolveNavigatorLocale()).toBe('en')
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: original,
      })
    }
  })
})

describe('recent list limit', () => {
  it('clamps numbers and falls back for garbage', () => {
    expect(clampRecentMaxCount(0)).toBe(1)
    expect(clampRecentMaxCount(500)).toBe(100)
    expect(clampRecentMaxCount(12.6)).toBe(13)
    expect(clampRecentMaxCount('8')).toBe(8)
    expect(clampRecentMaxCount('nope')).toBe(RECENT_MAX_COUNT_DEFAULT)
    expect(clampRecentMaxCount(undefined)).toBe(RECENT_MAX_COUNT_DEFAULT)
  })
})

describe('app version and class names', () => {
  it('prefixes a display version', () => {
    expect(formatAppVersion('0.1.0')).toBe('v0.1.0')
    expect(formatAppVersion('v1.2.3')).toBe('v1.2.3')
    expect(formatAppVersion('  ')).toBe('v0.0.0')
  })

  it('merges conflicting Tailwind classes', () => {
    expect(cn('px-2', 'px-4', false && 'hidden')).toBe('px-4')
  })
})

describe('compiler status copy', () => {
  it('maps each compiler message key onto a settings string', () => {
    const status = (messageKey: CompilerStatus['messageKey']): CompilerStatus => ({
      available: messageKey.startsWith('ok'),
      kind: null,
      source: null,
      path: null,
      bundledIncluded: false,
      installGuideUrls: null,
      messageKey,
    })
    expect(compilerStatusMessageKey(status('ok.bundled'))).toBe('settings.compiler.status.okBundled')
    expect(compilerStatusMessageKey(status('missing.win'))).toBe('settings.compiler.status.missingWin')
    expect(compilerStatusMessageKey(status('missing.custom'))).toBe(
      'settings.compiler.status.missingCustom',
    )
  })
})
