/**
 * 读：J / K、点开算读、S 星标、L 稍后读和稍后读视图、选中一段划线写想法、AI 摘要和问这篇（假 AI）、「第 N 段」跳过去、原网页。
 * 核心用内存假实现的演示数据（不联网）；窗口不上屏。
 */
import { expect, test, type Page } from '@playwright/test'
import { launch, screenLog, type Running } from './app'

let r: Running
let page: Page
test.beforeEach(async () => {
  r = await launch({ fake: true })
  page = r.page
})
test.afterEach(async () => r.close())

const opened = () => page.locator('.li.on, .soc.on')
const title = () => page.locator('.art h1')

/** 在正文第 n 段里选中 from 到 to 个字，像人一样松开鼠标 */
async function selectInPara(n: number, from: number, to: number) {
  await page.evaluate(
    ([n, from, to]) => {
      const p = document.querySelector(`[data-testid="article-body"] [data-para="${n}"]`)!
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
      let node = w.nextNode() as Text
      while (node && node.data.length < to) node = w.nextNode() as Text
      if (!node) throw new Error('这一段里没有那么长的一截字')
      const range = document.createRange()
      range.setStart(node, from)
      range.setEnd(node, Math.min(to, node.data.length))
      const s = getSelection()!
      s.removeAllRanges()
      s.addRange(range)
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    },
    [n, from, to] as const,
  )
}

test('J / K 走一篇一篇，点开就算读，S 星标、L 稍后读，稍后读视图里有它', async () => {
  await expect(page.locator('.li').first()).toBeVisible()
  const first = await page.locator('.li, .soc').first().getAttribute('data-id')
  const second = await page.locator('.li, .soc').nth(1).getAttribute('data-id')
  await page.keyboard.press('j')
  await expect(opened()).toHaveAttribute('data-id', first!)
  // 点开算读：未读小点没了
  await expect(opened().locator('.u')).toHaveCount(0)
  await page.keyboard.press('j')
  await expect(opened()).toHaveAttribute('data-id', second!)
  await page.keyboard.press('k')
  await expect(opened()).toHaveAttribute('data-id', first!)
  const t1 = await title().textContent()

  await page.keyboard.press('s')
  await expect(page.getByTestId('act-star')).toHaveClass(/on/)
  await page.keyboard.press('l')
  await expect(page.getByTestId('act-later')).toHaveClass(/on/)
  await expect(page.locator('.toast')).toContainText('已添加到稍后读')
  // 左图标栏稍后读那一格的数
  await expect(page.locator('.ab[data-view="later"] .n')).toHaveText('1')

  await page.locator('.ab[data-view="later"]').click()
  await expect(page.locator('.li, .soc')).toHaveCount(1)
  await expect(page.locator('.li .tt, .soc .tx').first()).toHaveText(t1!.trim())
  await page.locator('.ab[data-view="starred"]').click()
  await expect(page.locator('.li, .soc')).toHaveCount(1)
  // 再按 L：从稍后读拿掉
  await page.locator('.li, .soc').first().click()
  await page.keyboard.press('l')
  await expect(page.locator('.toast')).toContainText('已从稍后读移除')
  await expect(page.locator('.ab[data-view="later"] .n')).toHaveCount(0)
})

test('选中一段：划线、写想法；右栏划线列出来，点一条跳回正文；点划线能删', async () => {
  // 演示数据里「Prompt caching」那篇有好几段
  await page.locator('.li', { hasText: 'Prompt caching' }).first().click()
  await expect(page.locator('[data-testid="article-body"] [data-para="1"]')).toBeVisible()
  await selectInPara(1, 0, 8)
  await expect(page.getByTestId('selbar')).toBeVisible()
  await page.getByTestId('selbar').getByRole('button', { name: '划线' }).click()
  await expect(page.locator('mark.hl')).toHaveCount(1)
  await expect(page.locator('.toast')).toContainText('已保存划线')
  // 右栏自己开到「划线」
  await expect(page.getByTestId('hl-panel').locator('.hlcard')).toHaveCount(1)
  // 列表这一行带上划线小标
  await expect(opened().locator('.hlm')).toBeVisible()

  // 写想法：第二处
  await selectInPara(2, 0, 6)
  await page.getByTestId('selbar').getByRole('button', { name: '写想法' }).click()
  await page.getByTestId('note-pop').locator('textarea').fill('这句和缓存有关')
  await page.getByTestId('note-save').click()
  await expect(page.locator('mark.hl')).toHaveCount(2)
  await expect(page.locator('mark.hl.has-note')).toHaveCount(1)
  await expect(page.getByTestId('hl-panel').locator('.hlcard')).toHaveCount(2)
  await expect(page.getByTestId('hl-panel')).toContainText('这句和缓存有关')

  // 点第一条划线：改想法 / 删掉
  await page.locator('mark.hl').first().click()
  await expect(page.getByTestId('note-pop')).toBeVisible()
  await page.getByTestId('note-pop').getByRole('button', { name: '删除这条划线' }).click()
  await expect(page.locator('mark.hl')).toHaveCount(1)
  await expect(page.getByTestId('hl-panel').locator('.hlcard')).toHaveCount(1)

  // 划线视图：有划线的那篇
  await page.locator('.ab[data-view="highlights"]').click()
  await expect(page.locator('.li, .soc')).toHaveCount(1)
})

test('AI 摘要点了才生成，问这篇（假 AI），回答里的「第 1 段」点了跳过去', async () => {
  await page.locator('.li').first().click()
  await expect(page.getByTestId('ai-summary')).toContainText('点一下')
  await page.getByTestId('gen-summary').click()
  await expect(page.getByTestId('ai-summary').locator('li')).toHaveCount(3, { timeout: 15_000 })
  await expect(page.getByTestId('ai-summary')).toContainText('Claude Code')
  // 换一篇再回来：摘要还在（存在这台 Mac 上）
  await page.keyboard.press('j')
  await page.keyboard.press('k')
  await expect(page.getByTestId('ai-summary').locator('li')).toHaveCount(3)

  await page.getByTestId('ai-btn').click()
  await expect(page.getByTestId('ai-sees')).toContainText('这篇文章')
  const box = page.getByTestId('ai-panel').locator('textarea')
  await box.fill('这篇说了什么')
  await box.press('Enter')
  const ans = page.getByTestId('fe-answer').last()
  await expect(ans).toContainText('（假 AI）你问的是「这篇说了什么」', { timeout: 15_000 })
  await expect(page.getByTestId('ai-panel').locator('.um')).toContainText('这篇说了什么')
  await ans.locator('.cite', { hasText: '第 1 段' }).click()
  await expect(page.locator('[data-testid="article-body"] [data-para="1"]')).toHaveClass(/flash/)

  // 选中一段问 AI：那段带进去当引文
  await page.evaluate(() => {
    const p = document.querySelector('[data-testid="article-body"] [data-para="1"]')!
    const range = document.createRange()
    range.selectNodeContents(p)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await page.getByTestId('selbar').getByRole('button', { name: '问 AI' }).click()
  await box.fill('这段可信吗')
  await box.press('Enter')
  await expect(page.getByTestId('fe-answer')).toHaveCount(2, { timeout: 15_000 })
  await expect(page.getByTestId('ai-panel').locator('.uq')).toHaveCount(1)

  // AI 出错：说一句，能重试
  await box.fill('（测试：AI 出错）')
  await box.press('Enter')
  await expect(page.getByTestId('fe-answer').last()).toContainText('测试用的失败', { timeout: 15_000 })
})

test('O 开原网页，「在浏览器里打开」交给系统浏览器（测试里只记下）', async () => {
  await page.locator('.li').first().click()
  await page.keyboard.press('o')
  await expect(page.getByTestId('web-panel')).toBeVisible()
  await page.getByTestId('web-external').click()
  await expect.poll(async () => (await screenLog(r.app)).some((x) => x.startsWith('用浏览器打开 http'))).toBe(true)
  // 再按 O 收起
  await page.keyboard.press('o')
  await expect(page.getByTestId('web-panel')).toHaveCount(0)
})

test('滚过算读：列表往下滚，滚出上沿的几行标成已读，往回滚不算', async () => {
  await expect(page.locator('.li').first()).toBeVisible()
  const unread0 = await page.locator('[data-testid="list"] .u').count()
  const firstId = await page.locator('[data-testid="list"] [data-id]').first().getAttribute('data-id')
  // 像人一样滚：鼠标放在列表上滚轮往下
  const box = (await page.getByTestId('list').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 250)
    await page.waitForTimeout(80)
  }
  await expect(page.locator(`[data-id="${firstId}"] .u`)).toHaveCount(0)
  const unread1 = await page.locator('[data-testid="list"] .u').count()
  expect(unread1).toBeLessThan(unread0)
  // 左栏「全部」的未读数跟着少
  await expect(page.locator('.ph .cnt')).not.toHaveText(`${unread0} 篇未读`)
})

test('⌘K 搜本机文章，回车开第一条', async () => {
  await page.keyboard.press('Meta+k')
  await page.getByTestId('search-input').fill('缓存')
  await expect(page.getByTestId('search').locator('.pal-row').first()).toBeVisible()
  const want = await page.getByTestId('search').locator('.pal-row b').first().textContent()
  await page.getByTestId('search-input').press('Enter')
  await expect(title()).toHaveText(want!)
})
