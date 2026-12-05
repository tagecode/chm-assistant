import { FIND_HOTKEY_CHANNEL } from '../src/shared/find'

/** 注入 CHM HTML 页面，供父窗口 postMessage 触发页内查找与高亮。 */
export const CHM_FIND_BRIDGE_STYLE = `<style id="chm-assistant-find-style">
::highlight(chm-find-all) {
  background-color: rgba(255, 224, 51, 0.95);
  color: inherit;
}
::highlight(chm-find-active) {
  background-color: rgba(255, 150, 50, 0.98);
  color: inherit;
}
mark.chm-assistant-find {
  background-color: rgba(255, 224, 51, 0.95);
  color: inherit;
  padding: 0;
}
mark.chm-assistant-find-active {
  background-color: rgba(255, 150, 50, 0.98);
  color: inherit;
  padding: 0;
  outline: 1px solid rgba(230, 134, 0, 0.9);
}
/* 反色阅读：整页反色，图片/视频/画布再反一次，保留原始色彩 */
html.chm-assistant-invert {
  background: #fff;
  filter: invert(1) hue-rotate(180deg);
}
html.chm-assistant-invert img,
html.chm-assistant-invert video,
html.chm-assistant-invert canvas,
html.chm-assistant-invert svg,
html.chm-assistant-invert iframe {
  filter: invert(1) hue-rotate(180deg);
}
/* 大面积浅底图片（截图、白底图表）跟随整页反色，其余图片保留原色 */
html.chm-assistant-invert img.chm-assistant-invert-image {
  filter: none;
}
</style>`

export const CHM_FIND_BRIDGE_SCRIPT = `<script id="chm-assistant-find-bridge">(function () {
  if (window.__chmAssistantFindBridge) return
  window.__chmAssistantFindBridge = true

  function notifyFindHotkey(kind) {
    try {
      window.parent.postMessage({ channel: '${FIND_HOTKEY_CHANNEL}', kind: kind }, '*')
    } catch (err) {
      /* 父窗口已卸载时忽略 */
    }
  }

  // 焦点在 CHM iframe 内时父窗口收不到 Ctrl/Cmd+F，这里在捕获阶段拦下并转发。
  window.addEventListener('keydown', function (event) {
    var key = event && event.key
    if (!key) return
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'f' || key === 'F')) {
      event.preventDefault()
      notifyFindHotkey('open')
      return
    }
    if (key === 'Escape' || key === 'Esc') notifyFindHotkey('close')
  }, true)

  var state = { query: '', index: -1, matches: [], flags: '00' }

  function setInvert(enabled) {
    var root = document.documentElement
    if (!root) return
    if (enabled) {
      root.classList.add('chm-assistant-invert')
      tuneImages()
    } else {
      root.classList.remove('chm-assistant-invert')
    }
  }

  // 采样图片亮度：大面积不透明浅底图跟随反色（深色模式下不再刺眼），
  // 其余图片保留原始颜色；取样失败（跨源画布被污染）时退回保留原色。
  function tuneImage(img) {
    if (img.__chmAssistantTuned) return
    img.__chmAssistantTuned = true
    var inspect = function () {
      try {
        var w = img.naturalWidth
        var h = img.naturalHeight
        if (!w || !h) return
        var canvas = document.createElement('canvas')
        canvas.width = 16
        canvas.height = 16
        var ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 16, 16)
        var data = ctx.getImageData(0, 0, 16, 16).data
        var sum = 0
        var count = 0
        var transparent = 0
        for (var i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 32) {
            transparent += 1
            continue
          }
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
          count += 1
        }
        if (!count) return
        var luminance = sum / count
        var bigLight = luminance > 200 && transparent === 0 && w * h > 60000
        img.classList.toggle('chm-assistant-invert-image', bigLight)
      } catch (err) {
        /* 跨源图片保持默认「还原原色」 */
      }
    }
    if (img.complete) inspect()
    else img.addEventListener('load', inspect, { once: true })
  }

  function tuneImages() {
    var images = document.images || []
    for (var i = 0; i < images.length; i += 1) tuneImage(images[i])
  }

  function optionsFrom(data) {
    var o = (data && data.options) || {}
    return {
      caseSensitive: o.caseSensitive === true,
      wholeWord: o.wholeWord === true,
    }
  }

  function flagsOf(options) {
    return (options.caseSensitive ? '1' : '0') + (options.wholeWord ? '1' : '0')
  }

  function isWordChar(ch) {
    return /[A-Za-z0-9_]/.test(ch)
  }

  function supportsHighlightApi() {
    return typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined'
  }

  function unwrapMarks() {
    var marks = document.querySelectorAll('mark.chm-assistant-find, mark.chm-assistant-find-active')
    marks.forEach(function (mark) {
      var parent = mark.parentNode
      if (!parent) return
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
      parent.removeChild(mark)
      if (parent.normalize) parent.normalize()
    })
  }

  function clearHighlights() {
    if (supportsHighlightApi()) {
      CSS.highlights.delete('chm-find-all')
      CSS.highlights.delete('chm-find-active')
    }
    unwrapMarks()
  }

  function collectMatches(query, options) {
    var matches = []
    var opts = options || { caseSensitive: false, wholeWord: false }
    var needle = opts.caseSensitive ? query : query.toLowerCase()
    if (!needle || !document.body) return matches
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var p = node.parentElement
        if (!p) return NodeFilter.FILTER_REJECT
        if (p.closest('mark.chm-assistant-find, mark.chm-assistant-find-active')) {
          return NodeFilter.FILTER_REJECT
        }
        var tag = p.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
          return NodeFilter.FILTER_REJECT
        }
        if (!node.textContent || !node.textContent.trim()) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      },
    })
    var node
    while ((node = walker.nextNode())) {
      var text = node.textContent || ''
      var hay = opts.caseSensitive ? text : text.toLowerCase()
      var idx = 0
      while ((idx = hay.indexOf(needle, idx)) !== -1) {
        var end = idx + needle.length
        if (opts.wholeWord) {
          var before = idx > 0 ? text.charAt(idx - 1) : ''
          var after = end < text.length ? text.charAt(end) : ''
          if (
            (before && isWordChar(before)) ||
            (after && isWordChar(after))
          ) {
            idx += needle.length
            continue
          }
        }
        matches.push({ node: node, start: idx })
        idx = end
      }
    }
    return matches
  }

  function rangeForMatch(m, query) {
    var range = document.createRange()
    range.setStart(m.node, m.start)
    range.setEnd(m.node, m.start + query.length)
    return range
  }

  function applyHighlights(query, activeIndex) {
    clearHighlights()
    if (!state.matches.length || activeIndex < 0) return

    if (supportsHighlightApi()) {
      var allRanges = state.matches.map(function (m) {
        return rangeForMatch(m, query)
      })
      CSS.highlights.set('chm-find-all', new Highlight(...allRanges))
      CSS.highlights.set(
        'chm-find-active',
        new Highlight(allRanges[activeIndex]),
      )
      return
    }

    for (var i = state.matches.length - 1; i >= 0; i--) {
      var m = state.matches[i]
      var range = rangeForMatch(m, query)
      var mark = document.createElement('mark')
      mark.className =
        i === activeIndex ? 'chm-assistant-find-active' : 'chm-assistant-find'
      try {
        range.surroundContents(mark)
      } catch (_err) {
        var contents = range.extractContents()
        mark.appendChild(contents)
        range.insertNode(mark)
      }
    }
  }

  function selectMatch(m, query) {
    var range = rangeForMatch(m, query)
    var sel = window.getSelection()
    if (sel) {
      sel.removeAllRanges()
      sel.addRange(range)
    }
    var el = m.node.parentElement
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  function reply(source, payload) {
    if (source) source.postMessage(payload, '*')
  }

  window.addEventListener('message', function (e) {
    if (!e.data) return

    if (e.data.channel === 'chm-assistant-set-invert') {
      setInvert(e.data.enabled === true)
      return
    }

    if (e.data.channel === 'chm-assistant-find-clear') {
      state = { query: '', index: -1, matches: [], flags: '00' }
      clearHighlights()
      var sel = window.getSelection()
      if (sel) sel.removeAllRanges()
      return
    }

    if (e.data.channel === 'chm-assistant-find-preview') {
      var previewQuery = String(e.data.query || '').trim()
      if (!previewQuery) {
        state = { query: '', index: -1, matches: [], flags: '00' }
        clearHighlights()
        return
      }
      var previewOptions = optionsFrom(e.data)
      state.query = previewQuery
      state.flags = flagsOf(previewOptions)
      state.matches = collectMatches(previewQuery, previewOptions)
      state.index = state.matches.length ? 0 : -1
      if (state.index >= 0) {
        applyHighlights(previewQuery, state.index)
        selectMatch(state.matches[state.index], previewQuery)
      } else {
        clearHighlights()
      }
      return
    }

    if (e.data.channel !== 'chm-assistant-find') return

    var q = String(e.data.query || '').trim()
    if (!q) {
      state = { query: '', index: -1, matches: [], flags: '00' }
      clearHighlights()
      reply(e.source, {
        channel: 'chm-assistant-find-result',
        found: false,
        requestId: e.data.requestId,
      })
      return
    }

    var forward = e.data.forward !== false
    var options = optionsFrom(e.data)
    var flags = flagsOf(options)
    if (state.query !== q || state.flags !== flags) {
      state.query = q
      state.flags = flags
      state.matches = collectMatches(q, options)
      state.index = forward ? -1 : 0
    }

    var found = false
    if (state.matches.length) {
      if (forward) {
        state.index = (state.index + 1) % state.matches.length
      } else {
        if (state.index <= 0) state.index = state.matches.length
        state.index = state.index - 1
      }
      applyHighlights(q, state.index)
      selectMatch(state.matches[state.index], q)
      found = true
    } else {
      clearHighlights()
    }

    reply(e.source, {
      channel: 'chm-assistant-find-result',
      found: found,
      requestId: e.data.requestId,
      index: state.index,
      total: state.matches.length,
    })
  })
})()</script>`

export function injectFindBridge(html: string): string {
  let out = html
  if (!out.includes('id="chm-assistant-find-style"')) {
    out = `${CHM_FIND_BRIDGE_STYLE}${out}`
  }
  if (out.includes('id="chm-assistant-find-bridge"')) {
    return out
  }
  if (/<\/body>/i.test(out)) {
    return out.replace(/<\/body>/i, `${CHM_FIND_BRIDGE_SCRIPT}</body>`)
  }
  if (/<\/html>/i.test(out)) {
    return out.replace(/<\/html>/i, `${CHM_FIND_BRIDGE_SCRIPT}</html>`)
  }
  return `${out}${CHM_FIND_BRIDGE_SCRIPT}`
}
