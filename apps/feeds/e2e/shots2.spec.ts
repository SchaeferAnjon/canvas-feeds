/**
 * 第二批的截图（交付页 152、设计复审用）：FE_SHOTS=<目录> 才跑。核心用内存假实现的演示数据，AI 是假的；薄荷（浅）、深湖（深），浮岛书桌 + 极光。
 *   FE_SHOTS=/tmp/x npx playwright test e2e/shots2.spec.ts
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
  test(`第二批截图：${name}`, async () => {
    const r = await launch({ fake: true, settings: { ...LOOK(skin, 'b', 'aurora'), startPage: 'today' } })
    const { page } = r
    try {
      const shot = async (n: string) => {
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR!, `${name}-${n}.png`) })
      }
      // 今日一版
      await expect(page.getByTestId('today-page')).toBeVisible()
      await page.getByTestId('act-remake').click()
      await expect(page.getByTestId('ed-lead')).toBeVisible({ timeout: 15_000 })
      await shot('01-今日一版')
      await page.getByTestId('ed-item').first().click()
      await expect(page.getByTestId('pick-panel')).toBeVisible()
      await shot('02-今日一版-这一篇')
      // 分拣台
      await page.locator('.ab[data-view="all"]').click()
      await page.keyboard.press('Meta+e')
      await expect(page.getByTestId('sort-card')).toBeVisible()
      await shot('03-分拣台')
      await page.keyboard.press('Escape')
      // 图片墙、大图
      await page.locator('.ab[data-view="picture"]').click()
      await expect(page.locator('.wall .pc').first()).toBeVisible()
      await shot('04-图片墙')
      await page.locator('.wall .pc').first().click()
      await expect(page.getByTestId('pic-viewer')).toBeVisible()
      await shot('05-大图')
      await page.keyboard.press('Escape')
      // 视频
      await page.locator('.ab[data-view="video"]').click()
      await page.locator('.vc').first().click()
      await expect(page.getByTestId('video-parts')).toBeVisible()
      await shot('06-视频')
      // 对照翻译（英文那篇）+ 右栏 AI 的「问答记进这篇的笔记」
      await page.locator('.ab[data-view="all"]').click()
      await page.locator('.li', { hasText: 'Show HN: I read 800 feeds' }).first().click()
      await page.getByTestId('bilingual').click()
      await expect(page.locator('[data-testid="article-body"] [data-para="1"]')).toHaveAttribute('data-tr', /（译）/, { timeout: 15_000 })
      if (!(await page.getByTestId('note-asks').isVisible())) await page.getByTestId('ai-btn').click()
      await expect(page.getByTestId('note-asks')).toBeVisible()
      await shot('07-对照翻译和问答记笔记')
      // 汇总模式：少数派每 5 篇汇总成一条，现在汇总
      const feedRow = page.locator('.row.feed[data-feed="少数派"]')
      await feedRow.click({ button: 'right' })
      await page.getByTestId('mode-digest-5').click()
      await feedRow.click({ button: 'right' })
      await page.getByTestId('digest-now').click()
      await expect(page.locator('.li:has([data-testid="digest-mark"])')).toBeVisible({ timeout: 15_000 })
      await page.locator('.li:has([data-testid="digest-mark"])').click()
      await expect(page.getByTestId('digest-view')).toBeVisible()
      await shot('08-汇总')
      // 同步状态
      await page.getByTestId('status-sync').click()
      await expect(page.getByTestId('sync-pop')).toBeVisible()
      await shot('09-同步状态')
    } finally {
      await r.close()
    }
  })
}
