/**
 * 分拣台（设计页 135 方向 C 做成方向 A 的快捷键，照 proto-c）：一次只看一张卡，每张只决定一次去哪。
 * 在文章列表里点「分拣」（⌘E）进来，分的是这个视图 / 源 / 文件夹里还没读的，一轮 10 张；五个键：
 *   E 看过了（标已读）· L 稍后读（也进画布今日；这一轮算分过了，标已读）· 空格 现在读（回列表打开这篇）· S 存进笔记（照上次的地方直接存）· M 这个源少给我（标已读，记下这个源）
 * 卡片飞走，左栏计数跟着变。「先分哪些」：AI 觉得你最想看的在前（照今日一版选上的先后）、按时间、一个源一个源。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { t, getLang } from '../shared/i18n'
import { folderFor } from '../shared/settings'
import type { ArticleRow, Feed, Summary } from '../shared/types'
import { ago, tidySnippet } from '../shared/views'
import { api, errText } from './api'
import { useData } from './store'
import { AiIc, FeedIcon, Ic } from './ui'

export type SortOrder = 'ai' | 'time' | 'feed'
export type SortWhere = 'later' | 'saved' | 'seen' | 'less'

/** 一轮几张 */
export const ROUND = 10

/** 这一轮的卡：还没读的，照先分哪些排；「这个源少给我」的源排在最后 */
export function roundOf(rows: readonly ArticleRow[], order: SortOrder, picked: readonly string[], less: readonly string[]): ArticleRow[] {
  const unread = rows.filter((r) => !r.read)
  const lessSet = new Set(less)
  const rank = new Map(picked.map((id, i) => [id, i]))
  const cmp = (a: ArticleRow, b: ArticleRow) => {
    const la = lessSet.has(a.feedId) ? 1 : 0
    const lb = lessSet.has(b.feedId) ? 1 : 0
    if (la !== lb) return la - lb
    if (order === 'ai') {
      const ra = rank.get(a.id) ?? Infinity
      const rb = rank.get(b.id) ?? Infinity
      if (ra !== rb) return ra - rb
    }
    if (order === 'feed' && a.feedId !== b.feedId) return a.feedId < b.feedId ? -1 : 1
    return b.publishedAt - a.publishedAt
  }
  return [...unread].sort(cmp).slice(0, ROUND)
}

export interface SortCounts {
  later: number
  saved: number
  seen: number
}

export function SortLeft({ left, counts, order, onOrder, hasEdition }: { left: number; counts: SortCounts; order: SortOrder; onOrder(o: SortOrder): void; hasEdition: boolean }) {
  const orders: [SortOrder, string][] = [
    ['ai', t('AI 觉得你最想看的在前')],
    ['time', t('按时间')],
    ['feed', t('按订阅源')],
  ]
  return (
    <aside className="left" data-part="左栏：分拣台">
      <div className="ph">
        <b>{t('分拣台')}</b>
      </div>
      <div className="lscroll">
        <div className="mh2">{t('这一轮')}</div>
        <div className="row stat" data-testid="sort-left-left">
          <Ic n="inbox" s={16} />
          <span className="nm">{t('未分拣')}</span>
          <span className="c">{left}</span>
        </div>
        <div className="row stat" data-testid="sort-left-later">
          <Ic n="bookmark" s={16} />
          <span className="nm">{t('稍后读')}</span>
          <span className="c">{counts.later}</span>
        </div>
        <div className="row stat" data-testid="sort-left-saved">
          <Ic n="save" s={16} />
          <span className="nm">{t('保存到笔记')}</span>
          <span className="c">{counts.saved}</span>
        </div>
        <div className="row stat" data-testid="sort-left-seen">
          <Ic n="check-all" s={16} />
          <span className="nm">{t('已读')}</span>
          <span className="c">{counts.seen}</span>
        </div>
        <div className="mh2">{t('先分哪些')}</div>
        {orders.map(([k, name]) => (
          <button key={k} className={'row' + (order === k ? ' on' : '')} onClick={() => onOrder(k)} data-testid={`sort-order-${k}`}>
            {k === 'ai' ? <AiIc s={16} /> : <Ic n="list-flat" s={16} />}
            <span className="nm">{name}</span>
          </button>
        ))}
        {order === 'ai' && !hasEdition && <p className="t3 sm sort-note">{t('今天的今日一版尚未生成，按时间排列')}</p>}
        <p className="t3 sm sort-note">{t('借鉴邮件「清空收件箱」的做法：每张只决定一次去处，决定后即移出。稍后读的显示在画布今日，保存到笔记的进入画布笔记。')}</p>
      </div>
    </aside>
  )
}

export function SortDesk(p: {
  cards: ArticleRow[]
  total: number
  feeds: Map<string, Feed>
  onDone(r: ArticleRow, where: SortWhere | 'read'): void
  onRead(r: ArticleRow): void
  onExit(): void
  say(m: string, more?: { undo?: () => void; tone?: 'error' }): void
}) {
  const { state } = useData()
  const s = state!.settings
  const [fly, setFly] = useState<{ id: string; dir: 'l' | 'r' | 'u' } | null>(null)
  const [sum, setSum] = useState<Summary | null>(null)
  const card = p.cards.find((c) => c.id !== fly?.id) ?? null
  const busy = useRef(false)
  useEffect(() => {
    setSum(null)
    if (!card) return
    void api.article(card.id).then((d) => d && d.row.id === card.id && setSum(d.summary))
  }, [card?.id])

  const go = async (where: SortWhere | 'read') => {
    if (!card || busy.current) return
    if (where === 'read') return p.onRead(card)
    busy.current = true
    const f = p.feeds.get(card.feedId)
    try {
      if (where === 'seen') await api.markRead([card.id], true)
      else if (where === 'later') {
        await api.later(card.id, true)
        await api.markRead([card.id], true)
      }
      else if (where === 'saved') {
        const r = await api.save(card.id, { folder: folderFor(s, card.feedId, f?.kind), full: f?.kind !== 'video' && f?.kind !== 'picture', summary: true, highlights: true })
        await api.markRead([card.id], true)
        p.say(t('已保存到画布笔记「{path}」', { path: r.path }), { undo: () => void api.undoSave(r.path, r.commit).then(() => p.say(t('已撤销'))) })
      } else if (where === 'less') {
        await api.markRead([card.id], true)
        await api.less(card.feedId, true)
        p.say(t('以后少给你「{name}」', { name: f?.title ?? '' }), { undo: () => void api.less(card.feedId, false) })
      }
      setFly({ id: card.id, dir: where === 'seen' ? 'l' : where === 'less' ? 'l' : where === 'later' ? 'r' : 'u' })
      setTimeout(() => {
        setFly(null)
        p.onDone(card, where)
        busy.current = false
      }, 220)
    } catch (e) {
      busy.current = false
      p.say(errText(e), { tone: 'error' })
    }
  }

  // 五个键（打字时、开着对话框时不认）
  const goRef = useRef(go)
  goRef.current = go
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable="true"], webview') || e.metaKey || e.ctrlKey || e.altKey) return
      if (document.querySelector('.scrim, .dlg')) return
      const k = e.key.toLowerCase()
      const where = k === 'e' ? 'seen' : k === 'l' ? 'later' : k === ' ' ? 'read' : k === 's' ? 'saved' : k === 'm' ? 'less' : null
      if (!where) return
      e.preventDefault()
      e.stopImmediatePropagation()
      void goRef.current(where)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])

  const done = p.total - p.cards.length
  const f = card ? p.feeds.get(card.feedId) : undefined
  const keys: [SortWhere | 'read', string, string][] = [
    ['seen', 'E', t('已读')],
    ['later', 'L', t('稍后读')],
    ['read', t('空格'), t('现在读')],
    ['saved', 'S', t('保存到笔记')],
    ['less', 'M', t('减少此订阅源')],
  ]
  const shown = useMemo(() => (card ? card : null), [card])
  return (
    <div className="desk" data-testid="sort-desk" data-part="分拣台">
      <div className="prog">
        <span className="t3">{t('已分 {d} / {n}', { d: done, n: p.total })}</span>
        <span className="bar">
          <i style={{ width: `${p.total ? (done / p.total) * 100 : 0}%` }} />
        </span>
        <span className="t3">{t('约 {s} 秒', { s: p.cards.length * 20 })}</span>
      </div>
      {shown ? (
        <div className={'scard' + (fly ? ` fly-${fly.dir}` : '')} key={shown.id} data-testid="sort-card" data-id={shown.id}>
          <div className="meta">
            <FeedIcon feed={f} s={14} />
            <span className="src">{f?.title ?? ''}</span>
            <span>·</span>
            <span>{ago(shown.publishedAt, Date.now(), getLang())}</span>
          </div>
          <h2>{shown.title || tidySnippet(shown.summary).slice(0, 40)}</h2>
          {sum ? (
            <div className="sum ai">
              <div className="hd">
                <AiIc s={13} />
                {t('AI 摘要')}
              </div>
              <ul>
                {sum.points.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          ) : (
            shown.summary && (
              <div className="sum">
                <div className="hd t3">{t('订阅源提供的摘要')}</div>
                <p>{tidySnippet(shown.summary)}</p>
              </div>
            )
          )}
          {shown.imageUrl && <img className="simg" src={shown.imageUrl} alt="" />}
        </div>
      ) : (
        <div className="scard done" data-testid="sort-done">
          <Ic n="check-all" s={30} />
          <h2>{t('本轮已分拣完')}</h2>
          <button className="btn sec" onClick={p.onExit}>
            {t('回列表')}
          </button>
        </div>
      )}
      <div className="keys">
        {keys.map(([w, k, name]) => (
          <button key={w} className={'kbtn' + (w === 'read' ? ' pri' : '')} disabled={!shown} onClick={() => void go(w)} data-testid={`sort-${w}`}>
            <kbd>{k}</kbd>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
