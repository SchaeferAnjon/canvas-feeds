/**
 * 官网（画布笔记官网的 #feeds 一节）用的截图：真软件（测试模式，窗口不上屏）、真核心，源是这里在 127.0.0.1 随机端口上起的几个编的订阅
 * （没有真实的媒体和人名，文章是编的），AI 是假的（FE_AI_FAKE=1）。薄荷（浅）、深湖（深），浮岛书桌 + 极光。
 *   FE_SITE_SHOTS=<目录> npx playwright test e2e/shots-site.spec.ts   （在 apps/feeds 下，先 npx electron-vite build）
 * 窗口 1420 × 799，webContents.capturePage 拍 2 倍的 PNG；转 JPG、挑哪几张由用的地方决定。
 */
import { expect, type ElectronApplication, test } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, LOOK, selectText } from './app'

const OUT = process.env.FE_SITE_SHOTS
test.skip(!OUT, '只在出截图时跑（FE_SITE_SHOTS=<目录>）')

const W = 1420
const H = 799

type Post = { title: string; ago: number; paras: string[] }
type Src = { slug: string; title: string; folder: string; posts: Post[] }

/** 编的订阅：四个文件夹、八个源；时间是「多少分钟前」，起服务时换成真的时间，列表里写「x 小时前」 */
const SOURCES: Src[] = [
  {
    slug: 'slow',
    title: '慢读周刊',
    folder: '读书',
    posts: [
      {
        title: '在自己电脑上读完八百个订阅',
        ago: 50,
        paras: [
          '订阅源本来就是公开的，抓取这件事放在自己的电脑上做就够了，不需要一台替你熬夜的服务器，也不用把读了什么交给别人。',
          '我订了八百多个源。每一轮开始时只问一句「有没有新的」，大多数源回一个 304，表示没变，什么也不用下载，所以一整轮四十秒就走完了。',
          '真正花时间的是读。我给自己定了一条规矩：先看摘要，觉得值得再点开；点开以后划下想留的句子，读完只把真正有用的那一篇存进笔记。',
          '一年下来，笔记库里只多了两百来篇文章，每一篇都带着当时的划线和我自己写的一两句想法。翻回去看，比收藏夹里几千个没打开过的链接有用得多。',
          '订阅是一种克制的读法：你决定看什么，看完了就是看完了，没有无穷无尽往下滑的那一页。',
        ],
      },
      { title: '为什么我又开始写长信', ago: 300, paras: ['长信慢，慢才写得清楚一件事。', '这一期说说给朋友写信的三年。'] },
      { title: '读书笔记该记什么', ago: 1500, paras: ['只记你会再用到的。', '其余的交给原书。'] },
    ],
  },
  {
    slug: 'margin',
    title: '书页边上',
    folder: '读书',
    posts: [
      { title: '十一月的五本书', ago: 140, paras: ['这个月读得慢，五本里有两本是重读。', '最喜欢的是一本讲河流的散文集。'] },
      { title: '一本好的工具书长什么样', ago: 900, paras: ['目录比正文重要。', '索引比目录重要。'] },
    ],
  },
  {
    slug: 'design',
    title: '设计日报',
    folder: '设计',
    posts: [
      { title: '中文排版里的标点挤压', ago: 95, paras: ['两个全角标点挨在一起时，中间会空出半个字。', '这一篇讲怎么让它们挤一挤。'] },
      { title: '把设置页做短的四个办法', ago: 420, paras: ['先问每一项有没有人改过。', '没人改的，删掉。'] },
      { title: '一张好看的空状态', ago: 1300, paras: ['空状态是第一次见面。', '告诉人下一步做什么。'] },
    ],
  },
  {
    slug: 'type',
    title: '字体与排版',
    folder: '设计',
    posts: [{ title: '宋体回来了', ago: 260, paras: ['标题用宋体，正文用黑体，是这两年网页上最常见的搭配。', '这一篇看看它为什么好读。'] }],
  },
  {
    slug: 'local',
    title: '本地优先通讯',
    folder: '科技',
    posts: [
      { title: '文件比数据库活得久', ago: 70, paras: ['二十年前写的文本文件今天还能打开。', '二十年前的软件大多打不开了。'] },
      { title: '同步冲突没有你想的那么可怕', ago: 700, paras: ['大多数冲突发生在同一行。', '留两份，让人选。'] },
    ],
  },
  {
    slug: 'tools',
    title: '工具箱月刊',
    folder: '科技',
    posts: [{ title: '十一月：三个小工具', ago: 200, paras: ['一个看 JSON 的，一个改图片尺寸的，一个记时间的。'] }],
  },
  {
    slug: 'city',
    title: '城市观察',
    folder: '生活',
    posts: [
      { title: '一条街上的早餐地图', ago: 120, paras: ['从地铁口走到公司，路过十一家早餐店。', '我每家都吃了一遍。'] },
      { title: '旧厂房改成图书馆以后', ago: 1100, paras: ['周末人最多的是三楼的窗边。'] },
    ],
  },
  {
    slug: 'kitchen',
    title: '小厨房笔记',
    folder: '生活',
    posts: [{ title: '一锅番茄炖牛腩', ago: 360, paras: ['番茄分两次放：一次炖化，一次留块。', '最后十分钟再放土豆。'] }],
  },
]

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function startServer(): Promise<{ url: string; close(): Promise<void> }> {
  const now = Date.now()
  let base = ''
  const server: Server = createServer((req, res) => {
    const u = req.url ?? '/'
    const src = SOURCES.find((s) => u === `/${s.slug}.xml`)
    if (src) {
      const items = src.posts
        .map((p, i) => {
          const link = `${base}/${src.slug}/${i}`
          return `<item><title>${esc(p.title)}</title><link>${link}</link><guid>${link}</guid><pubDate>${new Date(now - p.ago * 60_000).toUTCString()}</pubDate><description>${esc(p.paras.map((x) => `<p>${x}</p>`).join(''))}</description></item>`
        })
        .join('')
      return void res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' }).end(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${src.title}</title><link>${base}/${src.slug}</link>${items}</channel></rss>`)
    }
    // 原网页（存进画布笔记带全文时抓它）
    const m = /^\/(\w+)\/(\d+)$/.exec(u)
    const page = m && SOURCES.find((s) => s.slug === m[1])?.posts[Number(m[2])]
    if (page) return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><head><title>${esc(page.title)}</title></head><body><article><h1>${esc(page.title)}</h1>${page.paras.map((x) => `<p>${esc(x)}</p>`).join('')}</article></body></html>`)
    if (u === '/subs.opml') {
      const folders = [...new Set(SOURCES.map((s) => s.folder))]
      const body = folders.map((f) => `<outline text="${f}">${SOURCES.filter((s) => s.folder === f).map((s) => `<outline type="rss" text="${s.title}" xmlUrl="${base}/${s.slug}.xml"/>`).join('')}</outline>`).join('')
      return void res.writeHead(200, { 'content-type': 'text/x-opml' }).end(`<?xml version="1.0"?><opml version="2.0"><head><title>订阅</title></head><body>${body}</body></opml>`)
    }
    res.writeHead(404).end()
  })
  return new Promise((r) =>
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      r({ url: base, close: () => new Promise((c) => server.close(() => c())) })
    }),
  )
}

async function capture(app: ElectronApplication): Promise<Buffer> {
  const b64 = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
  return Buffer.from(b64, 'base64')
}

for (const [skin, tone, lang] of [
  ['mint', 'light', 'zh'],
  ['petrol', 'dark', 'zh'],
  ['mint', 'en', 'en'],
] as const) {
  test(`官网截图：${tone}`, async () => {
    const zh = lang === 'zh'
    const srv = await startServer()
    const r = await launch({ settings: { ...LOOK(skin, 'b', 'aurora'), lang }, size: { width: W, height: H }, vaultName: zh ? '我的笔记' : 'My notes' })
    const { page, app } = r
    const shot = async (name: string) => {
      await page.mouse.move(700, 790)
      // 提示条（「划线记下了」这些）收掉再拍
      await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15_000 })
      await page.waitForTimeout(400)
      mkdirSync(OUT!, { recursive: true })
      writeFileSync(join(OUT!, `feeds-${name}-${tone}.png`), await capture(app))
    }
    try {
      await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]!.setContentSize(w as number, h as number), [W, H] as const)
      // 从 OPML 导入八个源（系统的选文件面板换成直接给一个），抓一轮
      const opml = join(r.root, 'subs.opml')
      writeFileSync(opml, await (await fetch(`${srv.url}/subs.opml`)).text())
      await app.evaluate(({ dialog }, f) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as typeof dialog.showOpenDialog
      }, opml)
      await page.getByTestId('add-feed').click()
      await page.getByTestId('import-opml').click()
      await expect(page.locator('.toast')).toContainText(zh ? '导入了 8 个源' : '8', { timeout: 15_000 })
      await page.keyboard.press('Escape')
      await page.getByTestId('refresh').click()
      await expect(page.locator('.li')).toHaveCount(SOURCES.reduce((n, s) => n + s.posts.length, 0), { timeout: 20_000 })

      // 1. 读一篇：AI 摘要、划了一句
      await page.locator('.li', { hasText: '在自己电脑上读完八百个订阅' }).click()
      await expect(page.getByTestId('article-body')).toContainText('订阅源本来就是公开的')
      await page.getByTestId('gen-summary').click()
      await expect(page.locator('.aicard ul li')).toHaveCount(3, { timeout: 15_000 })
      await selectText(page, '读完只把真正有用的那一篇存进笔记')
      await page.getByTestId('selbar').getByRole('button', { name: zh ? '划线' : 'Highlight' }).click()
      await expect(page.locator('mark.hl')).toHaveText('读完只把真正有用的那一篇存进笔记')
      await page.evaluate(() => getSelection()?.removeAllRanges())
      await page.waitForTimeout(1200)
      await shot('read')
      // 英文界面只要这一张
      if (!zh) return

      // 2. 存进画布笔记：放哪、带什么，下面是会写成的样子
      // 划完线右栏「划线」那一格的提示还开着：先收掉，再点工具条上的「存进画布笔记」
      await page.keyboard.press('Escape')
      await page.getByTestId('act-save').click()
      await expect(page.getByTestId('save-dialog')).toBeVisible()
      await expect(page.getByTestId('save-preview')).toContainText('created:', { timeout: 15_000 })
      await shot('save')
      await page.keyboard.press('Escape')

      // 3. 今日一版
      await page.locator('.ab[data-view="today"]').click()
      await expect(page.getByTestId('today-page')).toBeVisible()
      await page.getByTestId('act-remake').click()
      await expect(page.getByTestId('ed-lead')).toBeVisible({ timeout: 15_000 })
      await shot('today')
    } finally {
      await r.close()
      await srv.close()
    }
  })
}
