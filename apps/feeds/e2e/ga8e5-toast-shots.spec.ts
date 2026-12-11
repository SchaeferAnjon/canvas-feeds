// 提示弹在左栏底部（task-ga8e5）交付页的截图：B 风格，浅色薄荷、深色深湖，本机假源（虚构的博客）。
// 真点：订阅、存进画布笔记（「已保存到画布笔记「…」」带两颗按钮）；隐藏左栏后按 R 抓取。
// 改之前、改之后同一份脚本截（改之前用 FE_E2E_MAIN 指到旧的构建）：
// FE_SHOTS=<文件夹> FE_SHOT_TAG=before|after npx playwright test e2e/ga8e5-toast-shots.spec.ts
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { launch, LOOK, subscribeBlog } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

const SHOTS = process.env.FE_SHOTS
test.skip(!SHOTS, '只在截交付页的图时跑（给 FE_SHOTS）')
const TAG = process.env.FE_SHOT_TAG ?? 'after'
let srv: FeedServer
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv?.close())

for (const tone of ['light', 'dark'] as const) {
  test(`提示的位置：${tone}`, async () => {
    const r = await launch({ fake: false, settings: LOOK(tone === 'light' ? 'mint' : 'petrol') })
    const { page } = r
    try {
      await subscribeBlog(page, `${srv.url}/feed.xml`)
      await page.locator('.li').first().click()
      await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')
      await page.getByTestId('act-save').click()
      await page.getByTestId('save-ok').click()
      await expect(page.locator('.toast')).toContainText('已保存到画布笔记')
      await page.waitForTimeout(600)
      await page.screenshot({ path: join(SHOTS!, `feeds-${tone}-展开-${TAG}.png`) })
      await page.getByRole('button', { name: '隐藏左栏' }).click()
      await page.locator('.body > .center').click({ position: { x: 5, y: 200 } })
      await page.keyboard.press('r')
      await expect(page.locator('.toast')).toContainText('抓取完成', { timeout: 15_000 })
      await page.waitForTimeout(600)
      await page.screenshot({ path: join(SHOTS!, `feeds-${tone}-收起-${TAG}.png`) })
    } finally {
      await r.close()
    }
  })
}
