import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { initialStatus } from '../src/lib'
import { visitHub } from './entry'

async function audit(page: Page) {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations.map(v => ({
    rule: v.id, impact: v.impact, targets: v.nodes.slice(0, 6).map(n => n.target),
    reason: v.nodes[0]?.failureSummary,
  }))
}

test('public dashboard, keyboard login, and upload dialog remain accessible', async ({ page }) => {
  const fonts: string[] = []
  page.on('request', request => { if (request.resourceType() === 'font') fonts.push(request.url()) })
  await visitHub(page)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await expect(page.getByRole('button', { name: '塞一张小c女装照' })).toBeVisible()
  const wall = page.locator('#flags')
  await expect(wall.getByRole('heading', { name: '留言墙', exact: true })).toBeVisible()
  await expect(wall.locator('.section-label')).toHaveText('MESSAGE WALL')
  await expect(wall.getByRole('textbox', { name: '写条留言' })).toHaveAttribute('placeholder', '如果小c真的穿了，我就…')
  await expect(wall.getByRole('button', { name: '登录留言' })).toBeVisible()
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
  await expect(wall.getByRole('button', { name: '发条留言' })).toBeVisible()
  expect.soft(await audit(page)).toEqual([])
  await page.getByRole('button', { name: '塞一张小c女装照' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect.soft(await audit(page)).toEqual([])
})

test('the static 10K milestone stays accessible and leaves the dashboard interactive', async ({ page }) => {
  await page.route('**/api/status', route => route.fulfill({ json: {
    ...initialStatus, side: { ...initialStatus.side, stars: 10_123, progressPct: 100, source: 'cache' },
  } }))
  await visitHub(page)
  const banner = page.getByRole('region', { name: 'dsh-TUI 破万达成！' })
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('MILESTONE · 10,000 STARS')
  await expect(banner).toContainText(`${initialStatus.sideRepo} 已突破 10,000 Stars（当前 10,123）`)
  await expect(page.locator('.tui-celebration canvas')).toHaveCount(0)
  await expect(page.locator('.tui-celebration')).toHaveCSS('pointer-events', 'none')
  await expect(banner).toHaveCSS('pointer-events', 'auto')
  expect.soft(await audit(page)).toEqual([])
  await page.getByRole('button', { name: '向下滚动查看更多内容' }).click()
  await expect(page.locator('#playground h2')).toBeInViewport()
  const close = banner.getByRole('button', { name: '关闭破万庆祝' })
  await close.focus()
  await page.keyboard.press('Enter')
  await expect(banner).toHaveCount(0)
  const progress = page.getByRole('progressbar', { name: `${initialStatus.sideRepo} 进度` })
  await expect(progress).toHaveAttribute('aria-valuenow', '10000')
  await expect(progress).toHaveAttribute('aria-valuetext', '10,123 / 10,000 Stars')
  await expect(progress.locator('.whale')).toHaveCSS('animation-name', 'none')
  for (const width of [320, 760, 761, 1920]) {
    await page.setViewportSize({ width, height: 844 })
    expect.soft(await audit(page), `dashboard at ${width}px`).toEqual([])
  }
})
