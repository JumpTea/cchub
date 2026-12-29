import { expect, test } from '@playwright/test'
import { computeForecast } from '../src/worker/forecast'
import type { HubStatus } from '../src/shared'

test('hero, controls and community fit desktop, tablet and mobile screens', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 950 })
  await page.goto('/')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page.locator('.radar-info')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const width of [1440, 390, 320, 360, 377, 580, 600, 760, 768, 1000, 1024, 1200, 1280, 1920]) {
    await page.setViewportSize({ width, height: width > 760 ? 950 : 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const offscreen = await page.locator('a, button, h1, h2, h3, input, .goal, .tick').evaluateAll(
      nodes => nodes.filter(node => {
        const rect = node.getBoundingClientRect()
        return rect.width && (rect.x < -1 || rect.right > innerWidth + 1)
      }).map(node => node.outerHTML.slice(0, 80)),
    )
    expect(offscreen, `${width}px viewport`).toEqual([])
    const collisions = await page.locator('.tick').evaluateAll(nodes => {
      const visible = nodes.filter(node => parseFloat(getComputedStyle(node).fontSize) > 0)
      return visible.slice(1).filter((node, index) => {
        const [left, right] = [visible[index]!, node].map(el => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return range.getBoundingClientRect()
        })
        return left!.right + 1 > right!.left
      }).map(node => node.textContent)
    })
    expect(collisions, `overlapping milestones at ${width}px`).toEqual([])
    if ([1440, 390, 768, 320, 1024].includes(width)) {
      await page.screenshot({ path: info.outputPath(`layout-${width}.png`), fullPage: true, animations: 'disabled' })
    }
  }
  for (const name of ['聚光', '漩涡', '流体']) {
    const mode = page.getByRole('button', { name, exact: true })
    await mode.click()
    await expect(mode).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('canvas')).toBeVisible()
  }
  await page.getByRole('slider').focus()
  await page.keyboard.press('Home')
  await expect(page.getByRole('tooltip')).toBeVisible()
  await page.keyboard.press('End')
  await expect(page.getByRole('tooltip')).toContainText('★')
  expect(errors).toEqual([])
})

test('all three background engines paint on high density displays and respect motion preferences', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({
    baseURL, deviceScaleFactor: 2, viewport: { width: 1440, height: 940 }, reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const counter = page.locator('.star-count')
  await expect.poll(() => counter.evaluate(el => el.textContent === el.getAttribute('aria-label'))).toBe(true)
  const canvas = page.locator('canvas')
  for (const [name, mode] of [['流体', 'obsidian'], ['聚光', 'spotlight'], ['漩涡', 'vortex']] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.mouse.move(640, 172)
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBeGreaterThan(1440)
    const before = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL('image/png').length)
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL('image/png').length)).not.toBe(before)
    await page.screenshot({ path: info.outputPath(mode + '.png'), scale: 'css' })
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.leading-edge i').first()).not.toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '流体' }).click()
  await page.screenshot({ path: info.outputPath('mobile.png'), scale: 'css' })
  await context.close()
})

test('admin navigation and public contributor cards fit even with long handles and offline avatars', async ({ page }) => {
  const login = 'dev-' + 'x'.repeat(35)
  const avatar_url = 'https://avatars.githubusercontent.com/u/9919?v=4'
  await page.route('https://avatars.githubusercontent.com/**', route => route.abort())
  await page.route('**/api/auth/me', route => route.fulfill({ json: {
    user: { github_id: 'dev-admin-1', login, name: null, avatar_url, isAdmin: true }, devMockEnabled: false,
  } }))
  await page.route('**/api/contributors', route => route.fulfill({ json: {
    repo: 'cchub-org/cchub', repoUrl: 'https://github.com/cchub-org/cchub', live: true,
    contributors: Array.from({ length: 13 }, (_, index) => {
      const handle = index ? 'dev-contributor-' + index : login
      return { login: handle, avatar_url, html_url: 'https://github.com/' + handle, contributions: index ? 1 : 1512 }
    }),
  } }))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'ADMIN', exact: true })).toBeVisible()
  await expect(page.locator('.people b')).toHaveCount(12)
  await expect(page.locator('.people b').first()).toHaveText('@' + login)
  await expect(page.locator('.people .commit-badge').first()).toHaveText('1,512 commits')
  await expect(page.locator('.poke-target svg.avatar')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const width of [320, 360, 377, 390, 580, 761, 768, 820, 1001, 1150, 1200, 1240, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await page.evaluate(() => {
      const [brand, modes, actions] = ['.identity', '.modes', '.nav-actions'].map(sel =>
        document.querySelector(sel)!.getBoundingClientRect())
      const wall = document.querySelector('.contributors')!
      return {
        brandFits: brand!.right <= modes!.left,
        modesFit: modes!.right <= actions!.left,
        actionsFit: actions!.right <= innerWidth,
        wallFits: wall.scrollWidth <= wall.clientWidth,
      }
    })
    expect.soft(layout, `admin at ${width}px`).toEqual({ brandFits: true, modesFit: true, actionsFit: true, wallFits: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const pager = page.getByRole('navigation', { name: '贡献者分页' })
  await pager.getByRole('button', { name: '下一页' }).click()
  await expect(page.locator('.people b')).toHaveText('@dev-contributor-12')
  await expect(page.locator('.people .commit-badge')).toHaveText('1 commit')
  await pager.getByRole('button', { name: '上一页' }).click()
  await expect(page.locator('.people b')).toHaveCount(12)
})

test('cracked, critical, overdrive and unlocked displays stay legible on phones', async ({ page }, info) => {
  const base = await (await page.request.get('/api/status')).json() as HubStatus
  let stars = 0
  await page.route('**/api/status', async route => {
    const now = Date.now()
    const forecast = computeForecast({ now, stars, snapshots: [
      { stars: stars - 1700, recorded_at: new Date(now - 80_000_000).toISOString() },
      { stars: stars - 1010, recorded_at: new Date(now - 32_000_000).toISOString() },
      { stars: stars - 1020, recorded_at: new Date(now - 22_000_000).toISOString() },
    ] })
    await route.fulfill({ json: {
      ...base, stars, unlocked: stars >= 100000, forecast, breachLevel: forecast.breachLevel,
    } })
  })
  for (const [level, value] of [['cracking', 90000], ['critical', 95000], ['overdrive', 99999], ['unlocked', 100000]] as const) {
    stars = value
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.locator('.stage-' + level)).toBeVisible()
    await expect(page.locator('.star-count')).toHaveText(value.toLocaleString('en-US'))
    await expect(page.locator('.plot-range')).toHaveText('24H')
    await expect(page.locator('.crack')).toHaveCount(value < 100000 ? 1 : 0)
    await expect(page.locator('.celebration')).toHaveCount(value >= 100000 ? 1 : 0)
    if (value === 99999) await expect(page.locator('.reactor-meta strong')).toHaveText('99.999%')
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await page.screenshot({ path: info.outputPath(level + '.png') })
    for (const width of [320, 390, 580, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      for (const selector of ['.star-count', '.reactor-meta', '.forecast', '.pace']) {
        expect(await page.locator(selector).evaluateAll(nodes => nodes.every(node =>
          node.getBoundingClientRect().right <= innerWidth && node.scrollWidth <= node.clientWidth + 1
        )), `${selector} at ${width}px, ${level}`).toBe(true)
      }
    }
  }
})
