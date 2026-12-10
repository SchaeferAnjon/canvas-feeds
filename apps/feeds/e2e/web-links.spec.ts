/**
 * 原网页那一格里点链接（真的核心，源和原网页都是 e2e/feed-server.ts 在 127.0.0.1 随机端口上起的）：
 * 新窗口打开的链接、普通链接都交给系统浏览器（测试模式只记下），这一格留在原文；同页锚点（#far）照旧在格里滚过去。
 * 点是真的鼠标事件：主进程往这一格的网页里发按下、松开（sendInputEvent），和人点的一样带用户手势。
 */
import { expect, test, type ElectronApplication } from '@playwright/test'
import { launch, screenLog, type Running } from './app'
import { startFeedServer, type FeedServer } from './feed-server'

let srv: FeedServer
let r: Running
test.beforeAll(async () => {
  srv = await startFeedServer()
})
test.afterAll(async () => srv.close())
test.afterEach(async () => r?.close())

/** 原网页那一格的网页（<webview> 的 webContents）里跑一句 JS */
const inWeb = <T>(app: ElectronApplication, js: string) =>
  app.evaluate(({ webContents }, js) => {
    const wc = webContents.getAllWebContents().find((w) => w.getType() === 'webview')
    if (!wc) throw new Error('原网页那一格还没开')
    return wc.executeJavaScript(js) as Promise<unknown>
  }, js) as Promise<T>

/** 网页现在的地址 */
const webUrl = (app: ElectronApplication) =>
  app.evaluate(({ webContents }) => webContents.getAllWebContents().find((w) => w.getType() === 'webview')?.getURL() ?? '')

/** 像人一样点这一格网页里的 #id：在它正中按下、松开 */
async function clickInWeb(app: ElectronApplication, id: string) {
  const box = await inWeb<{ x: number; y: number }>(app, `(() => { const b = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: Math.round(b.x + 12), y: Math.round(b.y + b.height / 2) } })()`)
  await app.evaluate(({ webContents }, { x, y }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getType() === 'webview')!
    wc.sendInputEvent({ type: 'mouseMove', x, y })
    wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 })
    wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 })
  }, box)
}

test('原网页里点「新窗口打开」和普通链接都交给系统浏览器，这一格留在原文；同页锚点在格里滚过去', async () => {
  // 这台机器负载高时起软件、订阅、开原网页加起来会过一分半
  test.setTimeout(180_000)
  r = await launch({ fake: false })
  const { page, app } = r
  const page0 = `${srv.url}/links/page`
  await page.getByTestId('add-feed').click()
  await page.getByTestId('add-input').fill(`${srv.url}/links.xml`)
  await page.getByTestId('add-find').click()
  await page.getByTestId('candidate').first().getByTestId('subscribe').click()
  await expect(page.locator('.li')).toHaveCount(1, { timeout: 15_000 })
  await page.locator('.li').first().click()
  await page.keyboard.press('o')
  await expect(page.getByTestId('web-panel')).toBeVisible()
  // 等原网页画好
  await expect.poll(() => inWeb<string>(app, `document.readyState === 'complete' && document.getElementById('plain') ? 'ok' : ''`).catch(() => ''), { timeout: 20_000 }).toBe('ok')
  await expect(page.locator('.web .addr .path')).toHaveText('/links/page')
  const opened = async () => (await screenLog(app)).filter((x) => x.startsWith('用浏览器打开 '))

  // 1. 标着新窗口打开的链接：交给系统浏览器，格里还是原文
  await clickInWeb(app, 'blank')
  await expect.poll(opened, { timeout: 10_000 }).toEqual([`用浏览器打开 ${srv.url}/elsewhere/new`])
  expect(await webUrl(app)).toBe(page0)

  // 2. 普通链接：也交给系统浏览器，格里不跳走
  await clickInWeb(app, 'plain')
  await expect.poll(opened, { timeout: 10_000 }).toEqual([`用浏览器打开 ${srv.url}/elsewhere/new`, `用浏览器打开 ${srv.url}/elsewhere/plain`])
  // 等一会儿，确定格里没有晚一步跳走
  await page.waitForTimeout(600)
  expect(await webUrl(app)).toBe(page0)
  expect(await inWeb<string>(app, 'document.title')).toBe('三种链接')
  expect(srv.hits.filter((h) => h.startsWith('/elsewhere/'))).toEqual([])
  await expect(page.locator('.web .addr .path')).toHaveText('/links/page')

  // 3. 同页锚点：照旧在格里，滚到文末那一处，地址栏跟着带上 #far，不交给浏览器
  expect(await inWeb<number>(app, 'scrollY')).toBe(0)
  await clickInWeb(app, 'anchor')
  await expect.poll(() => webUrl(app)).toBe(`${page0}#far`)
  await expect.poll(() => inWeb<number>(app, `Math.round(document.getElementById('far').getBoundingClientRect().top)`)).toBeLessThan(50)
  expect(await inWeb<number>(app, 'scrollY')).toBeGreaterThan(2000)
  await expect(page.locator('.web .addr .path')).toHaveText('/links/page#far')
  expect(await opened()).toHaveLength(2)
})
