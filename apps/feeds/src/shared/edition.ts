/**
 * 今日一版（设计页 135 方向 B，第二批做成方向 A 的首页，照 proto-b）：AI 读一遍这一段时间进来的标题，编成一版报纸——
 * 头条是几个源都在说的同一件事，几个版面每个只挑几条（写一句为什么选它），其余折起来。
 * 一天几版（默认早 07:00、午 13:00、晚 21:00）、每版几条、版面、提示词都能在 设置 › 今日一版 里改；
 * 「不想看这类」记进口味（少看），编的时候交给 AI；AI 回一份「最近学到了什么」画在左栏。
 * 这里是纯函数（主进程编、界面画、单元测试都用）：提示词、读 AI 回的 JSON、几点是哪一版。编好的一版存在 userData/editions/，不进库。
 */

export interface EditionPick {
  id: string
  /** 为什么选它（一句话） */
  why: string
}

export interface EditionSection {
  name: string
  /** 这个版面里一共有几篇（「8 篇里挑 2」） */
  total: number
  picks: EditionPick[]
}

export interface Edition {
  /** YYYY-MM-DD（本地） */
  date: string
  /** 哪一版：「07:00」 */
  slot: string
  at: number
  /** 谁编的（「Claude Code · Sonnet」） */
  by: string
  engine: string
  /** 从几个源、几篇里编出来的 */
  sources: number
  articles: number
  headline: { title: string; blurb: string; ids: string[]; why: string } | null
  sections: EditionSection[]
  /** 最近学到的口味：想看的、少看的（几个字一个） */
  learned: { likes: string[]; avoid: string[] }
}

export interface EditionPrefs {
  /** 几点出（HH:MM，排好序） */
  slots: string[]
  /** 每版最多几条（头条不算） */
  perEdition: number
  /** 版面；空着是 AI 自己分 */
  sections: string[]
  /** 你自己加的要求 */
  prompt: string
  /** 点了「不想看这类」的那几篇（标题 · 源），最多留 30 条 */
  dislikes: string[]
}

export const DEFAULT_EDITION: EditionPrefs = { slots: ['07:00', '13:00', '21:00'], perEdition: 12, sections: [], prompt: '', dislikes: [] }

/** 设置里存的读成能用的（坏的回默认） */
export function normalizeEditionPrefs(raw: unknown): EditionPrefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const strs = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : null)
  const slots = (strs(o.slots) ?? DEFAULT_EDITION.slots).map(normSlot).filter((s): s is string => !!s)
  return {
    slots: [...new Set(slots.length ? slots : DEFAULT_EDITION.slots)].sort().slice(0, 6),
    perEdition: typeof o.perEdition === 'number' && o.perEdition >= 3 ? Math.min(40, Math.round(o.perEdition)) : DEFAULT_EDITION.perEdition,
    sections: (strs(o.sections) ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 8),
    prompt: typeof o.prompt === 'string' ? o.prompt.slice(0, 2000) : '',
    dislikes: (strs(o.dislikes) ?? []).slice(-30),
  }
}

/** 「7:00」「07:00」→「07:00」；不像钟点是 null */
export function normSlot(s: string): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(s)
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null
  return `${m[1]!.padStart(2, '0')}:${m[2]}`
}

const pad = (n: number) => String(n).padStart(2, '0')
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** 现在该看哪一版：今天最晚一个已经过了的钟点；今天一个都还没到时是今天第一版（打开就编也行） */
export function currentSlot(prefs: EditionPrefs, now: Date): string {
  const t = hm(now)
  return [...prefs.slots].reverse().find((s) => s <= t) ?? prefs.slots[0]!
}

/** 这一版从什么时候的文章编起：上一版的钟点（第一版是昨天最后一版）；毫秒 */
export function editionSince(prefs: EditionPrefs, slot: string, now: Date): number {
  const i = prefs.slots.indexOf(slot)
  const [h, m] = (i > 0 ? prefs.slots[i - 1]! : prefs.slots[prefs.slots.length - 1]!).split(':').map(Number) as [number, number]
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (i > 0 ? 0 : 1), h, m)
  return d.getTime()
}

/** 一版的名字：早版（12 点前）、午版（18 点前）、晚版 */
export function slotName(slot: string, lang: 'zh' | 'en' = 'zh'): string {
  const h = Number(slot.slice(0, 2))
  if (lang === 'en') return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
  return h < 12 ? '早版' : h < 18 ? '午版' : '晚版'
}

export interface Candidate {
  id: string
  feed: string
  title: string
  summary: string
}

export const EDITION_SYSTEM = `你是一份个人报纸的编辑。下面是这段时间订阅源进来的文章，每行「[编号] 源 · 标题 · 摘要」。
替读者编一版：
1. 头条：几个源都在说的同一件事（至少两篇说同一件事才算；没有就不要头条），写一个新闻标题（不超过 30 字）和两三句导语，列出说这件事的那几篇的编号。
2. 版面：把值得看的按版面分（{sections}），每个版面只挑最值得看的几篇，一共不超过 {n} 篇；每篇写一句为什么选它（不超过 30 字，具体，别写「值得一读」）。
3. 读者说过不想看的那类少选或不选；读者想看的那类优先。
4. 照读者的口味总结「最近学到了什么」：想看的、少看的，各最多 3 个，每个不超过 6 个字。
只回一个 JSON，不加别的字：
{"headline":{"title":"…","blurb":"…","ids":["编号"],"why":"…"} 或 null,
 "sections":[{"name":"版面名","total":这个版面一共几篇,"picks":[{"id":"编号","why":"…"}]}],
 "learned":{"likes":["…"],"avoid":["…"]}}
只用给你的编号，不要编造。`

export function editionSystem(prefs: EditionPrefs): string {
  const sec = prefs.sections.length ? `版面就用这几个：${prefs.sections.join('、')}` : '版面你自己分，三到五个，名字两到六个字'
  return EDITION_SYSTEM.replace('{sections}', sec).replace('{n}', String(prefs.perEdition)) + (prefs.prompt.trim() ? `\n读者另外的要求：${prefs.prompt.trim()}` : '')
}

export function editionPrompt(cands: readonly Candidate[], taste: { likes: string[]; dislikes: string[]; less: string[] }): string {
  const parts = [`文章（${cands.length} 篇）：\n${cands.map((c) => `[${c.id}] ${c.feed} · ${c.title.replace(/\s+/g, ' ')} · ${c.summary.replace(/\s+/g, ' ').slice(0, 60)}`).join('\n')}`]
  if (taste.likes.length) parts.push(`读者想看的（存进笔记、星标过的）：\n${taste.likes.map((x) => `- ${x}`).join('\n')}`)
  if (taste.dislikes.length) parts.push(`读者点过「不想看这类」：\n${taste.dislikes.map((x) => `- ${x}`).join('\n')}`)
  if (taste.less.length) parts.push(`读者说「这个源少给我」：${taste.less.join('、')}`)
  return parts.join('\n\n')
}

/** AI 回的 JSON 读成一版：编号不在候选里的扔掉，空的版面扔掉；读不出是 null */
export function parseEdition(text: string, known: ReadonlySet<string>): Pick<Edition, 'headline' | 'sections' | 'learned'> | null {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  let o: unknown
  try {
    o = JSON.parse(text.slice(a, b + 1))
  } catch {
    return null
  }
  if (!o || typeof o !== 'object') return null
  const r = o as Record<string, unknown>
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '')
  const ids = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((i): i is string => typeof i === 'string' && known.has(i)))] : [])
  const h = r.headline && typeof r.headline === 'object' ? (r.headline as Record<string, unknown>) : null
  const hIds = h ? ids(h.ids) : []
  const headline = h && hIds.length >= 2 && str(h.title, 60) ? { title: str(h.title, 60), blurb: str(h.blurb, 400), ids: hIds, why: str(h.why, 120) } : null
  const used = new Set(hIds)
  const sections: EditionSection[] = []
  for (const s of Array.isArray(r.sections) ? r.sections : []) {
    if (!s || typeof s !== 'object') continue
    const so = s as Record<string, unknown>
    const picks: EditionPick[] = []
    for (const p of Array.isArray(so.picks) ? so.picks : []) {
      const po = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
      const id = typeof po.id === 'string' ? po.id : ''
      if (!known.has(id) || used.has(id)) continue
      used.add(id)
      picks.push({ id, why: str(po.why, 80) })
    }
    const name = str(so.name, 12)
    if (name && picks.length) sections.push({ name, total: Math.max(picks.length, typeof so.total === 'number' ? Math.round(so.total) : picks.length), picks })
  }
  if (!headline && !sections.length) return null
  const l = r.learned && typeof r.learned === 'object' ? (r.learned as Record<string, unknown>) : {}
  const words = (x: unknown) => (Array.isArray(x) ? x.filter((w): w is string => typeof w === 'string' && !!w.trim()).map((w) => w.trim().slice(0, 12)).slice(0, 3) : [])
  return { headline, sections, learned: { likes: words(l.likes), avoid: words(l.avoid) } }
}

/** 一版里选上的编号（头条的在前，照版面的顺序）：分拣台「AI 觉得你最想看的在前」照它排 */
export const editionOrder = (e: Edition | null): string[] => (e ? [...new Set([...(e.headline?.ids ?? []), ...e.sections.flatMap((s) => s.picks.map((p) => p.id))])] : [])
