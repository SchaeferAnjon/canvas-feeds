/**
 * 汇总模式（设计页 135 第二批「高产源每 N 篇合成一条 AI 汇总」，思路同 Atrium 的 buildDigests）：
 * 源设成「每 N 篇汇总成一条」后，它的文章不逐篇进全部和类型视图（核心 listArticles 管），这里每攒够 N 篇还没读、还没汇总过的，
 * 交给 AI 合成一条：一句标题、几条要点、值得看的几篇（各一句为什么），其余几篇列着。存在 userData/digests.json，不进库、不同步。
 * 点开一条汇总：它盖住的那几篇一起标已读。
 */
import { readFileSync } from 'node:fs'
import { atomicWriteSync } from '@cn/atomic'
import type { ArticleRow, Feed, FeedsCore } from '@cn/feeds'

export interface Digest {
  id: string
  feedId: string
  /** 盖住的文章（旧的在前） */
  ids: string[]
  title: string
  points: string[]
  picks: { id: string; why: string }[]
  at: number
  by: string
  engine: string
  read: boolean
}

export const DIGEST_SYSTEM = `你在替读者把一个高产订阅源这段时间的几篇文章合成一条汇总。下面每行「[编号] 标题 · 摘要」。
只回一个 JSON，不加别的字：{"title":"一句话说这几篇主要在讲什么（不超过 24 字）","points":["要点，三到五条，每条不超过 40 字"],"picks":[{"id":"编号","why":"为什么值得看（不超过 24 字）"}]}
picks 挑最值得看的一到三篇；只用给你的编号，不要编造。`

export function digestPrompt(feed: string, rows: readonly ArticleRow[]): string {
  return `源：${feed}\n${rows.map((r) => `[${r.id}] ${(r.title || '').replace(/\s+/g, ' ')} · ${r.summary.replace(/\s+/g, ' ').slice(0, 80)}`).join('\n')}`
}

/** AI 回的 JSON → 标题、要点、值得看；读不出是 null */
export function parseDigest(text: string, known: ReadonlySet<string>): Pick<Digest, 'title' | 'points' | 'picks'> | null {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    const o = JSON.parse(text.slice(a, b + 1)) as { title?: unknown; points?: unknown; picks?: unknown }
    const title = typeof o.title === 'string' ? o.title.trim().slice(0, 60) : ''
    const points = Array.isArray(o.points) ? o.points.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 120)).slice(0, 6) : []
    const picks = Array.isArray(o.picks)
      ? o.picks.flatMap((p) => (p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string' && known.has((p as { id: string }).id) ? [{ id: (p as { id: string }).id, why: String((p as { why?: unknown }).why ?? '').slice(0, 60) }] : [])).slice(0, 3)
      : []
    return title || points.length ? { title, points, picks } : null
  } catch {
    return null
  }
}

export class Digests {
  constructor(private file: string) {}

  list(): Digest[] {
    try {
      return JSON.parse(readFileSync(this.file, 'utf8')) as Digest[]
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return []
      throw e
    }
  }

  save(list: Digest[]) {
    // 只留最近 300 条
    atomicWriteSync(this.file, JSON.stringify(list.slice(-300)))
  }
}

/** 一次最多合成几批（积压很多时下次接着来） */
const MAX_BATCHES = 6

/**
 * 给汇总模式的源合成汇总：攒够 digestEvery 篇还没读、没被汇总盖住的就合成一条（force 时不够也合成，至少两篇）。
 * 返回这次新合成的几条
 */
export async function buildDigests(o: { core: FeedsCore; store: Digests; feeds: Feed[]; force?: boolean; run(system: string, prompt: string): Promise<{ text: string; by: string; engine: string }>; now: number }): Promise<Digest[]> {
  const list = o.store.list()
  const covered = new Set(list.flatMap((d) => d.ids))
  const made: Digest[] = []
  for (const f of o.feeds) {
    if (f.mode !== 'digest') continue
    const rows = (await o.core.listArticles({ feedId: f.id, unreadOnly: true, limit: 200 })).rows.filter((r) => !covered.has(r.id)).reverse()
    const every = Math.max(2, f.digestEvery)
    while (made.length < MAX_BATCHES && (rows.length >= every || (o.force && rows.length >= 2))) {
      const batch = rows.splice(0, Math.min(every, rows.length))
      const res = await o.run(DIGEST_SYSTEM, digestPrompt(f.title, batch))
      const got = parseDigest(res.text, new Set(batch.map((r) => r.id)))
      if (!got) throw new Error('没合成出来：AI 回的不是一条汇总')
      const last = batch[batch.length - 1]!
      const d: Digest = { id: `dg_${f.id.slice(2, 10)}_${last.publishedAt.toString(36)}_${batch[0]!.id.slice(2, 8)}`, feedId: f.id, ids: batch.map((r) => r.id), ...got, at: o.now, by: res.by, engine: res.engine, read: false }
      list.push(d)
      made.push(d)
      for (const r of batch) covered.add(r.id)
    }
  }
  if (made.length) o.store.save(list)
  return made
}
