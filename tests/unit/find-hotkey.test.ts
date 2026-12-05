import { describe, expect, it } from 'vitest'

import { CHM_FIND_BRIDGE_SCRIPT, injectFindBridge } from '../../electron/chm-find-bridge'
import { FIND_HOTKEY_CHANNEL } from '../../src/shared/find'

function bridgeCode(): string {
  return CHM_FIND_BRIDGE_SCRIPT.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')
}

describe('CHM 页内查找热键转发', () => {
  it('iframe 内 Ctrl/Cmd+F 会通知父窗口打开查找栏', () => {
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain(FIND_HOTKEY_CHANNEL)
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('window.parent.postMessage')
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain("key === 'f' || key === 'F'")
    // 捕获阶段监听，避免被页面自身的 keydown 处理吞掉
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain('}, true)')
  })

  it('Escape 会通知父窗口关闭查找栏', () => {
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain("key === 'Escape'")
    expect(CHM_FIND_BRIDGE_SCRIPT).toContain("notifyFindHotkey('close')")
  })

  it('注入脚本语法有效', () => {
    expect(() => new Function(bridgeCode())).not.toThrow()
  })

  it('注入是幂等的，不会重复插入 bridge', () => {
    const once = injectFindBridge('<html><body><p>hello</p></body></html>')
    expect(once.split('id="chm-assistant-find-bridge"').length - 1).toBe(1)
    expect(injectFindBridge(once)).toBe(once)
  })
})
