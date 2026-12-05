import { describe, expect, it } from 'vitest'

import { toUserMessage } from '../../electron/error-text'

describe('toUserMessage', () => {
  it('maps common fs error codes to stable messages', () => {
    const err = Object.assign(new Error("ENOENT: no such file or directory, open 'D:\\\\proj\\\\a.md'"), {
      code: 'ENOENT',
    })
    expect(toUserMessage(err)).toBe('文件或目录不存在')
    expect(toUserMessage(Object.assign(new Error('x'), { code: 'EACCES' }))).toBe(
      '没有权限访问该文件',
    )
  })

  it('strips absolute paths from messages', () => {
    const win = toUserMessage(
      new Error('无法读取 D:\\work\\手册\\docs\\a.md 的内容'),
    )
    expect(win).not.toContain('D:\\')
    expect(win).toContain('<路径>')
    expect(win).toContain('无法读取')

    const posix = toUserMessage(new Error('failed at /home/user/proj/docs/a.md'))
    expect(posix).not.toContain('/home/user')
    expect(posix).toContain('<路径>')
  })

  it('keeps readable business messages and rejects path-only text', () => {
    expect(toUserMessage(new Error('非法路径'))).toBe('非法路径')
    expect(toUserMessage(new Error('编译失败：缺少默认页'))).toBe(
      '编译失败：缺少默认页',
    )
    expect(toUserMessage(new Error('D:\\only\\path'))).toBe('操作失败')
    expect(toUserMessage(null)).toBe('操作失败')
    expect(toUserMessage(undefined, '保存失败')).toBe('保存失败')
  })
})
