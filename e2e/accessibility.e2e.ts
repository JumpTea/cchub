import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

async function audit(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return results.violations.map(v => ({
    rule: v.id, impact: v.impact, targets: v.nodes.slice(0, 6).map(n => n.target),
    reason: v.nodes[0]?.failureSummary,
  }))
}

test('public dashboard, keyboard login, and upload dialog remain accessible', async ({ page }) => {
  const fonts: string[] = []
  page.on('request', request => { if (request.resourceType() === 'font') fonts.push(request.url()) })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await expect(page.getByRole('button', { name: '投递盲盒档案' })).toBeVisible()
  expect(fonts.some(url => url.includes('noto-sc-ui'))).toBe(true)
  expect(fonts.some(url => url.includes('chinese-simplified-wght-normal'))).toBe(false)
  expect.soft(await audit(page)).toEqual([])
  await page.locator('.login').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  expect.soft(await audit(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.locator('.login')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '本地测试 · 普通用户' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '投递盲盒档案' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect.soft(await audit(page)).toEqual([])
})
