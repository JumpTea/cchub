import { expect, test, type Page } from '@playwright/test'
import { visitHub } from './entry'
import { initialStatus } from '../src/lib'
import { computeForecast } from '../src/worker/forecast'
import type { HubStatus } from '../src/shared'

async function checkTrackAndWall(page: Page, width: number) {
  const layout = await page.evaluate(() => {
    const grid = document.querySelector('.lab-grid')!
    const card = document.querySelector('.lab-grid + .side-track')!
    const row = card.querySelector('.side-heading')!.getBoundingClientRect()
    const sea = card.querySelector('.whale-sea')!.getBoundingClientRect()
    const whale = card.querySelector('.whale')!.getBoundingClientRect()
    const gridBox = grid.getBoundingClientRect()
    const box = card.getBoundingClientRect()
    const parts = card.querySelectorAll('h3, .side-value > *, button, a')
    const containers = document.querySelectorAll(
      '.side-track, .side-heading, .side-value, .whale-sea, #flags, #flags .section-line, .wall, .flag-form, .flag-grid, .flag',
    )
    const midline = row.y + row.height / 2
    return {
      fullWidth: box.left === gridBox.left && box.right === gridBox.right,
      gap: box.top - gridBox.bottom === parseFloat(getComputedStyle(grid).rowGap),
      track: sea.left === row.left && sea.right === row.right && sea.top >= row.bottom,
      whaleFits: whale.left >= sea.left && whale.right <= sea.right && whale.top >= row.bottom,
      oneDesktopRow: innerWidth <= 760 || [...parts].every(el => {
        const rect = el.getBoundingClientRect()
        return rect.top <= midline && rect.bottom >= midline
      }),
      overflow: [...containers].filter(el => el.scrollWidth > el.clientWidth).map(el => el.className),
    }
  })
  expect(layout, `sprint card and message wall at ${width}px`).toEqual({
    fullWidth: true, gap: true, track: true, whaleFits: true, oneDesktopRow: true, overflow: [],
  })
}

test('hero, controls and community fit desktop, tablet and mobile screens', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 950 })
  await visitHub(page)
  await expect(page.getByRole('progressbar', { name: '解锁进度' })).toBeVisible()
  await expect(page.locator('.act')).toHaveText('ACT 01')
  await expect(page.locator('.radar-info')).toBeVisible()
  const card = page.locator('.side-track')
  await expect(card.getByRole('heading', { name: 'dsh-TUI 破万冲刺', exact: true })).toBeVisible()
  await expect(card).not.toContainText('破万彩蛋')
  await expect(card.getByRole('link', { name: `打开 ${initialStatus.sideRepo} 仓库` })).toHaveText('GitHub')
  const cue = page.locator('.scroll-cue')
  await expect(cue).toBeVisible()
  await expect(cue.locator('svg')).toHaveCSS('animation-name', 'none')
  await expect(cue).toHaveText('')
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const width of [1440, 390, 320, 360, 370, 371, 377, 520, 521, 580, 581, 600, 651, 760, 761, 768, 1000, 1024, 1200, 1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : width > 760 ? 900 : 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await checkTrackAndWall(page, width)
    if (width === 1440 || width === 1366) await expect(page.locator('#playground h2')).toBeInViewport()
    expect(await cue.boundingBox()).toMatchObject({ width: 44, height: 44, x: width / 2 - 22 })
    const singleLine = await page.locator('.side-heading h3, #vault h2').evaluateAll(nodes =>
      nodes.every(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1))
    expect(singleLine, `single-line headings at ${width}px`).toBe(true)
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
    if ([1440, 1366, 390, 768, 320, 1024].includes(width)) {
      await page.screenshot({ path: info.outputPath(`layout-${width}.png`), fullPage: true, animations: 'disabled' })
    }
  }
  await page.evaluate(() => window.scrollTo(0, 120))
  await expect(cue).toBeHidden()
  await expect(cue).toHaveAttribute('aria-hidden', 'true')
  await expect(cue).toHaveAttribute('tabindex', '-1')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(cue).toBeVisible()
  await page.getByRole('button', { name: '向下滚动查看更多内容' }).click()
  await expect(cue).toBeHidden()
  await expect.poll(() => page.locator('#playground').evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(30)
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const name of ['聚光', '漩涡', '流体']) {
    const mode = page.getByRole('button', { name, exact: true })
    await mode.click()
    await expect(mode).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.backdrop-canvas')).toBeVisible()
  }
  await page.getByRole('slider').focus()
  await page.keyboard.press('Home')
  await expect(page.getByRole('tooltip')).toBeVisible()
  await page.keyboard.press('End')
  await expect(page.getByRole('tooltip')).toContainText('★')
  expect(errors).toEqual([])
})

test('10K waits for the gate, plays automatically once and can be replayed at any width', async ({ page }, info) => {
  await page.clock.install()
  await page.route('**/api/status', route => route.fulfill({ json: {
    ...initialStatus, side: { ...initialStatus.side, stars: 10_000, progressPct: 100, source: 'live' },
  } }))
  const marker = () => page.evaluate(() => localStorage.getItem('cchub_tui_10k_celebrated'))
  const banner = page.locator('.tui-banner')
  const replay = page.getByRole('button', { name: '重放庆祝' })
  await page.goto('/')
  await expect(page.locator('.side-value')).toContainText('已破万！')
  await expect(banner).toHaveCount(0)
  await expect(page.locator('.scroll-cue')).toHaveCount(0)
  expect(await marker()).toBeNull()
  await page.getByRole('button', { name: '我已满 18 岁 — 进入 cchub' }).click()
  await expect(banner).toContainText('MILESTONE · 10,000 STARS')
  expect(await marker()).toBe('1')
  await page.clock.fastForward(8_000)
  await expect(banner).toBeVisible()
  await page.clock.fastForward(2_100)
  await expect(banner).toHaveCount(0)
  await page.reload()
  await expect(replay).toBeVisible()
  await expect(banner).toHaveCount(0)
  await replay.click()
  await expect(banner).toContainText('MILESTONE · 10,000 STARS')
  for (const width of [320, 360, 370, 371, 375, 390, 580, 620, 621, 760, 761, 768, 1001, 1200, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 })
    await checkTrackAndWall(page, width)
    expect(await banner.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width === 320 || width === 1440) {
      await page.locator('.side-track').screenshot({ path: info.outputPath(`side-${width}.png`) })
      await banner.screenshot({ path: info.outputPath(`tui-${width}.png`) })
    }
  }
  await page.getByRole('button', { name: '关闭破万庆祝' }).click()
  await expect(banner).toHaveCount(0)
})

test('fallback stars never trigger the milestone, even at 10K', async ({ page }) => {
  await page.route('**/api/status', route => route.fulfill({ json: {
    ...initialStatus, side: { ...initialStatus.side, stars: 10_001, progressPct: 100, source: 'fallback' },
  } }))
  await visitHub(page)
  await expect(page.locator('.side-value')).toContainText('10,001')
  await expect(page.locator('.tui-celebration')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('cchub_tui_10k_celebrated'))).toBeNull()
})

test.describe('10K fireworks', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, reducedMotion: 'no-preference' })

  test('paints at most 2x, resizes and stops immediately for reduced motion', async ({ page }, info) => {
    await page.route('**/api/status', route => route.fulfill({ json: {
      ...initialStatus, side: { ...initialStatus.side, source: 'live', stars: 10_023, progressPct: 100 },
    } }))
    await visitHub(page)
    const canvas = page.locator('.tui-celebration canvas')
    await expect(page.locator('.whale-sea .whale')).toHaveCSS('animation-name', 'swim')
    await expect(canvas).toHaveJSProperty('width', 780)
    await expect(canvas).toHaveJSProperty('height', 1688)
    await expect(canvas).toHaveCSS('pointer-events', 'none')
    const frame = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL().length)
    const first = await frame()
    await expect.poll(frame).not.toBe(first)
    await page.screenshot({ path: info.outputPath('fireworks-mobile.png'), scale: 'css' })
    await page.setViewportSize({ width: 1366, height: 768 })
    await expect(canvas).toHaveJSProperty('width', 2732)
    await expect(canvas).toHaveJSProperty('height', 1536)
    await page.screenshot({ path: info.outputPath('fireworks.png'), scale: 'css' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(canvas).toHaveCount(0)
    await expect(page.locator('.whale-sea .whale')).toHaveCSS('animation-name', 'none')
    await expect(page.locator('.tui-banner .whale')).toHaveCSS('animation-name', 'none')
    await page.getByRole('button', { name: '关闭破万庆祝' }).click()
    await expect(page.locator('.tui-celebration')).toHaveCount(0)
  })
})

test('all three background engines paint on high density displays and respect motion preferences', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({
    baseURL, deviceScaleFactor: 2, viewport: { width: 1440, height: 940 }, reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  await visitHub(page)
  await expect(page.getByRole('progressbar', { name: '解锁进度' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const counter = page.locator('.star-count')
  await expect.poll(() => counter.evaluate(el => el.textContent === el.getAttribute('aria-label'))).toBe(true)
  const canvas = page.locator('.backdrop-canvas')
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

test('admin navigation, messages and contributors fit even with long handles and offline avatars', async ({ page }) => {
  const login = 'dev-' + 'x'.repeat(35)
  const avatar_url = 'https://avatars.githubusercontent.com/u/9919?v=4'
  await page.route('https://avatars.githubusercontent.com/**', route => route.abort())
  await page.route('**/api/auth/me', route => route.fulfill({ json: {
    user: { github_id: 'dev-admin-1', login, name: null, avatar_url, isAdmin: true }, devMockEnabled: false,
  } }))
  await page.route('**/api/flags?*', route => route.fulfill({ json: {
    total: 1, flags: [{
      id: 'sample', user_login: login, user_avatar: avatar_url, can_delete: true,
      content: 'x'.repeat(140), created_at: initialStatus.updated_at,
    }],
  } }))
  await page.route('**/api/contributors', route => route.fulfill({ json: {
    repo: 'cchub-org/cchub', repoUrl: 'https://github.com/cchub-org/cchub', live: true,
    contributors: Array.from({ length: 13 }, (_, index) => {
      const handle = index ? 'dev-contributor-' + index : login
      return { login: handle, avatar_url, html_url: 'https://github.com/' + handle, contributions: index ? 1 : 1512 }
    }),
  } }))
  await visitHub(page)
  await expect(page.getByRole('button', { name: 'ADMIN', exact: true })).toBeVisible()
  await expect(page.locator('#flags .flag b')).toHaveText('@' + login)
  await expect(page.locator('.people b')).toHaveCount(12)
  await expect(page.locator('.people b').first()).toHaveText('@' + login)
  await expect(page.locator('.people .commit-badge').first()).toHaveText('1,512 commits')
  await expect(page.locator('.poke-target svg.avatar')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const width of [320, 360, 377, 390, 580, 761, 768, 820, 1001, 1150, 1200, 1240, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await checkTrackAndWall(page, width)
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
    await visitHub(page)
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
