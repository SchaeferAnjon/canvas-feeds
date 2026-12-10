/**
 * 起画布订阅（测试模式 FE_E2E=1：窗口不上屏、不抢焦点，访达、浏览器、打开 / 存储面板、提示框、系统菜单都换成记录器）：
 * 临时设置目录、临时的「画布笔记设置目录」（不读用户真的设置）、临时的画布笔记库（Git 仓库），AI 是假的（FE_AI_FAKE=1）。
 * 核心默认是真的（本机抓），测试里的源都是 e2e/feed-server.ts 在 127.0.0.1 随机端口上起的，不上真的网；fake: true 用核心的内存假实现（带演示数据，截图用）。
 */
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import electronPath from 'electron'

export interface Running {
  app: ElectronApplication
  page: Page
  root: string
  vault: string
  userData: string
  notesData: string
  read(path: string): string
  close(): Promise<void>
}

export interface LaunchOpts {
  /** 用核心的内存假实现（带演示数据） */
  fake?: boolean
  /** 假实现不带演示数据 */
  empty?: boolean
  /** 画布订阅自己的设置（外观测试里定死） */
  settings?: Record<string, unknown>
  /** 画布笔记设置目录里的 settings.json（lastVault 默认指向临时库） */
  notesSettings?: Record<string, unknown>
  /** 库里先放的文件 */
  files?: Record<string, string>
  /** 不建库（测「没有库」） */
  noVault?: boolean
  env?: Record<string, string>
  size?: { width: number; height: number }
  /** 接着用上一次的目录（重开软件） */
  root?: string
  /** 库的文件夹名（底栏写它）；官网截图用「我的笔记」，不让「测试库」出现在给外人看的图里 */
  vaultName?: string
  /** 起打好的包（.app 里 Contents/MacOS 下的那个程序），不给就起 out/ 里构建好的 */
  exe?: string
}

/** 测试里的外观：不跟画布笔记，主题和风格定死 */
export const LOOK = (skin: string, frame: 'a' | 'b' = 'b', winBg = 'aurora') => ({ followNotes: false, appearance: { followSystem: false, skin, day: 'mint', night: 'petrol', frame, winBg } })

export async function launch(o: LaunchOpts = {}): Promise<Running> {
  const again = !!o.root
  const root = o.root ?? mkdtempSync(join(tmpdir(), 'fe-e2e-'))
  const vault = join(root, o.vaultName ?? '测试库')
  const userData = join(root, 'user-data')
  const notesData = join(root, 'notes-data')
  if (!again) {
    mkdirSync(userData, { recursive: true })
    mkdirSync(notesData, { recursive: true })
    if (!o.noVault) {
      mkdirSync(vault, { recursive: true })
      execFileSync('git', ['init', '-q', '-b', 'main', vault])
      execFileSync('git', ['-C', vault, 'config', 'user.name', 'Test'])
      execFileSync('git', ['-C', vault, 'config', 'user.email', 'test@example.com'])
      for (const [name, content] of Object.entries({ '收件箱/欢迎.md': '# 欢迎\n', '剪藏/.keep': '', ...(o.files ?? {}) })) {
        mkdirSync(dirname(join(vault, name)), { recursive: true })
        writeFileSync(join(vault, name), content)
      }
      execFileSync('git', ['-C', vault, 'add', '-A'])
      execFileSync('git', ['-C', vault, 'commit', '-q', '-m', '样本'])
    }
    writeFileSync(join(notesData, 'settings.json'), JSON.stringify({ ...(o.noVault ? {} : { lastVault: vault }), ...(o.notesSettings ?? {}) }))
    // 打开先看文章列表（老测试照旧）；测今日一版的那几条给 startPage: 'today'
    writeFileSync(join(userData, 'settings.json'), JSON.stringify({ lang: 'zh', startPage: 'list', ...LOOK('mint'), ...(o.settings ?? {}) }))
  }
  const app = await electron.launch({
    executablePath: o.exe ?? (electronPath as unknown as string),
    // FE_E2E_MAIN=<别的构建的 out/main/index.js>：起另一份构建（交付时截修前、修后的并排图）
    args: o.exe ? [] : [process.env.FE_E2E_MAIN ?? join(__dirname, '../out/main/index.js')],
    env: {
      ...process.env,
      FE_E2E: '1',
      FE_USER_DATA: userData,
      FE_NOTES_DATA: notesData,
      FE_AI_FAKE: '1',
      FE_AI_FAKE_MS: '240',
      FE_DEVICE: 'mac-test',
      FE_NO_SCHEDULER: '1',
      ...(o.fake ? { FE_FAKE_CORE: '1' } : {}),
      ...(o.empty ? { FE_FAKE_EMPTY: '1' } : {}),
      ...(o.env ?? {}),
    },
  })
  const page = await app.firstWindow()
  await page.setViewportSize(o.size ?? { width: 1440, height: 887 })
  await expect(page.locator('.win')).toBeVisible()
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))))
  return {
    app,
    page,
    root,
    vault,
    userData,
    notesData,
    read: (p) => readFileSync(join(vault, p), 'utf8'),
    async close() {
      await app.close()
      rmSync(root, { recursive: true, force: true, maxRetries: 5 })
    },
  }
}

/** 软件替用户做了、但测试模式没真做的事（打开浏览器、打开面板……） */
export const screenLog = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { cnScreen: string[] }).cnScreen)

/** 库里的提交说明（新的在前） */
export const commits = (vault: string) => execFileSync('git', ['-C', vault, 'log', '--format=%s'], { encoding: 'utf8' }).trim().split('\n')

/** 订测试博客（直接给源地址），等三篇出来 */
export async function subscribeBlog(page: Page, url: string) {
  await page.getByTestId('add-feed').click()
  await page.getByTestId('add-input').fill(url)
  await page.getByTestId('add-find').click()
  await page.getByTestId('candidate').first().getByTestId('subscribe').click()
  await expect(page.locator('.toast')).toContainText('已订阅', { timeout: 15_000 })
  await expect(page.locator('.li')).toHaveCount(3, { timeout: 15_000 })
}

/** 在正文里含 text 的那一段选中 text，像人一样松开鼠标 */
export async function selectText(page: Page, text: string) {
  await expect(page.getByTestId('article-body')).toContainText(text)
  await page.evaluate((text) => {
    const p = [...document.querySelectorAll('[data-testid="article-body"] [data-para]')].find((x) => x.textContent!.includes(text))!
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
    let node = w.nextNode() as Text
    while (node && !node.data.includes(text)) node = w.nextNode() as Text
    const at = node.data.indexOf(text)
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + text.length)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  }, text)
}

