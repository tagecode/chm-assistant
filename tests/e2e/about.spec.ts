import { expect, test } from './fixtures'

test.describe('关于', () => {
  test('展示版本和仓库入口，并能返回首页', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '关于' }).click()

    await expect(page.getByRole('heading', { level: 1, name: '关于 CHM 助手' })).toBeVisible()
    await expect(page.getByText('版本 v0.1.0')).toBeVisible()
    await expect(page.getByRole('button', { name: 'tagecode/chm-assistant' })).toBeVisible()

    const popupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'tagecode/chm-assistant' }).click()
    const popup = await popupPromise
    await expect(popup).toHaveURL(/github\.com\/tagecode\/chm-assistant/)
    await popup.close()

    await page.getByRole('button', { name: '返回' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
  })
})