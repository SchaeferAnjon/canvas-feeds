// 应用图标（照画布今日 apps/today/scripts/make-icons.mjs）：design/feeds/icon/icon-feeds.svg 用 Playwright 的无头 Chromium 画成 1024 的 PNG，
// 出 build/icon.png（开发时的程序坞图标）和 build/icon.icns（打包用）。要 macOS 自带的 sips 和 iconutil。
//   node apps/feeds/scripts/make-icons.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(app, '../../design/feeds/icon/icon-feeds.svg'), 'utf8')
const build = join(app, 'build')
mkdirSync(build, { recursive: true })

const { chromium } = createRequire(import.meta.url)('@playwright/test')
// 本机装的 Playwright 浏览器版本可能比包要的旧：有哪个用哪个
const cache = join(process.env.HOME, 'Library/Caches/ms-playwright')
const shell = readdirSync(cache)
  .filter((d) => d.startsWith('chromium_headless_shell-'))
  .sort()
  .reverse()
  .map((d) => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'))
  .find((p) => existsSync(p))
const browser = await chromium.launch(shell ? { executablePath: shell } : {})
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`)
const png = join(build, 'icon.png')
await page.locator('svg').screenshot({ path: png, omitBackground: true })
await browser.close()

const tmp = mkdtempSync(join(tmpdir(), 'fe-icon-'))
const set = join(tmp, 'icon.iconset')
mkdirSync(set)
for (const s of [16, 32, 128, 256, 512]) {
  execFileSync('sips', ['-z', String(s), String(s), png, '--out', join(set, `icon_${s}x${s}.png`)], { stdio: 'ignore' })
  execFileSync('sips', ['-z', String(s * 2), String(s * 2), png, '--out', join(set, `icon_${s}x${s}@2x.png`)], { stdio: 'ignore' })
}
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(build, 'icon.icns')])
rmSync(tmp, { recursive: true, force: true })
console.log('build/icon.png、build/icon.icns 好了')
