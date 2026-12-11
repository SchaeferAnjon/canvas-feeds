/**
 * 打好的 Canvas Feeds.app 在测试模式下起得来、能用（窗口不上屏，照画布今日 e2e/t8-packaged.spec.ts）：
 * 订一个本机假源（e2e/feed-server.ts，127.0.0.1 随机端口）、读一篇、存进临时的画布笔记库（一次提交）、设置 › 一般 › 关于 写着版本号，
 * 关掉、量退出用了多久；版本号、Bundle ID、链接登记、图标都在包里，签名校验过得去。没打包时跳过。
 *   默认测 pnpm --filter @cn/feeds-app dist:mac 打的本机包（release/mac-arm64/）；
 *   FE_APP=<某个 .app> 测别的，比如发版脚本打的 release/<版本>/mac/mac-arm64/Canvas Feeds.app（发布包还要带着 app-update.yml、Developer ID 签名）
 */
import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { commits, launch } from './app'
import { startFeedServer } from './feed-server'

const BUNDLE = process.env.FE_APP ?? join(__dirname, '../release/mac-arm64/Canvas Feeds.app')
const EXE = join(BUNDLE, 'Contents/MacOS/Canvas Feeds')
const VERSION = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')).version as string

test('打好的 Canvas Feeds.app：测试模式起得来，订阅本机假源、读一篇、存进画布笔记，版本、名字、链接登记、签名都对，退出快', async () => {
  test.skip(!existsSync(EXE), '还没打包')
  // Intel 的包在 Apple 芯片上走 Rosetta：V8 现编的代码也要转译，点「存进画布笔记」到弹窗出来量到过 34 秒（本机原生 arm64 不到 1 秒），等久一点
  const rosetta = process.arch === 'arm64' && execFileSync('lipo', ['-archs', EXE], { encoding: 'utf8' }).trim() === 'x86_64'
  const wait = rosetta ? 120_000 : 15_000
  test.setTimeout(rosetta ? 480_000 : 120_000)
  const plist = readFileSync(join(BUNDLE, 'Contents/Info.plist'), 'utf8')
  expect(plist).toContain('<string>com.jiazonghan.canvasfeeds</string>')
  expect(plist).toContain('<string>canvas-feeds</string>')
  expect(plist).toContain('<string>Canvas Feeds</string>')
  expect(plist).toMatch(new RegExp(`<key>CFBundleShortVersionString</key>\\s*<string>${VERSION.replace(/\./g, '\\.')}</string>`))
  expect(existsSync(join(BUNDLE, 'Contents/Resources/icon.icns'))).toBe(true)
  execFileSync('codesign', ['--verify', '--deep', '--strict', BUNDLE])
  if (process.env.FE_APP) {
    expect(readFileSync(join(BUNDLE, 'Contents/Resources/app-update.yml'), 'utf8')).toContain('repo: canvas-feeds')
    const sig = spawnSync('codesign', ['-dvv', BUNDLE], { encoding: 'utf8' }).stderr
    expect(sig).toMatch(/Authority=Developer ID Application:/)
    expect(sig).toMatch(/flags=0x10000\(runtime\)/)
  }

  const srv = await startFeedServer()
  const r = await launch({ exe: EXE })
  const { page, app, vault } = r
  let closed = false
  try {
    expect(await app.evaluate(({ app }) => [app.isPackaged, app.getName(), app.getVersion()])).toEqual([true, 'Canvas Feeds', VERSION])
    // 订阅：贴网页地址，找到 RSS，订上，三篇出来
    await page.getByTestId('add-feed').click()
    await page.getByTestId('add-input').fill(`${srv.url}/blog`)
    await page.getByTestId('add-find').click()
    const cand = page.getByTestId('candidate').first()
    await expect(cand).toContainText(`${srv.url}/feed.xml`, { timeout: wait })
    await cand.getByTestId('subscribe').click()
    await expect(page.locator('.toast')).toContainText('已订阅「测试博客」', { timeout: wait })
    await expect(page.locator('.li')).toHaveCount(3, { timeout: wait })
    // 读一篇：正文出来（jsdom + Readability 在包里加载得了）
    await page.locator('.li').first().click()
    await expect(page.getByTestId('article-body')).toContainText('上个月我把所有调用 API 的脚本都改成了带缓存的写法')
    // 存进临时库：剪藏的写法、一次提交
    await page.getByTestId('act-save').click({ timeout: wait })
    await expect(page.getByTestId('save-dialog')).toContainText('剪藏/提示词缓存省下的钱.md', { timeout: wait })
    await page.getByTestId('save-ok').click()
    await expect(page.locator('.toast')).toContainText('已保存到画布笔记「剪藏/提示词缓存省下的钱.md」', { timeout: wait })
    expect(r.read('剪藏/提示词缓存省下的钱.md')).toContain(`source: ${srv.url}/post/cache`)
    expect(commits(vault)[0]).toMatch(/提示词缓存省下的钱/)
    // 设置 › 一般 › 关于：版本号；测试模式没给 FE_UPDATE_URL，不查更新
    await page.getByTestId('open-settings').click()
    await expect(page.getByTestId('update-line')).toContainText(`版本 ${VERSION} · 开发版，不自动更新`)
    // 退出：叫软件退出（和 ⌘Q 一样走 app.quit），到主进程真的没了用了多久
    const proc = app.process()
    const gone = new Promise<void>((res) => (proc.exitCode !== null ? res() : proc.once('exit', () => res())))
    const t0 = Date.now()
    await app.evaluate(({ app }) => setTimeout(() => app.quit(), 0))
    await gone
    const ms = Date.now() - t0
    closed = true
    console.log(`退出用时 ${ms} ms`)
    expect(ms).toBeLessThan(rosetta ? 10_000 : 5_000)
  } finally {
    if (!closed) await app.close()
    rmSync(r.root, { recursive: true, force: true, maxRetries: 5 })
    await srv.close()
  }
})
