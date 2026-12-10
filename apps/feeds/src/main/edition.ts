/**
 * 今日一版的主进程这半：编（交给 AI，写法在 shared/edition.ts）、存（userData/editions/<日子>-<钟点>.json，不进库）、到点自己编。
 */
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWriteSync } from '@cn/atomic'
import type { ArticleRow, FeedsCore } from '@cn/feeds'
import { type Candidate, currentSlot, dayOf, type Edition, editionPrompt, editionSince, editionSystem, type EditionPrefs, parseEdition } from '../shared/edition'

/** 一版最多读多少篇标题 */
const MAX_CANDIDATES = 200
/** 这一段时间进来的太少（不到这么多篇）时，往前多拿最近的 */
const MIN_CANDIDATES = 8

const fileOf = (date: string, slot: string) => `${date}-${slot.replace(':', '')}.json`

export class Editions {
  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true })
  }

  /** 这一天编过的几版（照钟点排） */
  list(date: string): Edition[] {
    return readdirSync(this.dir)
      .filter((n) => n.startsWith(date + '-') && n.endsWith('.json'))
      .sort()
      .flatMap((n) => {
        try {
          return [JSON.parse(readFileSync(join(this.dir, n), 'utf8')) as Edition]
        } catch {
          // 写坏了的：当没编过
          return []
        }
      })
  }

  get(date: string, slot: string): Edition | null {
    return this.list(date).find((e) => e.slot === slot) ?? null
  }

  save(e: Edition) {
    atomicWriteSync(join(this.dir, fileOf(e.date, e.slot)), JSON.stringify(e, null, 1))
  }
}

/** 这一版的候选：上一版以后进来的（静音、汇总的源不算），太少时往前补到最近 MIN_CANDIDATES 篇 */
export async function candidatesFor(core: FeedsCore, since: number, skipFeeds: ReadonlySet<string>): Promise<ArticleRow[]> {
  const out: ArticleRow[] = []
  let cursor: string | undefined
  for (let page = 0; page < 4 && out.length < MAX_CANDIDATES; page++) {
    const r = await core.listArticles({ view: 'all', limit: 200, ...(cursor ? { cursor } : {}) })
    for (const row of r.rows) {
      if (skipFeeds.has(row.feedId)) continue
      if (row.publishedAt < since && out.length >= MIN_CANDIDATES) return out
      out.push(row)
      if (out.length >= MAX_CANDIDATES) return out
    }
    if (!r.next) break
    cursor = r.next
  }
  return out
}

export interface MakeDeps {
  core: FeedsCore
  prefs: EditionPrefs
  /** 读者说过「这个源少给我」的源 */
  less: string[]
  /** 静音、汇总模式的源（不进今日一版） */
  skip: ReadonlySet<string>
  run(system: string, prompt: string): Promise<{ text: string; by: string; engine: string }>
  now: Date
}

/** 编一版（slot 不给是现在该看的那一版）；AI 回的读不出时报错 */
export async function makeEdition(d: MakeDeps, slot = currentSlot(d.prefs, d.now)): Promise<Edition> {
  const rows = await candidatesFor(d.core, editionSince(d.prefs, slot, d.now), d.skip)
  if (!rows.length) throw new Error('尚无可编排的文章：请先订阅并抓取订阅源')
  const feeds = new Map((await d.core.listFeeds()).map((f) => [f.id, f]))
  const cands: Candidate[] = rows.map((r) => ({ id: r.id, feed: feeds.get(r.feedId)?.title ?? '', title: r.title || r.summary.slice(0, 40), summary: r.summary }))
  const liked = (await d.core.listArticles({ view: 'starred', limit: 12 })).rows.map((r) => `${r.title} · ${feeds.get(r.feedId)?.title ?? ''}`)
  const taste = { likes: liked, dislikes: d.prefs.dislikes, less: d.less.map((id) => feeds.get(id)?.title ?? '').filter(Boolean) }
  const res = await d.run(editionSystem(d.prefs), editionPrompt(cands, taste))
  const got = parseEdition(res.text, new Set(cands.map((c) => c.id)))
  if (!got) throw new Error('没编出来：AI 回的不是一版（再编一次试试）')
  return {
    date: dayOf(d.now),
    slot,
    at: d.now.getTime(),
    by: res.by,
    engine: res.engine,
    sources: new Set(rows.map((r) => r.feedId)).size,
    articles: rows.length,
    ...got,
  }
}
