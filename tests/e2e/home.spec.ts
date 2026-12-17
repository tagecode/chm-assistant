import { expect, test } from './fixtures'

test.describe('首页', () => {
  test('展示标题、两个主入口和空的最近记录', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
    await expect(page.getByText('阅读 · 创作 · 编译')).toBeVisible()
    await expect(page.getByText('打开 CHM 文件').first()).toBeVisible()
    await expect(page.getByRole('button', { name: '新建项目' })).toBeVisible()
    await expect(page.getByRole('button', { name: '打开项目' })).toBeVisible()
    await expect(page.getByRole('button', { name: '从 CHM 导入项目' })).toBeVisible()
    await expect(page.getByText('或将 .chm 文件、创作项目目录拖放到此窗口')).toBeVisible()
    await expect(page.getByText('暂无记录')).toBeVisible()
    await expect(
      page.getByText('打开一个 CHM 或创作项目后，这里会显示最近记录。'),
    ).toBeVisible()
  })

  test('没有桌面接口时，新建项目不会弹出对话框', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '新建项目' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
  })

  test('没有桌面接口时，从 CHM 导入项目不会弹出对话框', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '从 CHM 导入项目' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'CHM 助手' })).toBeVisible()
  })

  test('空态提供打开 CHM 的入口', async ({ page }) => {
    await page.goto('/')
    const recent = page.locator('#home-recent')
    await expect(recent.getByRole('button', { name: '打开 CHM 文件' })).toHaveCount(1)
  })
})
