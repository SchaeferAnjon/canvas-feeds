/** 画布订阅软件这一层的纯逻辑：列表、左栏分组、J / K、时间、设置、交给 AI 的话、划线定位 */
import { describe, expect, it } from 'vitest'
import type { ArticleRow, Feed, Folder } from '../src/shared/types'
import { ago, feedGroups, hostOf, keepOpen, readMinutes, step, tidySnippet } from '../src/shared/views'
import { cleanFolder, cleanRsshub, DEFAULT_FOLDER, folderFor, normalizeFeedsSettings, rememberFolder } from '../src/shared/settings'
import { chatPrompt, numbered, parsePoints, summaryPrompt } from '../src/main/ai'
import { findAnchor } from '../src/renderer/reading'

const row = (id: string, publishedAt: number, o: Partial<ArticleRow> = {}): ArticleRow => ({
  id,
  feedId: 'f1',
  title: id,
  publishedAt,
  fetchedAt: publishedAt,
  summary: '',
  enclosures: [],
  read: false,
  starred: false,
  later: false,
  highlightCount: 0,
  ...o,
})

const feed = (id: string, title: string, o: Partial<Feed> = {}): Feed => ({ id, url: `https://x/${id}`, title, kind: 'article', folderId: null, intervalMin: 30, mode: 'normal', digestEvery: 20, addedAt: 0, errorCount: 0, broken: false, unread: 0, ...o })

describe('列表', () => {
  it('只看未读时，开着的那篇读过了也留在原来的位置', () => {
    const prev = [row('a', 300), row('b', 200, { read: true }), row('c', 100)]
    const fresh = [row('a', 300), row('c', 100)]
    expect(keepOpen(fresh, prev, 'b').map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(keepOpen(fresh, prev, 'b')[1]!.read).toBe(true)
    // 开着的本来就在、没开着、不认得：原样
    expect(keepOpen(fresh, prev, 'a').map((r) => r.id)).toEqual(['a', 'c'])
    expect(keepOpen(fresh, prev, null).map((r) => r.id)).toEqual(['a', 'c'])
    expect(keepOpen(fresh, prev, 'zzz').map((r) => r.id)).toEqual(['a', 'c'])
    // 最旧的那篇：接在最后
    expect(keepOpen([row('a', 300)], [row('a', 300), row('z', 1)], 'z').map((r) => r.id)).toEqual(['a', 'z'])
  })

  it('J / K：从第一篇开始，到头不动', () => {
    const l = [row('a', 3), row('b', 2), row('c', 1)]
    expect(step(l, null, 1)).toBe('a')
    expect(step(l, 'a', 1)).toBe('b')
    expect(step(l, 'c', 1)).toBe('c')
    expect(step(l, 'a', -1)).toBe('a')
    expect(step(l, 'b', -1)).toBe('a')
    expect(step(l, 'gone', 1)).toBe('a')
    expect(step([], 'a', 1)).toBe(null)
  })

  it('左栏：文件夹照 order，没文件夹的在最后；视图只列那一类的源；未读数加起来', () => {
    const folders: Folder[] = [
      { id: 'd2', name: '科技', order: 2 },
      { id: 'd1', name: '中文博客', order: 1 },
      { id: 'd3', name: '空的', order: 3 },
    ]
    const feeds = [feed('a', '少数派', { folderId: 'd1', unread: 2 }), feed('b', '阮一峰', { folderId: 'd1', unread: 3 }), feed('c', 'HN', { folderId: 'd2', unread: 1 }), feed('d', '宝玉', { kind: 'social', unread: 4 }), feed('e', '丢了文件夹的', { folderId: 'gone' })]
    const all = feedGroups(feeds, folders, 'all', '未分组')
    expect(all.map((g) => g.name)).toEqual(['中文博客', '科技', '未分组'])
    expect(all[0]!.unread).toBe(5)
    expect(all[2]!.feeds.map((f) => f.title)).toEqual(['宝玉', '丢了文件夹的'])
    expect(feedGroups(feeds, folders, 'social').map((g) => [g.name, g.feeds.length])).toEqual([['未分组', 1]])
    // 稍后读、星标这类视图列全部的源
    expect(feedGroups(feeds, folders, 'later').length).toBe(3)
  })

  it('时间写法', () => {
    const now = new Date(2026, 10, 25, 15, 0).getTime()
    expect(ago(now - 20_000, now)).toBe('刚刚')
    expect(ago(now - 12 * 60_000, now)).toBe('12 分钟前')
    expect(ago(now - 3 * 3600_000, now)).toBe('3 小时前')
    expect(ago(new Date(2026, 10, 24, 22, 0).getTime(), now)).toBe('昨天')
    expect(ago(new Date(2026, 10, 20, 9, 0).getTime(), now)).toBe('11月20日')
    expect(ago(new Date(2025, 2, 1, 9, 0).getTime(), now)).toBe('2025年3月1日')
    expect(ago(now - 12 * 60_000, now, 'en')).toBe('12 min ago')
    // 将来的时间（源写错了）当刚刚
    expect(ago(now + 3600_000, now)).toBe('刚刚')
  })

  it('读完几分钟、域名', () => {
    expect(readMinutes('字'.repeat(800))).toBe(2)
    expect(readMinutes('word '.repeat(440))).toBe(2)
    expect(readMinutes('')).toBe(1)
    expect(hostOf('https://www.ruanyifeng.com/blog/x')).toBe('ruanyifeng.com')
    expect(hostOf(undefined)).toBe('')
    expect(tidySnippet('看了一遍账单。 缓存只认「从开头起」 。 Hello world. Next')).toBe('看了一遍账单。缓存只认「从开头起」。Hello world. Next')
  })
})

describe('设置', () => {
  it('没有、坏的都补成能用的默认', () => {
    const s = normalizeFeedsSettings({})
    expect(s).toMatchObject({ lang: 'auto', vault: null, readOnOpen: true, readOnScroll: true, autoSummary: false, saveFolder: DEFAULT_FOLDER, ai: null, followNotes: true, left: true, right: false })
    const bad = normalizeFeedsSettings({ lang: 'fr', vault: 'relative/path', saveFolder: '../外面', ai: { engine: 3 }, recentFolders: ['a', 'a', 7, '/b/'], folderByFeed: { f: '读/', g: 1 } })
    expect(bad.lang).toBe('auto')
    expect(bad.vault).toBe(null)
    expect(bad.saveFolder).toBe(DEFAULT_FOLDER)
    expect(bad.ai).toBe(null)
    expect(bad.recentFolders).toEqual(['a', 'b'])
    expect(bad.folderByFeed).toEqual({ f: '读' })
    // 外观：主题名不认得回默认
    expect(normalizeFeedsSettings({ appearance: { skin: 'nope', frame: 'a' } }).appearance.frame).toBe('a')
  })

  it('文件夹路径只要库里的', () => {
    expect(cleanFolder(' /阅读/本周/ ')).toBe('阅读/本周')
    expect(cleanFolder('a//b')).toBe('a/b')
    expect(cleanFolder('../x')).toBe(DEFAULT_FOLDER)
    expect(cleanFolder('.canvas-notes')).toBe(DEFAULT_FOLDER)
    expect(cleanFolder('')).toBe(DEFAULT_FOLDER)
    expect(cleanFolder(5)).toBe(DEFAULT_FOLDER)
  })

  it('存过一次：最近用的排前面，这个源下次先选它', () => {
    const s = normalizeFeedsSettings({ recentFolders: ['剪藏', '阅读'] })
    const r = rememberFolder(s, 'feedA', '阅读')
    expect(r.recentFolders).toEqual(['阅读', '剪藏'])
    expect(folderFor({ ...s, ...r }, 'feedA')).toBe('阅读')
    expect(folderFor(s, 'feedB')).toBe(DEFAULT_FOLDER)
  })

  it('RSSHub 地址：只认 http(s)，去掉末尾的 /；空是没填', () => {
    expect(cleanRsshub(' http://192.168.1.10:1200/ ')).toBe('http://192.168.1.10:1200')
    expect(cleanRsshub('')).toBe('')
    expect(cleanRsshub('ftp://x')).toBe(null)
    expect(cleanRsshub('不是网址')).toBe(null)
  })
})

describe('交给 AI 的话', () => {
  const a = { title: '缓存的价格', site: 'Simon Willison', paras: ['第一段讲背景。', '第二段讲数字：便宜十倍。'] }

  it('正文带段号，段号和阅读视图一样从 1 数；太长截掉', () => {
    expect(numbered(a.paras)).toBe('[1] 第一段讲背景。\n[2] 第二段讲数字：便宜十倍。')
    const long = numbered(Array.from({ length: 400 }, (_, i) => `第${i}段`.padEnd(60, '字')))
    expect(long.length).toBeLessThan(15_000)
    expect(long.endsWith('……（后面太长，没给）')).toBe(true)
    expect(summaryPrompt(a)).toContain('标题：缓存的价格\n来源：Simon Willison')
  })

  it('问这篇：带划线和想法、前面几轮、选中的那段', () => {
    const p = chatPrompt(a, [{ id: 'h', articleId: 'x', anchor: { quote: '便宜十倍' }, note: '真的吗', createdAt: 0, updatedAt: 0 }], [{ role: 'user', text: '先问一句' }, { role: 'assistant', text: '答了' }], '这段可信吗', '便宜十倍')
    expect(p).toContain('用户的划线：\n- 「便宜十倍」 想法：真的吗')
    expect(p).toContain('用户：先问一句\nAI：答了')
    expect(p).toContain('用户选中的那段：「便宜十倍」\n用户现在问：这段可信吗')
  })

  it('认 AI 回的要点', () => {
    expect(parsePoints('- 一\n- **二**\n\n- 三')).toEqual(['一', '二', '三'])
    expect(parsePoints('1. 甲\n2、乙\n3) 丙')).toEqual(['甲', '乙', '丙'])
    expect(parsePoints('前言\n• 甲\n• 乙')).toEqual(['甲', '乙'])
    expect(parsePoints('没有列表。只有两句话而已啊。')).toEqual(['没有列表。', '只有两句话而已啊。'])
    expect(parsePoints('')).toEqual([])
  })
})

describe('划线定位', () => {
  const text = '缓存很便宜。我们算过：缓存很便宜，便宜十倍。最后再说一次缓存很便宜。'
  it('同一句出现几次时，靠前后文找对那一处', () => {
    const second = text.indexOf('缓存很便宜', 6)
    expect(findAnchor(text, { quote: '缓存很便宜', prefix: '我们算过：', suffix: '，便宜十倍' })).toEqual({ start: second, end: second + 5 })
    expect(findAnchor(text, { quote: '缓存很便宜', prefix: '再说一次' })!.start).toBe(text.lastIndexOf('缓存很便宜'))
    // 没前后文：第一处；原文没了：null
    expect(findAnchor(text, { quote: '缓存很便宜' })!.start).toBe(0)
    expect(findAnchor(text, { quote: '找不到的字' })).toBe(null)
  })
})
