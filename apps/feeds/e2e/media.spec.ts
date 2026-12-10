/**
 * 第二批：图片、视频的看法和对照翻译（真的核心，本机抓；源是 e2e/feed-server.ts 在 127.0.0.1 随机端口上起的，不上真的网；AI 是假的）。
 * - 图片源：整栏瀑布流，点开大图，← → 换一张，esc 关。
 * - 视频源：左边封面列，阅读视图上面播放器，「分段」照简介里的时间点；存进画布笔记默认「剪藏/视频」。
 * - 对照翻译：每段下面一行译文（再点收起）；选中一段「翻译」出译文小框。
 */
import { expect, test, type Page } from '@playwright/test'
import { launch, selectText, subscribeBlog } from './app'
import { PICS, startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

async function subscribe(page: Page, url: string, n: number) {
  await page.getByTestId('add-feed').click()
  await page.getByTestId('add-input').fill(url)
  await page.getByTestId('add-find').click()
  await page.getByTestId('candidate').first().getByTestId('subscribe').click()
  await expect(page.locator('.toast')).toContainText('已订阅', { timeout: 15_000 })
  await expect(page.locator('[data-id]')).toHaveCount(n, { timeout: 15_000 })
}

test('图片源是瀑布流，点开大图换着看；视频源是封面列加播放器和分段，存进画布笔记默认「剪藏/视频」', async () => {
  const r = await launch({ fake: false })
  const { page } = r
  try {
    await subscribe(page, `${srv.url}/pics.xml`, 3)
    // 认成图片源：中间一栏整个是瀑布流，没有阅读视图
    await expect(page.locator('.split.pic .wall .pc')).toHaveCount(3)
    await expect(page.getByTestId('reader')).toHaveCount(0)
    const wall = await page.locator('.split.pic .wall').boundingBox()
    const center = await page.locator('.center').boundingBox()
    expect(wall!.width).toBeGreaterThan(center!.width * 0.9)
    await page.locator('.pc', { hasText: PICS[0]! }).click()
    const v = page.getByTestId('pic-viewer')
    await expect(v).toBeVisible()
    await expect(v.locator('.pcap .tt')).toHaveText(PICS[0]!)
    await expect(page.getByTestId('pic-big')).toHaveAttribute('src', `${srv.url}/img/p0.png`)
    await page.keyboard.press('ArrowRight')
    await expect(v.locator('.pcap .tt')).toHaveText(PICS[1]!)
    // 点开算读
    await expect(page.locator('.pc.rd')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(v).toHaveCount(0)

    await subscribe(page, `${srv.url}/videos.xml`, 2)
    await expect(page.locator('.vlist .vc')).toHaveCount(2)
    await page.locator('.vc', { hasText: '我们拍了一部纪录片' }).click()
    await expect(page.getByTestId('video-player').locator('video')).toHaveAttribute('src', `${srv.url}/media/v1.mp4`)
    const parts = page.getByTestId('video-parts')
    await expect(parts.getByTestId('chapter')).toHaveText(['00:00开场', '02:15为什么选冰岛', '09:40冰川上的无人机'])
    await parts.getByTestId('chapter').nth(1).click()
    // 视频不放 AI 摘要卡
    await expect(page.getByTestId('ai-summary')).toHaveCount(0)
    await page.locator('.vc', { hasText: '第二个视频' }).click()
    await expect(parts).toContainText('简介里没写时间点')
    await parts.getByRole('button', { name: '保存到画布笔记' }).click()
    await expect(page.getByTestId('save-dialog').locator('.seg button.on')).toHaveText('剪藏/视频')
    await page.getByTestId('save-ok').click()
    await expect(page.locator('.toast')).toContainText('已保存到画布笔记「剪藏/视频/第二个视频.md」', { timeout: 15_000 })
  } finally {
    await r.close()
  }
})

test('对照翻译：每段下面一行译文、再点收起、划线照样能划；中文的不用翻；选中一段「翻译」出译文', async () => {
  const r = await launch({ fake: false })
  const { page } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.locator('.li').first().click()
    await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')
    // 中文的文章、中文界面：不用翻
    await page.getByTestId('bilingual').click()
    await expect(page.locator('.toast')).toContainText('这篇已经是要的语言了，不用翻')
    await page.getByTestId('bilingual').click()

    await subscribe(page, `${srv.url}/en.xml`, 1)
    await page.locator('.li').first().click()
    await expect(page.locator('.art h1')).toHaveText('Prompt caching saves money')
    await page.getByTestId('bilingual').click()
    const body = page.getByTestId('article-body')
    await expect(body.locator('[data-para="1"]')).toHaveAttribute('data-tr', '（译）Last month I', { timeout: 15_000 })
    await expect(body.locator('[data-para="3"]')).toHaveAttribute('data-tr', /^（译）Long system/)
    await expect(page.getByTestId('bilingual')).toContainText('收起对照')
    // 译文不进正文的字：划线照样划在原文上
    await selectText(page, 'identical prefix')
    await page.getByTestId('selbar').getByRole('button', { name: '划线' }).click()
    await expect(page.locator('mark.hl')).toHaveText('identical prefix')
    // 收起
    await page.getByTestId('bilingual').click()
    await expect(body.locator('[data-tr]')).toHaveCount(0)
    // 再开：从缓存拿，马上有
    await page.getByTestId('bilingual').click()
    await expect(body.locator('[data-para="2"]')).toHaveAttribute('data-tr', /^（译）The cache on/)
    // 选中一段翻译
    await selectText(page, 'order of magnitude')
    await page.getByTestId('sel-translate').click()
    await expect(page.getByTestId('sel-tr-result')).toHaveText('（译）order of magnitude', { timeout: 15_000 })
  } finally {
    await r.close()
  }
})
