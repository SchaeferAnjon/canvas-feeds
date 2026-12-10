/**
 * 测试用的源：127.0.0.1 上系统给的随机端口（不用 8765），一个 RSS（/feed.xml，带全文）、一个只给摘要的 Atom（/short.atom，原网页在 /page/…）、
 * 一张 OPML（/subs.opml），一个网页（/blog，<link rel=alternate> 指到 /feed.xml）；
 * 原网页那一格点链接用的：源 /links.xml 只有一篇，原网页 /links/page 上一个新窗口打开的链接、一个普通链接、一个同页锚点（#far）。测试不上真的网。
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FeedServer {
  url: string
  hits: string[]
  close(): Promise<void>
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const POSTS = [
  {
    slug: 'cache',
    title: '提示词缓存省下的钱',
    date: 'Tue, 24 Nov 2026 09:30:00 GMT',
    body: ['<p>上个月我把所有调用 API 的脚本都改成了带缓存的写法。</p>', '<p>缓存只认「从开头起完全一样」的那一段，所以不变的内容要放在最前面。</p>', '<p>结论：长系统提示加缓存，花费能降一个数量级。</p>', '<p><img src="/img/chart.png" alt="花费对比"></p>'],
  },
  {
    slug: 'local-first',
    title: '本地优先的阅读器',
    date: 'Mon, 23 Nov 2026 08:00:00 GMT',
    body: ['<p>订阅源是公开的，抓取可以在自己的电脑上做。</p>', '<p>条件请求让一轮八百个源只要四十秒。</p>'],
  },
  {
    slug: 'third',
    title: '第三篇：写博客的人又多了',
    date: 'Sun, 22 Nov 2026 07:00:00 GMT',
    body: ['<p>算法推荐让人疲惫，RSS 让读者自己决定看什么。</p>'],
  },
]

export const PICS = ['黑沙滩', '雾中的山', '京都，秋天的岚山']

export function rss(base: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>测试博客</title><link>${base}/blog</link><description>本机测试用的源</description>
${POSTS.map((p) => `<item><title>${esc(p.title)}</title><link>${base}/post/${p.slug}</link><guid>${base}/post/${p.slug}</guid><pubDate>${p.date}</pubDate><author>测试作者</author><description>${esc(p.body.join(''))}</description></item>`).join('\n')}
</channel></rss>`
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

export async function startFeedServer(): Promise<FeedServer> {
  const hits: string[] = []
  let base = ''
  const server: Server = createServer((req, res) => {
    const u = req.url ?? '/'
    hits.push(u)
    if (u === '/feed.xml') return void res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' }).end(rss(base))
    if (u === '/short.atom')
      return void res
        .writeHead(200, { 'content-type': 'application/atom+xml; charset=utf-8' })
        .end(`<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>只给摘要的源</title><id>${base}/short</id><updated>2026-11-24T10:00:00Z</updated><link href="${base}/short"/><entry><title>只有一句摘要</title><id>${base}/page/long</id><link href="${base}/page/long"/><updated>2026-11-24T10:00:00Z</updated><summary>点开看全文。</summary></entry></feed>`)
    if (u === '/subs.opml')
      return void res
        .writeHead(200, { 'content-type': 'text/x-opml' })
        .end(`<?xml version="1.0"?><opml version="2.0"><head><title>导出</title></head><body><outline text="科技"><outline type="rss" text="测试博客" xmlUrl="${base}/feed.xml"/><outline type="rss" text="只给摘要的源" xmlUrl="${base}/short.atom"/></outline></body></opml>`)
    if (u === '/blog') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><head><title>测试博客</title><link rel="alternate" type="application/rss+xml" title="测试博客" href="/feed.xml"></head><body><h1>测试博客</h1></body></html>`)
    if (u.startsWith('/post/') || u.startsWith('/page/')) {
      const p = POSTS.find((x) => u.endsWith(x.slug))
      const body = p ? p.body.join('') : '<p>这是原网页上的全文第一段，比摘要长得多。</p><p>第二段接着说，抓全文以后阅读视图里看得到。</p><p>第三段收尾。</p>'.repeat(4)
      return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><head><title>${p?.title ?? '长文'}</title></head><body><article><h1>${p?.title ?? '长文'}</h1>${body}</article></body></html>`)
    }
    // 图片源：每条一张图、一句话（核心认成「图片」）
    if (u === '/pics.xml')
      return void res
        .writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
        .end(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>测试图片</title><link>${base}/pics</link>${PICS.map((x, i) => `<item><title>${esc(x)}</title><link>${base}/pic/${i}</link><guid>${base}/pic/${i}</guid><pubDate>Tue, 24 Nov 2026 0${8 - i}:00:00 GMT</pubDate><description>${esc(`<p><img src="${base}/img/p${i}.png"></p><p>${x}</p>`)}</description></item>`).join('')}</channel></rss>`,
        )
    // 视频源：带视频附件（核心认成「视频」），简介里写了时间点
    if (u === '/videos.xml')
      return void res
        .writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
        .end(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>测试视频</title><link>${base}/videos</link><item><title>我们拍了一部纪录片</title><link>${base}/v/1</link><guid>${base}/v/1</guid><pubDate>Tue, 24 Nov 2026 08:00:00 GMT</pubDate><enclosure url="${base}/media/v1.mp4" type="video/mp4" length="1000"/><description>${esc('<p>这期讲怎么在冰岛拍纪录片。</p><p>00:00 开场</p><p>02:15 为什么选冰岛</p><p>09:40 冰川上的无人机</p>')}</description></item><item><title>第二个视频</title><link>${base}/v/2</link><guid>${base}/v/2</guid><pubDate>Mon, 23 Nov 2026 08:00:00 GMT</pubDate><enclosure url="${base}/media/v2.mp4" type="video/mp4" length="1000"/><description>${esc('<p>没有时间点的简介。</p>')}</description></item></channel></rss>`,
        )
    // 英文源（对照翻译用）
    if (u === '/en.xml')
      return void res
        .writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
        .end(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>English blog</title><link>${base}/en</link><item><title>Prompt caching saves money</title><link>${base}/en/1</link><guid>${base}/en/1</guid><pubDate>Tue, 24 Nov 2026 08:00:00 GMT</pubDate><description>${esc('<p>Last month I switched every script to cached prompts.</p><p>The cache only matches an identical prefix, so put the stable parts first.</p><p>Long system prompts plus caching cut the bill by an order of magnitude.</p>')}</description></item></channel></rss>`,
        )
    // 原网页那一格点链接：新窗口打开的、普通的、同页锚点
    if (u === '/links.xml')
      return void res
        .writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
        .end(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>链接测试</title><link>${base}/links</link><item><title>带三种链接的一篇</title><link>${base}/links/page</link><guid>${base}/links/page</guid><pubDate>Tue, 24 Nov 2026 08:00:00 GMT</pubDate><description>${esc('<p>原网页上有三种链接。</p>')}</description></item></channel></rss>`,
        )
    if (u === '/links/page')
      return void res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(
          `<!doctype html><html><head><title>三种链接</title><style>a{display:block;font-size:20px;padding:8px}</style></head><body><h1 id="top">三种链接</h1><a id="blank" href="${base}/elsewhere/new" target="_blank">新窗口打开</a><a id="plain" href="/elsewhere/plain">普通链接</a><a id="anchor" href="#far">跳到文末</a><div style="height:3000px"></div><h2 id="far">文末</h2><div style="height:2000px"></div></body></html>`,
        )
    if (u.startsWith('/elsewhere/')) return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><head><title>别的网页</title></head><body><h1>别的网页 ${esc(u)}</h1></body></html>`)
    if (u.startsWith('/media/')) return void res.writeHead(200, { 'content-type': 'video/mp4' }).end(Buffer.alloc(0))
    if (u.startsWith('/img/')) return void res.writeHead(200, { 'content-type': 'image/png' }).end(PNG)
    res.writeHead(404).end('not found')
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { url: base, hits, close: () => new Promise((r) => server.close(() => r())) }
}
