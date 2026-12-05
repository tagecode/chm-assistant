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
})
