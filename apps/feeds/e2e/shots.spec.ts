/**
 * 截图（交付页、设计复审用）：FE_SHOTS=<目录> 才跑。核心用内存假实现的演示数据（时间固定，每次一样），两套主题：薄荷（浅）、深湖（深），都是浮岛书桌 + 极光。
 *   FE_SHOTS=/tmp/x npx playwright test e2e/shots.spec.ts
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { launch, LOOK } from './app'

const DIR = process.env.FE_SHOTS
test.skip(!DIR, '只在 FE_SHOTS 给了目录时截图')

for (const [skin, name] of [
  ['mint', '薄荷'],
  ['petrol', '深湖'],
] as const) {
  test(`截图：${name}`, async () => {
    const r = await launch({ fake: true, settings: { ...LOOK(skin, 'b', 'aurora') } })
    const { page } = r
    try {
      const shot = async (n: string) => {
        await page.waitForTimeout(250)
        await page.screenshot({ path: join(DIR!, `${name}-${n}.png`) })
      }
      await expect(page.locator('.li, .soc').first()).toBeVisible()
      await page.locator('.li').first().click()
      await expect(page.getByTestId('article-body')).not.toBeEmpty()
      await shot('1-文章')
      await page.getByTestId('gen-summary').click()
      await expect(page.locator('.aicard ul li').first()).toBeVisible()
      await page.waitForTimeout(1200)
      await shot('2-摘要')
      await page.getByTestId('ai-btn').click()
      await page.locator('.chips button').first().click()
      await expect(page.getByTestId('fe-answer').first()).toBeVisible({ timeout: 15_000 })
      await shot('3-问AI')
      await page.locator('.ab[data-view="social"]').click()
      await page.waitForTimeout(300)
      await shot('4-社交')
      await page.locator('.ab[data-view="all"]').click()
      await page.locator('.li').first().click()
      await page.getByTestId('act-save').click()
      await expect(page.getByTestId('save-preview')).toContainText('created:')
      await shot('5-存进画布笔记')
      await page.keyboard.press('Escape')
      await page.getByTestId('add-feed').click()
      await shot('6-订阅')
      await page.keyboard.press('Escape')
      await page.getByTestId('open-settings').click()
      await page.locator('.set-nav button').filter({ hasText: '抓取' }).click()
      await shot('7-设置')
    } finally {
      await r.close()
    }
  })
}
