/**
 * 提示弹在左栏底部（偏好「提示弹在左栏底部」，task-ga8e5）：画布订阅和画布笔记同一份提示（@cn/design/toast）。
 * 真点（真的核心，本机假源）：订阅、存进画布笔记（「已保存到画布笔记「…」」带「在画布笔记打开」「撤销」两颗），点「撤销」真撤销；
 * 隐藏左栏后按 R 抓取，提示贴左图标栏右边、底栏上面。
 */
import { expect, type Locator, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { launch, subscribeBlog } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())

type Box = { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const inside = (a: Box, b: Box) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5
const apart = (a: Box, b: Box) => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5
async function settled(l: Locator) {
  let last = ''
  await expect
    .poll(async () => {
      const b = JSON.stringify(await l.boundingBox())
      const same = b === last
      last = b
      return same
    }, { intervals: [120] })
    .toBe(true)
}

test('存进画布笔记：提示在左栏最下面、两颗按钮都在框里，「撤销」真撤销；隐藏左栏后贴左图标栏右边、底栏上面', async () => {
  const r = await launch({ fake: false })
  const { page, vault } = r
  try {
    await subscribeBlog(page, `${srv.url}/feed.xml`)
    await page.locator('.li').first().click()
    await expect(page.locator('.art h1')).toHaveText('提示词缓存省下的钱')
    // 冲着画布笔记去的按钮用画布笔记的彩色 App 图标（task-a7qv9）
    await expect(page.getByTestId('act-save').locator('img.app-ic')).toHaveCount(1)
    await page.getByTestId('act-save').click()
    await page.getByTestId('save-ok').click()
    const toast = page.locator('.toast')
    await expect(toast).toContainText('已保存到画布笔记「剪藏/提示词缓存省下的钱.md」')
    await settled(toast)
    const left = await box(page.locator('.body > aside.left'))
    const t = await box(toast)
    expect(inside(t, left)).toBe(true)
    expect(apart(t, await box(page.locator('.body > .center')))).toBe(true)
    expect(Math.abs(left.y + left.height - 8 - (t.y + t.height))).toBeLessThanOrEqual(1)
    const open = toast.getByRole('button', { name: '在画布笔记打开' })
    const undo = toast.getByRole('button', { name: '撤销' })
    for (const b of [open, undo]) expect(inside(await box(b), t)).toBe(true)
    // 去画布笔记的那颗用画布笔记的彩色 App 图标（task-a7qv9）
    if (process.env.FE_TOAST_SHOT) await page.screenshot({ path: process.env.FE_TOAST_SHOT })
    await expect(open.locator('img.cn-toast-img')).toHaveCount(1)
    expect(existsSync(join(vault, '剪藏/提示词缓存省下的钱.md'))).toBe(true)
    await undo.click()
    await expect(toast).toContainText('已撤销')
    expect(existsSync(join(vault, '剪藏/提示词缓存省下的钱.md'))).toBe(false)

    // 隐藏左栏（标题栏那颗），按 R 抓取
    const leftW = left.width
    await page.getByRole('button', { name: '隐藏左栏' }).click()
    await expect(page.locator('.body > aside.left')).toHaveCount(0)
    await page.locator('.body > .center').click({ position: { x: 5, y: 200 } })
    await page.keyboard.press('r')
    await expect(toast).toContainText('抓取完成', { timeout: 15_000 })
    await settled(toast)
    const n = await box(toast)
    const rail = await box(page.locator('.body > nav.abar.l'))
    const bar = await box(page.locator('.status'))
    expect(Math.abs(n.x - (rail.x + rail.width + 8))).toBeLessThanOrEqual(1)
    expect(Math.abs(bar.y - 8 - (n.y + n.height))).toBeLessThanOrEqual(1)
    expect(apart(n, bar)).toBe(true)
    expect(Math.abs(n.width - (leftW - 16))).toBeLessThanOrEqual(1)
  } finally {
    await r.close()
  }
})
