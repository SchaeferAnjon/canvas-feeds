/**
 * 界面文字施工（task-7p6yu，家族术语）的修前修后截图：FE_SHOTS=<目录> 才跑，文件名带 FE_SHOT_TAG（before / after）。
 * 修前那份构建用 FE_E2E_MAIN 指过去。薄荷、深湖两套：文章、存进画布笔记、订阅、今日一版、设置每一页（按左栏顺序）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { launch, LOOK } from './app'

const DIR = process.env.FE_SHOTS
const TAG = process.env.FE_SHOT_TAG ?? 'after'
test.skip(!DIR, '只在 FE_SHOTS 给了目录时截图')

for (const skin of ['mint', 'petrol'] as const) {
  test(`界面文字截图 · ${skin}`, async () => {
    test.setTimeout(180_000)
    const r = await launch({ fake: true, settings: { ...LOOK(skin, 'b', 'aurora') } })
    const { page } = r
    try {
      const shot = async (n: string) => {
        await page.mouse.move(0, 0)
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR!, `feeds-${skin}-${n}-${TAG}.png`) })
      }
      await expect(page.locator('.li, .soc').first()).toBeVisible()
      await page.locator('.li').first().click()
      await expect(page.getByTestId('article-body')).not.toBeEmpty()
      await shot('01-文章')
      await page.getByTestId('act-save').click()
      await expect(page.getByTestId('save-preview')).toContainText('created:')
      await shot('02-存进画布笔记')
      await page.keyboard.press('Escape')
      await page.getByTestId('add-feed').click()
      await shot('03-订阅')
      await page.keyboard.press('Escape')
      await page.locator('.ab').first().click()
      await page.waitForTimeout(600)
      await shot('04-今日一版')
      await page.getByTestId('open-settings').click()
      const tabs = page.locator('.set-nav button')
      const n = await tabs.count()
      for (let i = 0; i < n; i++) {
        await tabs.nth(i).click()
        await shot(`set-${String(i + 1).padStart(2, '0')}`)
      }
    } finally {
      await r.close()
    }
  })
}
