/**
 * 列表、左栏分组、J / K、时间和字数怎么写：纯函数（界面和单元测试都用）。筛哪几篇是核心包 listArticles 做的，这里只管界面这一层。
 */
import type { ArticleRow, Feed, FeedKind, Folder, ViewId } from './types'
import { KINDS } from './types'

export const isKindView = (v: ViewId): v is FeedKind => (KINDS as readonly string[]).includes(v)

/**
 * 只看未读时，正开着的那篇读过了也留在列表原来的位置（不然一点开就从列表里跳走、J 跳两篇）：
 * fresh 是核心刚给的（只有未读），prev 是刚才画着的
 */
export function keepOpen(fresh: readonly ArticleRow[], prev: readonly ArticleRow[], open: string | null): ArticleRow[] {
  if (!open || fresh.some((r) => r.id === open)) return [...fresh]
  const was = prev.find((r) => r.id === open)
  if (!was) return [...fresh]
  const out = [...fresh]
  const at = out.findIndex((r) => r.publishedAt < was.publishedAt)
  out.splice(at < 0 ? out.length : at, 0, { ...was, read: true })
  return out
}

export interface FeedGroup {
  /** 文件夹编号；没文件夹的是 null */
  id: string | null
  name: string
  feeds: Feed[]
  unread: number
}

/** 左栏：这个视图里的源按文件夹排（文件夹照 order，没文件夹的在最后；源按名字） */
export function feedGroups(feeds: readonly Feed[], folders: readonly Folder[], view: ViewId, noFolder = '未分组'): FeedGroup[] {
  const shown = feeds.filter((f) => !isKindView(view) || f.kind === view)
  const cmp = (a: string, b: string) => a.localeCompare(b, 'zh-Hans-CN')
  const out: FeedGroup[] = []
  for (const d of [...folders].sort((a, b) => a.order - b.order)) {
    const fs = shown.filter((f) => f.folderId === d.id).sort((a, b) => cmp(a.title, b.title))
    if (fs.length) out.push({ id: d.id, name: d.name, feeds: fs, unread: fs.reduce((s, f) => s + f.unread, 0) })
  }
  const known = new Set(folders.map((d) => d.id))
  const rest = shown.filter((f) => !f.folderId || !known.has(f.folderId)).sort((a, b) => cmp(a.title, b.title))
  if (rest.length) out.push({ id: null, name: noFolder, feeds: rest, unread: rest.reduce((s, f) => s + f.unread, 0) })
  return out
}

/** J / K：下一篇、上一篇（没开着的从第一篇开始；到头了不动） */
export function step(list: readonly ArticleRow[], cur: string | null, d: 1 | -1): string | null {
  if (!list.length) return null
  const k = cur ? list.findIndex((i) => i.id === cur) : -1
  if (k < 0) return list[0]!.id
  const n = k + d
  return n < 0 || n >= list.length ? cur : list[n]!.id
}

/** 列表里的时间：刚刚、12 分钟前、3 小时前、昨天、11月20日、2025年3月1日 */
export function ago(ms: number, now: number, lang: 'zh' | 'en' = 'zh'): string {
  const d = Math.max(0, now - ms)
  const m = Math.floor(d / 60_000)
  const zh = lang === 'zh'
  if (m < 1) return zh ? '刚刚' : 'just now'
  if (m < 60) return zh ? `${m} 分钟前` : `${m} min ago`
  const h = Math.floor(m / 60)
  const a = new Date(ms)
  const b = new Date(now)
  const sameDay = (x: Date, y: Date) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
  if (h < 24 && sameDay(a, b)) return zh ? `${h} 小时前` : `${h} h ago`
  if (sameDay(a, new Date(b.getFullYear(), b.getMonth(), b.getDate() - 1))) return zh ? '昨天' : 'yesterday'
  if (h < 24) return zh ? `${h} 小时前` : `${h} h ago`
  const md = zh ? `${a.getMonth() + 1}月${a.getDate()}日` : a.toLocaleDateString('en', { month: 'short', day: 'numeric' })
  if (a.getFullYear() === b.getFullYear()) return md
  return zh ? `${a.getFullYear()}年${md}` : a.toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })
}

/** 读完大约几分钟（中文按 400 字一分钟，英文按 220 词） */
export function readMinutes(text: string): number {
  const han = (text.match(/[一-鿿]/g) ?? []).length
  const words = (text.replace(/[一-鿿]/g, ' ').match(/[A-Za-z0-9]+/g) ?? []).length
  return Math.max(1, Math.round(han / 400 + words / 220))
}

/** 网址只留域名（原网页地址栏、来源行） */
export function hostOf(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** 列表里的两行摘要：源的描述按段落拼起来时中文标点后面多出的空格去掉（「账单。 缓存」→「账单。缓存」） */
export const tidySnippet = (s: string) => s.replace(/([\u3000-\u303f\uff01-\uff0f\uff1a-\uff20\u201c\u201d])[ \t]+(?=\S)/g, '$1').replace(/[ \t]+([\u3001\u3002\uff0c\uff1f\uff01\uff1b\uff1a])/g, '$1')

/**
 * 对照翻译要不要翻这一段：已经是目标语言的（译成中文时一半以上是汉字；译成英文时没有汉字、假名、谚文）、
 * 公式（@cn/format 的 isFormula）、太短的（三个字以下）不翻
 */
export function needsTranslation(text: string, target: 'zh' | 'en', isFormula: (t: string) => boolean = () => false): boolean {
  const t = text.replace(/\s+/g, '')
  if (t.length < 3 || isFormula(text)) return false
  const cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length
  const han = (t.match(/[\u3400-\u9fff]/g) ?? []).length
  if (target === 'zh') return han / t.length < 0.5
  return cjk > 0
}

/** 对照翻译一批最多多少字（长文分几批翻，翻好一批画一批） */
export const TRANSLATE_BATCH = 4000

/** 段落分批：每批不超过 TRANSLATE_BATCH 个字（一段太长自己一批） */
export function batches<T extends { text: string }>(paras: readonly T[]): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let n = 0
  for (const p of paras) {
    if (cur.length && n + p.text.length > TRANSLATE_BATCH) {
      out.push(cur)
      cur = []
      n = 0
    }
    cur.push(p)
    n += p.text.length
  }
  if (cur.length) out.push(cur)
  return out
}

/**
 * 视频简介里写的时间点（「02:15 为什么选冰岛」一行一个）：至少两个才算分段；按时间排、去掉重复的。
 * 视频看法里那张「分段」卡用它（不花 AI；照字幕让 AI 分段要在画布笔记里看视频那一套）
 */
export function chaptersOf(text: string): { t: number; label: string }[] {
  const out: { t: number; label: string }[] = []
  const re = /(?:^|[\n。；;])\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+([^\n。；;]{1,60})/g
  for (const m of text.matchAll(re)) {
    const t = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
    const label = m[4]!.trim()
    if (label && !out.some((c) => c.t === t)) out.push({ t, label })
  }
  out.sort((a, b) => a.t - b.t)
  return out.length >= 2 ? out : []
}

/** 秒 → 「02:15」「1:02:15」 */
export function clockOf(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
}

/** 视频网页 → 能嵌进来的播放器地址（YouTube 用 nocookie、B 站用官方的外链播放器），start 是从第几秒开始；认不出是 null */
export function embedOf(url: string | undefined, start = 0): string | null {
  if (!url) return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  let yt: string | null = null
  if (host === 'youtube.com' && u.pathname === '/watch') yt = u.searchParams.get('v')
  else if (host === 'youtu.be') yt = u.pathname.slice(1)
  else if (host === 'youtube.com' && u.pathname.startsWith('/shorts/')) yt = u.pathname.split('/')[2] ?? null
  if (yt && /^[\w-]{6,20}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}${start ? `?start=${Math.floor(start)}` : ''}`
  const bv = host === 'bilibili.com' ? /^\/video\/(BV\w{10})/.exec(u.pathname)?.[1] : null
  if (bv) return `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0${start ? `&t=${Math.floor(start)}` : ''}`
  return null
}

/** 这个站叫什么（「在 B站 打开」）：认得的几家写名字，别的写域名 */
export function siteName(url: string | undefined): string {
  const h = hostOf(url)
  if (/(^|\.)bilibili\.com$/.test(h)) return 'B 站'
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(h)) return 'YouTube'
  return h
}
