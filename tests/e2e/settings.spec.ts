import { expect, test } from './fixtures'

test.describe('设置', () => {
  test('切换主题、语言和阅读编码后可以返回首页', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '设置' }).click()
    await expect(page.getByRole('heading', { level: 1, name: '设置' })).toBeVisible()

    await page.getByRole('button', { name: '深色' }).first().click()
    await expect(page.locator('html')).toHaveClass(/dark/)

    await page.getByRole('button', { name: '护眼（暖褐）' }).click()
    await expect(page.locator('html')).toHaveClass(/sepia/)
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)

    await page.getByRole('button', { name: '浅色' }).first().click()
    await expect(page.locator('html')).not.toHaveClass(/sepia/)
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)

    const utf8 = page.getByRole('button', { name: 'UTF-8', exact: true })
    await utf8.click()
    await expect(utf8).toHaveClass(/bg-primary/)
    await expect(page.getByRole('button', { name: '自动检测' })).not.toHaveClass(/bg-primary/)

    await page.getByRole('button', { name: 'English', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Dark' }).first()).toBeVisible()

    await page.getByRole('button', { name: 'Simplified Chinese' }).click()
    await expect(page.getByRole('heading', { level: 1, name: '设置' })).toBeVisible()

    await page.getByRole('button', { name: '返回' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
  })

  test('左侧分区导航可以跳转并高亮', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '设置' }).click()
    const nav = page.getByRole('navigation', { name: '设置分区' })
    await expect(nav).toBeVisible()

    await nav.getByRole('button', { name: '软件更新' }).click()
    await expect(nav.getByRole('button', { name: '软件更新' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await expect(page.locator('#settings-update')).toBeInViewport()

    await nav.getByRole('button', { name: '应用外观' }).click()
    await expect(page.locator('#settings-theme')).toBeInViewport()
  })

  test('设置页搜索可以过滤分区', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '设置' }).click()
    const search = page.getByRole('textbox', { name: '搜索设置项…' })

    await search.fill('更新')
    await expect(page.getByRole('heading', { name: '软件更新' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '界面语言' })).toHaveCount(0)

    await search.fill('不存在的设置')
    await expect(page.getByText('没有匹配的设置项，试试更短的关键词。')).toBeVisible()
  })
})
