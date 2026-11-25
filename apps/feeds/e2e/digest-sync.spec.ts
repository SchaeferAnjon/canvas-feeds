/**
 * 第二批：汇总模式、同步状态、给画布笔记文件夹首页组件写的那一份（真的核心，本机抓；源在 127.0.0.1 随机端口，AI 是假的）。
 * - 右键一个源「每 5 篇汇总成一条」：它的文章不逐篇进全部；「现在汇总」合成一条，列表里一行，点开看要点、值得看、其余几篇，盖住的几篇一起标已读；
 *   点开这个源照样逐篇列；改回逐条又进全部。静音：只在点开它时看得到。
 * - 底栏同步那一格：几台设备、多久前；点开看这台设备、还没写出去几条，「现在同步」写进库里的 .canvas-feeds/。
 * - userData/widget.json：每个订阅文件夹（和全部）最新的几篇，画布笔记文件夹首页的「画布订阅」组件读它。
 */
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, subscribeBlog } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

test('汇总模式：不逐篇进全部，现在汇总合成一条，点开要点和几篇，盖住的标已读；静音只在点开时看', async () => {
  const r = await launch({ fake: false })
  const { page } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    const feedRow = page.locator('.row.feed[data-feed="测试博客"]')
    await feedRow.click({ button: 'right' })
    await page.getByTestId('mode-digest-5').click()
    await expect(page.locator('.toast')).toContainText('每 5 篇汇总成一条')
    await expect(feedRow.getByTestId('feed-mode')).toBeVisible()
    await page.locator('.ab[data-view="all"]').click()
    await expect(page.locator('.li')).toHaveCount(0)
    // 现在汇总：三篇不够五篇也合成
    await feedRow.click({ button: 'right' })
    await page.getByTestId('digest-now').click()
    await expect(page.locator('.toast')).toContainText('合成了 1 条汇总', { timeout: 15_000 })
    const dg = page.locator('.li')
    await expect(dg).toHaveCount(1)
    await expect(dg.locator('.tt')).toHaveText('这几篇主要在讲本机抓取')
    await expect(dg.getByTestId('digest-mark')).toHaveText('汇总')
    await dg.click()
    const v = page.getByTestId('digest-view')
    await expect(v.locator('.aicard li')).toHaveText(['条件请求让一轮很快', '存进笔记的才进库'])
    await expect(v.getByTestId('digest-item')).toHaveCount(3)
    await expect(v).toContainText('值得看')
    await expect(v).toContainText('其余 2 篇')
    // 点开这个源：逐篇列，三篇都标成已读了
    await feedRow.click()
    await expect(page.locator('.li')).toHaveCount(3)
    await expect(page.locator('.li .u')).toHaveCount(0)
    // 从汇总里点一篇：去列表读它（左栏「全部」那一行）
    await page.locator('.left .lscroll > .row').first().click()
    await page.locator('.li').first().click()
    await v.getByTestId('digest-item').first().click()
    await expect(page.getByTestId('reader')).toBeVisible()
    // 静音
    await feedRow.click({ button: 'right' })
    await page.getByTestId('mode-muted').click()
    await expect(page.locator('.toast')).toContainText('静音了')
    // 改回逐条：又进全部
    await feedRow.click({ button: 'right' })
    await page.getByTestId('mode-normal').click()
    await page.locator('.left .lscroll > .row').first().click()
    await expect(page.locator('.li:not(:has([data-testid="digest-mark"]))')).toHaveCount(3)
  } finally {
    await r.close()
  }
})

test('同步状态：底栏一格，点开看设备和还没写出去几条，现在同步写进库；组件数据写进 widget.json', async () => {
  const r = await launch({ fake: false })
  const { page, vault, userData } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.locator('.li').first().click()
    await page.keyboard.press('s')
    const st = page.getByTestId('status-sync')
    await expect(st).toBeVisible()
    await st.click()
    const pop = page.getByTestId('sync-pop')
    await expect(pop.getByTestId('sync-device')).toContainText('这台 Mac')
    await pop.getByTestId('sync-now').click()
    await expect(pop).toContainText('还没写出去0 条')
    const files = readdirSync(join(vault, '.canvas-feeds'))
    expect(files.some((f) => /^mac-test-\w{4}\.jsonl$/.test(f))).toBe(true)
    await page.keyboard.press('Escape')
    await page.locator('.menu-scrim').click({ position: { x: 5, y: 5 } })
    await expect(st).toContainText('已读和划线同步 · 1 台设备')
    // 组件数据：全部和每个文件夹最新的几篇
    await expect.poll(() => existsSync(join(userData, 'widget.json')), { timeout: 10_000 }).toBe(true)
    await expect
      .poll(() => (JSON.parse(readFileSync(join(userData, 'widget.json'), 'utf8')) as { groups: { id: string; articles: unknown[] }[] }).groups.find((g) => g.id === 'all')?.articles.length, { timeout: 10_000 })
      .toBe(3)
  } finally {
    await r.close()
  }
})
