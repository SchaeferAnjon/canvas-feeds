/**
 * 第二批：今日一版（方向 B 做成首页）和分拣台（方向 C 做成快捷键）。真的核心（本机抓，源在 127.0.0.1 随机端口），AI 是假的。
 * - 今日一版：打开先看它；还没编时「现在编一版」；头条、版面、为什么选它；点一条右栏「这一篇」，稍后读、读全文；
 *   「不想看这类」进口味，再编一版左栏写「少看：…」；左栏这一版「已读 1 / 3」。
 * - 分拣台：⌘E 进来，一轮里还没读的一张一张：E 看过了、L 稍后读（也进画布今日）、S 存进笔记（直接存）、M 这个源少给我；分完一轮底栏记一轮；
 *   空格现在读：回列表开着这一篇。
 */
import { expect, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { launch, subscribeBlog } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

async function addEnglish(page: import('@playwright/test').Page, url: string) {
  await page.getByTestId('add-feed').click()
  await page.getByTestId('add-input').fill(url)
  await page.getByTestId('add-find').click()
  await page.getByTestId('candidate').first().getByTestId('subscribe').click()
  await expect(page.locator('.toast')).toContainText('已订阅', { timeout: 15_000 })
}

test('今日一版：首页、现在编一版、头条和版面、点一条看为什么、读全文、不想看这类进口味', async () => {
  const r = await launch({ fake: false, settings: { startPage: 'today' } })
  const { page } = r
  try {
    // 打开就是今日一版；还没有文章时编不出来，说清楚
    await expect(page.getByTestId('today-page')).toBeVisible()
    await expect(page.locator('.mast h1')).toHaveText('今日一版')
    await expect(page.locator('.ab[data-view="today"]')).toHaveClass(/on/)
    const make = page.getByTestId('ed-make')
    if (await make.isVisible()) {
      await make.click()
      await expect(page.getByTestId('ed-empty')).toContainText('尚无可编排的文章')
    }
    // 订两个源（订完回到列表看这个源），再回首页编
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await addEnglish(page, `${srv.url}/en.xml`)
    await page.locator('.ab[data-view="today"]').click()
    await expect(page.getByTestId('today-page')).toBeVisible()
    await page.getByTestId('act-remake').click()
    // 头条：两篇都在说（假 AI 把前两篇编成头条），版面「科技」两条，每条一句为什么
    await expect(page.getByTestId('ed-lead')).toContainText('本地优先的软件又流行起来了', { timeout: 15_000 })
    await expect(page.locator('.kick')).toContainText('头条')
    await expect(page.getByTestId('ed-lead-src')).toHaveCount(2)
    const sec = page.getByTestId('ed-section')
    await expect(sec).toHaveCount(1)
    await expect(sec.locator('h3')).toContainText('科技')
    await expect(sec.getByTestId('ed-item')).toHaveCount(2)
    await expect(sec.getByTestId('ed-item').first().locator('.why')).toHaveText('讲清楚了具体的数字')
    await expect(page.locator('.mast .sub')).toContainText('从 2 个订阅源、4 篇中选出 4 条')
    await expect(page.locator('.mast .sub')).toContainText('Claude Code 编')
    // 左栏：今天这一版「新 · 4 条」、版面、它按什么编
    await expect(page.getByTestId('ed-left-slot').filter({ hasText: '新 · 4 条' })).toHaveCount(1)
    await expect(page.getByTestId('ed-taste')).toContainText('AI 工程')
    await expect(page.getByTestId('status-next-edition')).toContainText('下一版')

    // 点一条：右栏「这一篇」，为什么在这一版；点开算读，左栏「已读 1 / 4」
    const first = sec.getByTestId('ed-item').first()
    const title = (await first.locator('.tt').textContent())!
    await first.click()
    const pick = page.getByTestId('pick-panel')
    await expect(pick.locator('.why-box')).toHaveText('为什么在这一版：讲清楚了具体的数字')
    await expect(pick.locator('.ptt')).toHaveText(title)
    await expect(page.getByTestId('ed-left-slot').filter({ hasText: '已读 1 / 4' })).toHaveCount(1)
    await pick.getByRole('button', { name: '稍后读' }).click()
    await expect(page.locator('.toast')).toContainText('已添加到稍后读')

    // 不想看这类：划掉，进口味；再编一版，左栏写「少看：…」
    const second = sec.getByTestId('ed-item').nth(1)
    const t2 = (await second.locator('.tt').textContent())!
    await second.hover()
    await second.getByTestId('ed-dislike').click()
    await expect(second).toHaveClass(/gone/)
    await page.getByTestId('act-remake').click()
    await expect(page.getByTestId('ed-taste')).toContainText(`少看：${t2.slice(0, 6)}`, { timeout: 15_000 })
    await page.getByTestId('open-settings').click()
    await page.locator('.set-nav button').filter({ hasText: '今日一版' }).click()
    await expect(page.locator('.set-row, [data-row="dislikes"]').filter({ hasText: '不想看这类' }).first()).toContainText('点过 1 次')
    await page.keyboard.press('Escape')

    // 读全文：回到文章列表，开着这一篇
    await page.getByTestId('ed-item').first().click()
    await page.getByTestId('pick-read').click()
    await expect(page.getByTestId('reader')).toBeVisible()
    await expect(page.locator('.art h1')).toHaveText((await page.locator('.li.on .tt').textContent())!)
    await expect(page.locator('.ab[data-view="all"]')).toHaveClass(/on/)
  } finally {
    await r.close()
  }
})

test('分拣台：⌘E 进来一张一张分，E / L / S / M 各去各的地方，分完记一轮；空格回列表读', async () => {
  const r = await launch({ fake: false })
  const { page, vault } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await addEnglish(page, `${srv.url}/en.xml`)
    await page.locator('.ab[data-view="all"]').click()
    await expect(page.locator('.li')).toHaveCount(4)
    await page.keyboard.press('Meta+e')
    const desk = page.getByTestId('sort-desk')
    await expect(desk).toBeVisible()
    await expect(desk.locator('.prog')).toContainText('已分 0 / 4')
    await expect(page.getByTestId('sort-left-left')).toContainText('4')
    const card = page.getByTestId('sort-card')
    const ids: string[] = []
    const next = async (key: string, counter: string) => {
      const id = (await card.getAttribute('data-id'))!
      ids.push(id)
      await page.keyboard.press(key)
      await expect(card).not.toHaveAttribute('data-id', id)
      if (counter) await expect(page.getByTestId(counter)).toContainText('1')
    }
    await next('e', 'sort-left-seen')
    await next('l', 'sort-left-later')
    expect(r.read('收件箱/稍后读.md')).toContain(`canvas-feeds://item/${ids[1]}`)
    await next('s', 'sort-left-saved')
    await expect(page.locator('.toast')).toContainText('已保存到画布笔记「剪藏/')
    await expect(desk.locator('.prog')).toContainText('已分 3 / 4')
    // M：这个源少给我（记进设置），这一轮分完了
    await page.keyboard.press('m')
    await expect(page.locator('.toast')).toContainText('以后少给你')
    await expect(page.getByTestId('sort-done')).toBeVisible()
    await expect(page.getByTestId('status-rounds')).toContainText('今天已分 1 轮')
    expect(existsSync(join(vault, '剪藏'))).toBe(true)
    // 回列表：分过的都标成已读了
    await page.getByTestId('sort-exit').click()
    await expect(page.locator('.li .u')).toHaveCount(0)
    const settings = JSON.parse(require('node:fs').readFileSync(join(r.userData, 'settings.json'), 'utf8')) as { less: string[] }
    expect(settings.less).toHaveLength(1)
  } finally {
    await r.close()
  }
})

test('分拣台：空格现在读，回到列表开着这一篇', async () => {
  const r = await launch({ fake: false })
  const { page } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.getByTestId('act-sort').click()
    const card = page.getByTestId('sort-card')
    const title = (await card.locator('h2').textContent())!
    await page.keyboard.press(' ')
    await expect(page.getByTestId('sort-desk')).toHaveCount(0)
    await expect(page.locator('.art h1')).toHaveText(title)
  } finally {
    await r.close()
  }
})
