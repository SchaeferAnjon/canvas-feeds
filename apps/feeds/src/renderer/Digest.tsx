/**
 * 汇总模式合成的一条汇总（主进程 main/digest.ts 合成）：列表里一行（「汇总 · N 篇」），点开是这一条——AI 写的要点、值得看的几篇（为什么）、其余几篇；
 * 点哪一篇去列表里读它。打开就把盖住的几篇一起标已读。还有同步状态的小框（底栏那一格点开）。
 */
import { useEffect, useState } from 'react'
import type { SyncStatus } from '@cn/feeds'
import type { Digest } from '../main/digest'
import { t, getLang } from '../shared/i18n'
import type { ArticleRow, Feed } from '../shared/types'
import { ago } from '../shared/views'
import { api } from './api'
import { AiIc, FeedIcon, Ic } from './ui'

export const DIGEST_PREFIX = 'dg_'
export const isDigestId = (id: string | null | undefined) => !!id && id.startsWith(DIGEST_PREFIX)

/** 汇总在列表里是一行：标题是「源名 · N 篇汇总」，两行摘要是要点 */
export function digestRow(d: Digest, feed: Feed | undefined): ArticleRow {
  return {
    id: d.id,
    feedId: d.feedId,
    title: d.title || t('{feed} 的汇总', { feed: feed?.title ?? '' }),
    publishedAt: d.at,
    fetchedAt: d.at,
    summary: d.points.join('；'),
    enclosures: [],
    read: d.read,
    starred: false,
    later: false,
    highlightCount: 0,
  }
}

export function DigestView({ d, feed, onOpen }: { d: Digest; feed: Feed | undefined; onOpen(r: ArticleRow): void }) {
  const [rows, setRows] = useState<ArticleRow[]>([])
  useEffect(() => {
    void api.rows(d.ids).then(setRows)
    void api.digestRead(d.id)
  }, [d.id])
  const byId = new Map(rows.map((r) => [r.id, r]))
  const picked = new Set(d.picks.map((p) => p.id))
  const rest = d.ids.filter((id) => !picked.has(id))
  const line = (id: string, why?: string) => {
    const r = byId.get(id)
    if (!r) return null
    return (
      <button key={id} className="dg-item" onClick={() => onOpen(r)} data-testid="digest-item">
        <span className="tt">{r.title || r.summary.slice(0, 60)}</span>
        {why && <span className="why">{why}</span>}
        <span className="meta">{ago(r.publishedAt, Date.now(), getLang())}</span>
      </button>
    )
  }
  return (
    <div className="reader" data-testid="digest-view">
      <article className="art">
        <div className="src">
          <FeedIcon feed={feed} s={14} />
          <span>{feed?.title}</span>
          <span>·</span>
          <span>{t('{n} 篇汇总成一条', { n: d.ids.length })}</span>
          <span>·</span>
          <span>{ago(d.at, Date.now(), getLang())}</span>
        </div>
        <h1>{d.title || t('{feed} 的汇总', { feed: feed?.title ?? '' })}</h1>
        <div className="aicard">
          <div className="hd">
            <AiIc s={14} />
            <span>{t('AI 汇总')}</span>
            <span className="t3">· {d.by}</span>
          </div>
          <ul>
            {d.points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
        {d.picks.length > 0 && (
          <>
            <h3 className="dg-h">{t('值得看')}</h3>
            {d.picks.map((p) => line(p.id, p.why))}
          </>
        )}
        {rest.length > 0 && (
          <>
            <h3 className="dg-h">{t('其余 {n} 篇', { n: rest.length })}</h3>
            {rest.map((id) => line(id))}
          </>
        )}
      </article>
    </div>
  )
}

/** 同步的小框：在哪、这台设备、还没写出去几条、读到过的设备，「现在同步」 */
/** 设备文件名（电脑名加 4 位随机字）→ 给人看的名字：去掉随机字，连字符换回空格 */
export const deviceName = (id: string) => id.replace(/-[0-9a-f]{4}$/, '').replace(/-/g, ' ')

export function SyncPop({ st, onClose, onSync }: { st: SyncStatus; onClose(): void; onSync(): void }) {
  const lang = getLang()
  return (
    <div className="menu-scrim" onMouseDown={onClose}>
      <div className="syncpop" data-testid="sync-pop" onMouseDown={(e) => e.stopPropagation()}>
        <div className="hd">
          <Ic n="sync" s={14} />
          <b>{t('已读和划线同步')}</b>
        </div>
        <p className="t3 sm">{t('订阅、已读、星标、稍后读、划线存在笔记库里，跟着画布笔记的同步走；文章每台设备自己抓。')}</p>
        <div className="kv">
          <span className="t3">{t('上次')}</span>
          <span>{st.syncing ? t('正在同步…') : st.lastAt ? ago(st.lastAt, Date.now(), lang) : t('还没同步过')}</span>
        </div>
        {st.lastError && (
          <div className="kv warn">
            <span>{t('没成')}</span>
            <span>{st.lastError}</span>
          </div>
        )}
        <div className="kv">
          <span className="t3">{t('还没写出去')}</span>
          <span>{t('{n} 条', { n: st.pending })}</span>
        </div>
        <div className="mh2">{t('设备')}</div>
        {st.devices.map((d) => (
          <div key={d.id} className="kv dev" data-testid="sync-device">
            <span>{d.id === st.device ? t('这台 Mac') : deviceName(d.id)}</span>
            <span className="t3">{t('{n} 条 · {when}', { n: d.events, when: d.lastAt ? ago(d.lastAt, Date.now(), lang) : '—' })}</span>
          </div>
        ))}
        <div className="ft">
          <span className="sp" />
          <button className="btn pri sm" disabled={st.syncing} onClick={onSync} data-testid="sync-now">
            {t('现在同步')}
          </button>
        </div>
      </div>
    </div>
  )
}
