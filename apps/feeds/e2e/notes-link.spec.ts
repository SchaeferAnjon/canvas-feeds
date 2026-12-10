/**
 * 第二批和画布笔记、画布今日的联动（真的核心，本机抓；源是 e2e/feed-server.ts 在 127.0.0.1 随机端口上起的，不上真的网）：
 * - 存进去以前问的 AI 问答，存的时候一起写进那篇（和画布笔记读网页时问答记进剪藏同一个写法）；存过以后答一条记一条；关掉开关就不记。
 * - 存过以后再划的线，马上补进那篇的「划线」一节，一次提交。
 */
import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commits, launch, selectText, subscribeBlog } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
/** FE_SHOTS=<目录> 时顺手截几张（交付页用真核心走一遍的样子） */
const snap = async (page: Page, name: string) => {
  if (process.env.FE_SHOTS) await page.screenshot({ path: join(process.env.FE_SHOTS, `真核心-${name}.png`) })
}
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

async function askAi(page: Page, q: string) {
  const box = page.getByTestId('ai-panel').locator('textarea')
  await box.fill(q)
  await box.press('Enter')
  await expect(page.getByTestId('fe-answer').last()).toContainText(`你问的是「${q.slice(0, 30)}」`, { timeout: 15_000 })
}

test('问答记进这篇的笔记：存的时候带上已有的问答，存过以后答一条记一条；再划的线补进划线一节', async () => {
  const r = await launch({ fake: false })
  const { page, vault } = r
  const NOTE = '剪藏/提示词缓存省下的钱.md'
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.locator('.li').first().click()
    await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')

    // 还没存：开关开着，说明写「存进画布笔记后」
    await page.getByTestId('ai-btn').click()
    const sw = page.getByTestId('note-asks')
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await expect(sw).toContainText('保存到画布笔记后才记录')
    await askAi(page, '这篇的核心论点是什么')
    await expect(page.getByTestId('fe-noted')).toHaveCount(0)

    // 划一条线再存：存进去的那篇带划线、带刚才的问答（### 问的那句 + [!ai] AI 回答）
    await selectText(page, '不变的内容要放在最前面')
    await page.getByTestId('selbar').getByRole('button', { name: '划线' }).click()
    await expect(page.locator('.toast')).toContainText('已保存划线，保存到画布笔记时一起写入')
    await page.getByTestId('act-save').click()
    await expect(page.getByTestId('save-preview')).toContainText('### 这篇的核心论点是什么')
    await page.getByTestId('save-ok').click()
    await expect(page.locator('.toast')).toContainText(`已保存到画布笔记「${NOTE}」`, { timeout: 15_000 })
    let note = r.read(NOTE)
    expect(note).toContain('## 划线\n\n- ==不变的内容要放在最前面==\n')
    expect(note).toMatch(/### 这篇的核心论点是什么\n\n> \[!ai\] AI 回答 · Claude Code[^\n]*\[回到 AI 对话\]\(canvas-notes:\/\/chat\?key=feeds%3Aa_/)
    expect(note).toContain('> （假 AI）你问的是「这篇的核心论点是什么」')
    await expect(sw).toContainText('《提示词缓存省下的钱》')

    // 存过以后再划一条：马上补进划线一节，一次提交
    await selectText(page, '花费能降一个数量级')
    await page.getByTestId('selbar').getByRole('button', { name: '划线' }).click()
    await expect(page.locator('.toast')).toContainText(`并已添加到画布笔记「${NOTE}」`)
    note = r.read(NOTE)
    expect(note).toContain('- ==不变的内容要放在最前面==\n- ==花费能降一个数量级==\n')
    expect(note.indexOf('==花费能降一个数量级==')).toBeLessThan(note.indexOf('### 这篇的核心论点是什么'))
    expect(commits(vault)[0]).toBe('划线：提示词缓存省下的钱')

    // 选中一段问 AI：答完记进那篇（带选中的那段、回原文的链接），回答下面写「已记进」
    await selectText(page, '缓存只认「从开头起完全一样」的那一段')
    await page.getByTestId('selbar').getByRole('button', { name: '问 AI' }).click()
    await askAi(page, '为什么要放在最前面')
    await expect(page.getByTestId('fe-noted').last()).toContainText(`已记进「${NOTE}」`)
    note = r.read(NOTE)
    expect(note).toContain(`### 为什么要放在最前面\n\n> 缓存只认「从开头起完全一样」的那一段\n> —— [提示词缓存省下的钱](${srv.url}/post/cache)`)
    expect(commits(vault)[0]).toBe('笔记：提示词缓存省下的钱 · 为什么要放在最前面')
    await snap(page, '问答记进笔记')

    // 关掉开关：再问不记
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await askAi(page, '关着开关问的')
    expect(r.read(NOTE)).not.toContain('关着开关问的')
  } finally {
    await r.close()
  }
})

test('稍后读进画布今日：L 加一行（@cn/tasks 写法）、链接打开那一篇、画布今日里勾上这边就拿掉、这边拿掉那边勾上', async () => {
  const r = await launch({ fake: false })
  const { page, app, vault } = r
  const LATER = '收件箱/稍后读.md'
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.locator('.li').first().click()
    await page.keyboard.press('l')
    await expect(page.locator('.toast')).toContainText('已添加到稍后读，画布今日中同步显示')
    const id = await page.locator('.li.on').getAttribute('data-id')
    expect(r.read(LATER)).toBe(`# 稍后读\n\n- [ ] 读：[提示词缓存省下的钱](canvas-feeds://item/${id})\n`)
    expect(commits(vault)[0]).toBe('稍后读：提示词缓存省下的钱')

    // 第二篇也加上；再拿掉：那一行勾上（读完了）
    await page.keyboard.press('j')
    await page.keyboard.press('l')
    await expect(page.locator('.toast')).toContainText('画布今日中同步显示')
    await page.keyboard.press('l')
    await expect(page.locator('.toast')).toContainText('已从稍后读移除，画布今日中已完成')
    expect(r.read(LATER)).toMatch(/- \[x\] 读：\[本地优先的阅读器\]\(canvas-feeds:\/\/item\/a_\w+\) ✅ \d{4}-\d{2}-\d{2}\n$/)
    expect(commits(vault)[0]).toBe('读完了：本地优先的阅读器')
    await snap(page, '稍后读进画布今日')

    // 画布今日里点那一行的链接：canvas-feeds://item/… 打开这一篇（先换到别的视图，看它切回来开着）
    await page.locator('.ab[data-view="starred"]').click()
    await app.evaluate(({ app }, url) => app.emit('open-url', { preventDefault() {} }, url), `canvas-feeds://item/${id}`)
    await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')

    // 画布今日里勾上第一篇（直接改文件，像画布今日那样）：窗口回到前面时，这边把它的稍后读拿掉
    writeFileSync(join(vault, LATER), r.read(LATER).replace('- [ ] 读：[提示词缓存省下的钱]', '- [x] 读：[提示词缓存省下的钱]'))
    await expect(page.locator('.ab[data-view="later"] .n')).toHaveText('1')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.locator('.ab[data-view="later"] .n')).toHaveCount(0)
  } finally {
    await r.close()
  }
})
