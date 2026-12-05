/**
 * 目录滚动同步 bridge（RD-06）。
 *
 * 注入到 CHM HTML 页面：父窗口下发「当前页面的目录锚点列表」，
 * bridge 监听滚动，回报当前视口激活锚点，供父窗口高亮目录项。
 *
 * 消息协议（与 find bridge 同模式，postMessage '*'）：
 *   父 → iframe:  { channel: 'chm-assistant-toc-anchors', anchorIds: string[] }
 *   iframe → 父: { channel: 'chm-assistant-toc-active', anchor: string | null }
 */

export const CHM_TOC_SYNC_SCRIPT = `<script id="chm-assistant-toc-sync">(function () {
  if (window.__chmAssistantTocSync) return
  window.__chmAssistantTocSync = true

  var anchorIds = []
  var anchors = [] // { id, top }
  var lastReported = undefined
  var lastRatio = -1
  var restoreRatio = null

  /** 兼容现代 id 与传统 <a name="…"> 锚点。 */
  function findAnchor(id) {
    var el = document.getElementById(id)
    if (el) return el
    var byName = document.getElementsByName && document.getElementsByName(id)
    if (byName && byName.length) return byName[0]
    return null
  }

  function collectAnchors() {
    anchors = []
    for (var i = 0; i < anchorIds.length; i++) {
      var el = findAnchor(anchorIds[i])
      if (!el) continue
      var rect = el.getBoundingClientRect()
      anchors.push({ id: anchorIds[i], top: rect.top + window.pageYOffset })
    }
    anchors.sort(function (a, b) { return a.top - b.top })
  }

  /** 当前视口激活锚点：视口上 1/3 内最后一个锚点（其下方内容即当前章节）。 */
  function computeActive() {
    if (!anchors.length) return null
    var threshold = window.pageYOffset + window.innerHeight / 3
    var active = null
    for (var i = 0; i < anchors.length; i++) {
      if (anchors[i].top <= threshold) active = anchors[i].id
      else break
    }
    return active
  }

  /** 当前滚动位置占可滚动高度的比例（0–1），供父窗口记忆阅读位置。 */
  function currentRatio() {
    var max = document.documentElement.scrollHeight - window.innerHeight
    if (max <= 0) return 0
    var ratio = window.pageYOffset / max
    return Math.max(0, Math.min(1, Math.round(ratio * 10000) / 10000))
  }

  function report() {
    var anchor = computeActive()
    var ratio = currentRatio()
    var anchorChanged = anchor !== lastReported
    var ratioChanged = Math.abs(ratio - lastRatio) > 0.005
    if (!anchorChanged && !ratioChanged) return
    lastReported = anchor
    lastRatio = ratio
    try {
      if (window.parent !== window) {
        window.parent.postMessage(
          { channel: 'chm-assistant-toc-active', anchor: anchor, scrollRatio: ratio },
          '*',
        )
      }
    } catch (_e) { /* 忽略跨源限制 */ }
  }

  var ticking = false
  function onScrollOrResize() {
    if (ticking) return
    ticking = true
    window.requestAnimationFrame(function () {
      ticking = false
      report()
    })
  }

  window.addEventListener('scroll', onScrollOrResize, { passive: true })
  window.addEventListener('resize', onScrollOrResize, { passive: true })

  window.addEventListener('message', function (e) {
    if (!e.data || e.data.channel !== 'chm-assistant-scroll-restore') return
    var ratio = Number(e.data.ratio)
    if (!isFinite(ratio)) return
    restoreRatio = Math.max(0, Math.min(1, ratio))
    var max = document.documentElement.scrollHeight - window.innerHeight
    if (max > 0) window.scrollTo(0, restoreRatio * max)
  })

  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    var key = e.key
    if (key !== ' ' && key !== '[' && key !== ']' && key !== 'PageDown' && key !== 'PageUp') return
    var target = e.target
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return
    }
    e.preventDefault()
    parent.postMessage(
      {
        channel: 'chm-assistant-reader-key',
        key: key,
        shiftKey: e.shiftKey,
        dy: (key === ' ' && e.shiftKey ? -1 : 1) * window.innerHeight * 0.9,
      },
      '*',
    )
  })

  window.addEventListener('message', function (e) {
    if (!e.data || e.data.channel !== 'chm-assistant-page-scroll') return
    var dy = Number(e.data.dy)
    if (!isFinite(dy)) return
    window.scrollBy(0, dy)
  })

  window.addEventListener('message', function (e) {
    if (!e.data || e.data.channel !== 'chm-assistant-toc-anchors') return
    anchorIds = Array.isArray(e.data.anchorIds) ? e.data.anchorIds : []
    collectAnchors()
    report()
  })

  function init() {
    collectAnchors()
    report()
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init()
  } else {
    document.addEventListener('DOMContentLoaded', init)
    window.addEventListener('load', init)
  }
})()</script>`

export function injectTocSyncBridge(html: string): string {
  if (html.includes('id="chm-assistant-toc-sync"')) {
    return html
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${CHM_TOC_SYNC_SCRIPT}</body>`)
  }
  if (/<\/html>/i.test(html)) {
    return html.replace(/<\/html>/i, `${CHM_TOC_SYNC_SCRIPT}</html>`)
  }
  return `${html}${CHM_TOC_SYNC_SCRIPT}`
}
