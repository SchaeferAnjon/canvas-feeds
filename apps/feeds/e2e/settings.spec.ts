/**
 * 设置：库认出画布笔记现在用的那个、换一个、跟回去；RSSHub 地址、多久抓一轮、默认放哪、点开算读、外观；关掉重开都还在。
 */
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, screenLog } from './app'

test('设置改了马上存，关掉重开还在；库跟画布笔记，也能自己选', async () => {
  const r = await launch({ fake: true })
  const { page, app } = r
  let closed = false
  try {
    // 底栏：认出画布笔记现在用的库
    await expect(page.getByTestId('status-vault')).toContainText('测试库')
    await page.getByTestId('status-vault').click()
    await expect(page.locator('.sa-row, [data-row="vault"]').first()).toBeVisible()
    await expect(page.getByText('跟画布笔记现在用的这个库')).toBeVisible()

    // 换一个库（系统的选文件夹面板测试里换成直接给一个）
    const other = join(r.root, '另一个库')
    mkdirSync(other)
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
    }, other)
    await page.getByTestId('choose-vault').click()
    await expect(page.getByText('自己选的')).toBeVisible()
    await expect(page.getByTestId('status-vault')).toContainText('另一个库')

    // 默认放哪
    await page.getByTestId('save-folder-input').fill('阅读/本周')
    await page.getByTestId('save-folder-save').click()

    // 抓取：RSSHub 地址（不是 http 的不收）、多久抓一轮
    await page.locator('nav button, .st-nav button, [role="tab"]').filter({ hasText: '抓取' }).first().click()
    await page.getByTestId('rsshub-input').fill('ftp://不对')
    await page.getByTestId('rsshub-save').click()
    await expect(page.getByText('RSSHub 地址要以 http:// 或 https:// 开头')).toBeVisible()
    await page.getByTestId('rsshub-input').fill('http://192.168.1.10:1200/')
    await page.getByTestId('rsshub-save').click()
    await expect(page.getByTestId('rsshub-input')).toHaveValue('http://192.168.1.10:1200')

    // 一般：关掉「点开算读」
    await page.locator('nav button, .st-nav button, [role="tab"]').filter({ hasText: '一般' }).first().click()
    await page.getByRole('switch', { name: '点开算读' }).or(page.locator('[aria-label="点开算读"]')).first().click()

    // 外观：浮岛书桌换成照 VS Code
    await page.locator('nav button, .st-nav button, [role="tab"]').filter({ hasText: '外观' }).first().click()
    await page.getByText('照 VS Code').first().click()
    await expect(page.locator('.win')).toHaveClass(/\bfa\b/)

    const saved = JSON.parse(readFileSync(join(r.userData, 'settings.json'), 'utf8'))
    expect(saved).toMatchObject({ vault: other, saveFolder: '阅读/本周', readOnOpen: false, appearance: { frame: 'a' } })

    await app.close()
    closed = true
    // 重开：都还在
    const again = await launch({ fake: true, root: r.root })
    try {
      await expect(again.page.locator('.win')).toHaveClass(/\bfa\b/)
      await expect(again.page.getByTestId('status-vault')).toContainText('另一个库')
      // 点开不算读了：未读小点还在
      const first = again.page.locator('.li').first()
      await first.click()
      await expect(first.locator('.u')).toHaveCount(1)
      await again.page.getByTestId('open-settings').click()
      await again.page.locator('nav button, .st-nav button, [role="tab"]').filter({ hasText: '库' }).first().click()
      await expect(again.page.getByTestId('save-folder-input')).toHaveValue('阅读/本周')
      // 跟回画布笔记的库
      await again.page.getByRole('button', { name: '跟画布笔记' }).click()
      await expect(again.page.getByTestId('status-vault')).toContainText('测试库')
    } finally {
      await again.close()
    }
  } finally {
    if (!closed) await r.close()
  }
})

test('设置 › 软件家族：列出画布笔记、画布今日这些，没装的能点下载（测试里只记下）', async () => {
  const r = await launch({ fake: true })
  try {
    await r.page.getByTestId('open-settings').click()
    await r.page.locator('.set-nav button').filter({ hasText: '软件家族' }).click()
    const notes = r.page.locator('.set-body').getByText('画布笔记', { exact: true }).first()
    await expect(notes).toBeVisible()
    await expect(r.page.locator('.set-body').getByText('画布今日', { exact: true }).first()).toBeVisible()
    // 画布订阅自己不列；画布笔记那张：存进哪个库、外观跟着它，画布今日那张：稍后读
    expect(await r.page.locator('.fm-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-app')))).toEqual(['canvas-notes', 'canvas-today'])
    expect(await r.page.locator('.fm-card[data-app="canvas-notes"] .fm-link').evaluateAll((els) => els.map((e) => e.getAttribute('data-row')))).toEqual(['cf-save', 'cf-look'])
    expect(await r.page.locator('.fm-card[data-app="canvas-today"] .fm-link').evaluateAll((els) => els.map((e) => e.getAttribute('data-row')))).toEqual(['cf-later'])
    await expect(r.page.locator('[data-app="canvas-feeds"]')).toHaveCount(0)
    // 「去外观」翻到外观页
    await r.page.locator('.fm-card[data-app="canvas-notes"] [data-row="cf-look"]').getByRole('button', { name: '去外观' }).click()
    await expect(r.page.locator('.set-nav button').filter({ hasText: '外观' })).toHaveAttribute('aria-current', 'page')
    await r.page.locator('.set-nav button').filter({ hasText: '软件家族' }).click()
    await r.page.locator('.set-body').getByRole('button', { name: '下载' }).first().click()
    await expect.poll(async () => (await screenLog(r.app)).some((x) => x.startsWith('用浏览器打开 https://'))).toBe(true)
  } finally {
    await r.close()
  }
})

test('没有画布笔记的库：底栏说一句，存进画布笔记时带去设置', async () => {
  const r = await launch({ fake: true, noVault: true })
  try {
    await expect(r.page.getByTestId('status-vault')).toContainText('还没连上画布笔记的库')
    await r.page.locator('.li').first().click()
    await r.page.getByTestId('act-save').click()
    await expect(r.page.getByTestId('save-dialog')).toContainText('还没有画布笔记的库')
    await r.page.getByText('去 设置 › 库 选一个').click()
    await expect(r.page.getByTestId('choose-vault')).toBeVisible()
  } finally {
    await r.close()
  }
})

test('设置 › 一般 › 关于：版本号和检查更新的状态（开发版不查、开关停用），底栏没有更新那一项', async () => {
  const r = await launch({ fake: true })
  const { page } = r
  try {
    const version = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')).version as string
    await page.getByTestId('open-settings').click()
    await expect(page.getByTestId('update-line')).toHaveText(`版本 ${version} · 开发版，不自动更新`)
    await expect(page.locator('[data-row="update"] .sw-toggle')).toBeDisabled()
    await expect(page.getByTestId('update-check')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('update-bar')).toHaveCount(0)
  } finally {
    await r.close()
  }
})
