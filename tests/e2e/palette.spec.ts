import { expect, test } from './fixtures'

test.describe('命令面板', () => {
  test('Cmd+K 打开面板，过滤后回车执行设置', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
    await page.keyboard.press('Meta+k')

    const palette = page.getByRole('dialog')
    await expect(palette).toBeVisible()
    await palette.getByRole('combobox').fill('设置')
    await palette.getByRole('option', { name: /设置/ }).first().click()

    await expect(page.getByRole('heading', { level: 1, name: '设置' })).toBeVisible()
  })

  test('Esc 关闭面板并留在首页', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
    await page.keyboard.press('Meta+k')
    await expect(page.getByRole('dialog')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
  })
})
