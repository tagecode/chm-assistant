import { test as base, expect } from '@playwright/test'

/** 未捕获的页面异常视为失败，避免界面“看起来正常”但脚本已崩。 */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (err) => {
      errors.push(err.message)
    })
    await use(page)
    expect(errors, 'uncaught page errors').toEqual([])
  },
})

export { expect }
