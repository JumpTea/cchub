import { expect, type Page } from '@playwright/test'

export async function visitHub(page: Page) {
  await page.goto('/')
  await page.locator('.site-content').waitFor({ state: 'attached' })
  if (await page.locator('.entry-gate').isVisible()) {
    await page.getByRole('button', { name: '我已满 18 岁 — 进入 cchub' }).click()
    await expect(page.locator('.entry-gate')).toHaveCount(0)
  }
}
