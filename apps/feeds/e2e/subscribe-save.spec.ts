/**
 * 从头走一遍（真的核心，本机抓；源是 e2e/feed-server.ts 在 127.0.0.1 随机端口上起的，不上真的网）：
 * 粘网页地址找到源、订阅、文章出来、打开一篇、划线写想法、生成摘要、存进临时的画布笔记库 →
 * 库里那一篇是画布笔记剪藏的写法（frontmatter created + source、一级标题、来源行、正文），带 AI 总结块和划线，一次提交；撤回。
 * 再从 OPML 导入、RSSHub 地址关掉重开还在。
 */
import { expect, test } from '@playwright/test'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commits, launch } from './app'
import { startFeedServer, type FeedServer } from './feed-server'
// 画布笔记自己「剪藏这一页」的写法（同一个函数，不是抄的一份）
import { pageClipText } from '../../notes/src/main/web/page-clip'

let srv: FeedServer
/** FE_SHOTS=<目录> 时顺手截几张（交付页用真核心走一遍的样子） */
const snap = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.FE_SHOTS) await page.screenshot({ path: join(process.env.FE_SHOTS, `真核心-${name}.png`) })
}
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

test('订阅 → 读 → 划线 → 摘要 → 存进画布笔记（剪藏格式、一次提交）→ 撤回', async () => {
  const r = await launch({ fake: false })
  const { page, vault } = r
  try {
    await expect(page.locator('.empty-left')).toContainText('尚无订阅')
    await page.getByTestId('add-feed').click()
    await page.getByTestId('add-input').fill(`${srv.url}/blog`)
    await page.getByTestId('add-find').click()
    const cand = page.getByTestId('candidate').first()
    await expect(cand).toContainText(`${srv.url}/feed.xml`, { timeout: 15_000 })
    await snap(page, '1-找到源')
    // 新建一个文件夹放进去
    await page.getByTestId('new-folder').click()
    await page.getByTestId('new-folder-name').fill('科技')
    await cand.getByTestId('subscribe').click()
    await expect(page.locator('.toast')).toContainText('已订阅「测试博客」', { timeout: 15_000 })
    await expect(page.locator('.row.feed[data-feed="测试博客"]')).toBeVisible()
    await expect(page.locator('.grp', { hasText: '科技' })).toBeVisible()
    await expect(page.locator('.li')).toHaveCount(3, { timeout: 15_000 })
    await expect(page.locator('.li .tt').first()).toHaveText('提示词缓存省下的钱')

    // 打开一篇：正文出来，点开算读
    await page.locator('.li').first().click()
    await expect(page.getByTestId('article-body')).toContainText('上个月我把所有调用 API 的脚本都改成了带缓存的写法')
    await expect(page.locator('.li.on .u')).toHaveCount(0)
    // 段落一段接一段往下排（以前窗口的 .body 样式漏进正文，几段并排成了几列）
    const [b1, b2] = await Promise.all([1, 2].map((n) => page.locator(`[data-testid="article-body"] [data-para="${n}"]`).boundingBox()))
    expect(b2!.y).toBeGreaterThanOrEqual(b1!.y + b1!.height - 1)
    expect(Math.abs(b2!.x - b1!.x)).toBeLessThan(2)
    // J / K
    await page.keyboard.press('j')
    await expect(page.locator('.art h1')).toHaveText('本地优先的阅读器')
    await page.keyboard.press('k')
    await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')

    // 划线写想法（等正文画好）
    await expect(page.getByTestId('article-body')).toContainText('结论')
    await page.evaluate(() => {
      const p = [...document.querySelectorAll('[data-testid="article-body"] [data-para]')].find((x) => x.textContent!.includes('结论'))!
      const node = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode() as Text
      const range = document.createRange()
      range.setStart(node, 3)
      range.setEnd(node, node.data.indexOf('，'))
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    await page.getByTestId('selbar').getByRole('button', { name: '写想法' }).click()
    await page.getByTestId('note-pop').locator('textarea').fill('画布笔记的 AI 对话也该这样')
    await page.getByTestId('note-save').click()
    await expect(page.locator('mark.hl')).toHaveText('长系统提示加缓存')
    await snap(page, '2-划线和想法')

    // 摘要
    await page.getByTestId('gen-summary').click()
    await expect(page.getByTestId('ai-summary').locator('li')).toHaveCount(3, { timeout: 15_000 })
    // 答完了（流着的时候也是三行）：卡头写上是谁写的
    await expect(page.getByTestId('ai-summary').locator('.hd .t3')).toContainText('Claude Code', { timeout: 15_000 })

    // 存进画布笔记
    await page.getByTestId('act-save').click()
    const dlg = page.getByTestId('save-dialog')
    await expect(dlg.locator('.seg button.on')).toHaveText('剪藏')
    await expect(page.getByTestId('save-preview')).toContainText(`source: ${srv.url}/post/cache`)
    await expect(page.getByTestId('save-preview')).toContainText('长系统提示加缓存')
    await expect(page.getByTestId('save-preview')).toContainText('[!ai] AI 总结')
    await snap(page, '3-存进画布笔记')
    await expect(dlg).toContainText('剪藏/提示词缓存省下的钱.md')
    await page.getByTestId('save-ok').click()
    await expect(page.locator('.toast')).toContainText('已保存到画布笔记「剪藏/提示词缓存省下的钱.md」')
    await snap(page, '4-存好了')

    const note = r.read('剪藏/提示词缓存省下的钱.md')
    // 画布笔记剪藏的写法（apps/notes/src/main/web/page-clip.ts pageClipText）
    expect(note).toMatch(new RegExp(`^---\\ncreated: \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}\\nsource: ${srv.url.replace(/[.]/g, '\\.')}/post/cache\\n---\\n# 提示词缓存省下的钱\\n\\n—— \\[提示词缓存省下的钱\\]\\(${srv.url.replace(/[.]/g, '\\.')}/post/cache\\)`))
    // 和画布笔记剪藏同一个函数写出来的开头一字不差（frontmatter、一级标题、来源行）
    const stamp = /^created: (.+)$/m.exec(note)![1]!
    const head = pageClipText({ url: `${srv.url}/post/cache`, title: '提示词缓存省下的钱', markdown: '正文在这' }, stamp).split('正文在这')[0]!
    expect(note.startsWith(head)).toBe(true)
    expect(note).toContain('上个月我把所有调用 API 的脚本都改成了带缓存的写法。')
    // AI 摘要写成 AI 总结块、划线和想法在「划线」一节
    expect(note).toMatch(/> \[!ai\] AI 总结 · Claude Code/)
    expect(note).toContain('长系统提示加缓存')
    expect(note).toContain('画布笔记的 AI 对话也该这样')
    // 图下进这篇的附件文件夹
    expect(note).not.toContain(`${srv.url}/img/chart.png`)
    expect(commits(vault)[0]).toMatch(/提示词缓存省下的钱/)

    // 撤销：反向提交一次（说明「撤销」+ 原来那次的说明），那篇没了
    await page.locator('.toast').getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('.toast')).toContainText('已撤销')
    expect(existsSync(join(vault, '剪藏/提示词缓存省下的钱.md'))).toBe(false)
    expect(commits(vault)[0]).toMatch(/^撤销存进画布笔记：提示词缓存省下的钱/)

    // 再存一次到别的文件夹：下次这个源先选它
    await page.getByTestId('act-save').click()
    await page.getByTestId('save-other').click()
    await page.getByTestId('save-other-input').fill('阅读/本周')
    await page.getByTestId('save-ok').click()
    await expect(page.locator('.toast')).toContainText('阅读/本周/提示词缓存省下的钱.md')
    expect(existsSync(join(vault, '阅读/本周/提示词缓存省下的钱.md'))).toBe(true)
    await page.keyboard.press('j')
    await page.getByTestId('act-save').click()
    await expect(page.getByTestId('save-dialog').locator('.seg button.on')).toHaveText('阅读/本周')
  } finally {
    await r.close()
  }
})

test('从 OPML 导入；RSSHub 地址存在核心里，关掉重开还在', async () => {
  const r = await launch({ fake: false })
  const { page, app } = r
  let closed = false
  try {
    const opml = join(r.root, 'subs.opml')
    writeFileSync(opml, await (await fetch(`${srv.url}/subs.opml`)).text())
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as typeof dialog.showOpenDialog
    }, opml)
    await page.getByTestId('add-feed').click()
    await page.getByTestId('import-opml').click()
    await expect(page.locator('.toast')).toContainText('已导入 2 个订阅源', { timeout: 15_000 })
    await expect(page.locator('.row.feed')).toHaveCount(2)
    await expect(page.locator('.grp', { hasText: '科技' })).toBeVisible()
    // 抓一次：文章进来（只给摘要的那篇能抓全文）
    await page.getByTestId('refresh').click()
    await expect(page.locator('.li', { hasText: '只有一句摘要' })).toBeVisible({ timeout: 15_000 })
    await page.locator('.li', { hasText: '只有一句摘要' }).click()
    await page.getByTestId('fetch-full').click()
    await expect(page.getByTestId('article-body')).toContainText('这是原网页上的全文第一段', { timeout: 15_000 })

    await page.getByTestId('open-settings').click()
    await page.locator('.set-nav button').filter({ hasText: '抓取' }).click()
    await page.getByTestId('rsshub-input').fill('http://127.0.0.1:1200')
    await page.getByTestId('rsshub-save').click()
    await expect(page.getByTestId('rsshub-input')).toHaveValue('http://127.0.0.1:1200')
    await app.close()
    closed = true
    const again = await launch({ fake: false, root: r.root })
    try {
      await expect(again.page.locator('.row.feed')).toHaveCount(2)
      await again.page.getByTestId('open-settings').click()
      await again.page.locator('.set-nav button').filter({ hasText: '抓取' }).click()
      await expect(again.page.getByTestId('rsshub-input')).toHaveValue('http://127.0.0.1:1200')
    } finally {
      await again.close()
    }
  } finally {
    if (!closed) await r.close()
  }
})

