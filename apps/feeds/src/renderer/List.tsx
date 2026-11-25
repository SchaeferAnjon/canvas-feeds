/**
 * 中间的列表：一行是未读小点、标题、源和时间、两行摘要（RSS 自带的描述，不花 AI）、右边缩略图；社交是一条时间线（没有标题、三行正文）；
 * 图片是瀑布流。滚过算读（设置里能关）：一行整个滚出列表的上沿就算读过，攒一下一起标。
 */
import { useEffect, useRef } from 'react'
import { t, getLang } from '../shared/i18n'
import type { ArticleRow, Feed, FeedKind, ViewId } from '../shared/types'
import { ago, clockOf, tidySnippet } from '../shared/views'
import { FeedIcon, Ic } from './ui'

export function List(p: {
  rows: ArticleRow[]
  view: ViewId
  /** 只看一个源时它的类型（图片源也是图片墙、视频源也是封面列） */
  kind?: FeedKind | undefined
  open: string | null
  feeds: Map<string, Feed>
  readOnScroll: boolean
  onOpen(id: string): void
  onScrolledRead(ids: string[]): void
}) {
  const box = useRef<HTMLDivElement>(null)
  const rowsRef = useRef(p.rows)
  rowsRef.current = p.rows
  const cb = useRef(p.onScrolledRead)
  cb.current = p.onScrolledRead

  // 开着的那篇滚进看得见的地方（J / K 走到列表外面时）
  useEffect(() => {
    if (!p.open) return
    box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(p.open)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [p.open])

  // 滚过算读：整行滚出上沿、而且是往下滚的（列表刚画出来、往上滚都不算）
  useEffect(() => {
    const el = box.current
    if (!el || !p.readOnScroll) return
    let pending = new Set<string>()
    let h: ReturnType<typeof setTimeout> | null = null
    let lastTop = el.scrollTop
    let down = false
    const onScroll = () => {
      down = el.scrollTop > lastTop
      lastTop = el.scrollTop
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const io = new IntersectionObserver(
      (es) => {
        if (!down) return
        for (const e of es) {
          if (e.isIntersecting || !e.rootBounds) continue
          if (e.boundingClientRect.bottom > e.rootBounds.top) continue
          const id = (e.target as HTMLElement).dataset.id!
          const r = rowsRef.current.find((x) => x.id === id)
          if (r && !r.read) pending.add(id)
        }
        if (pending.size && !h)
          h = setTimeout(() => {
            const ids = [...pending]
            pending = new Set()
            h = null
            cb.current(ids)
          }, 400)
      },
      { root: el, threshold: 0 },
    )
    for (const r of el.querySelectorAll('[data-id]')) io.observe(r)
    return () => {
      io.disconnect()
      el.removeEventListener('scroll', onScroll)
      if (h) clearTimeout(h)
    }
  }, [p.rows, p.readOnScroll])

  const now = Date.now()
  const lang = getLang()
  const meta = (r: ArticleRow, f: Feed | undefined) => (
    <div className="meta">
      {r.id.startsWith('dg_') && (
        <span className="dgm" data-testid="digest-mark">
          <Ic n="layers" s={12} />
          {t('汇总')}
        </span>
      )}
      <FeedIcon feed={f} s={13} />
      <span className="src">{f?.title ?? ''}</span>
      <span>·</span>
      <span>{ago(r.publishedAt, now, lang)}</span>
      {r.starred && <Ic n="star-full" s={11} />}
      {r.later && <Ic n="bookmark" s={11} />}
      {r.highlightCount > 0 && (
        <span className="hlm">
          <Ic n="quote" s={11} />
        </span>
      )}
    </div>
  )

  if (!p.rows.length)
    return (
      <div className="list" ref={box} data-testid="list">
        <div className="empty">{p.view === 'later' ? t('还没有稍后读。读到一半的文章点「稍后读」（L）。') : p.view === 'starred' ? t('还没有星标。') : p.view === 'highlights' ? t('还没有划线。在文章里选中一段，点「划线」。') : t('这里没有文章')}</div>
      </div>
    )

  if (p.view === 'video' || p.kind === 'video')
    return (
      <div className="list vlist" ref={box} data-testid="list" role="listbox" aria-label={t('视频')}>
        {p.rows.map((r) => {
          const f = p.feeds.get(r.feedId)
          const dur = r.enclosures.find((e) => e.duration)?.duration
          return (
            <div key={r.id} className={'vc' + (p.open === r.id ? ' on' : '') + (r.read ? ' rd' : '')} data-id={r.id} data-title={r.title} role="option" aria-selected={p.open === r.id} onClick={() => p.onOpen(r.id)}>
              <div className="cov">
                {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : null}
                <Ic n="play-circle" s={30} />
                {dur ? <span className="dur">{clockOf(dur)}</span> : null}
              </div>
              <div className="tt">
                {!r.read && <span className="u" aria-label={t('未读')} />}
                {r.title}
              </div>
              {meta(r, f)}
            </div>
          )
        })}
      </div>
    )

  if (p.view === 'picture' || p.kind === 'picture')
    return (
      <div className="wall" ref={box} data-testid="list">
        <div className="wcols">
        {p.rows.map((r) => {
          const f = p.feeds.get(r.feedId)
          return (
            <button key={r.id} className={'pc' + (p.open === r.id ? ' on' : '') + (r.read ? ' rd' : '')} data-id={r.id} onClick={() => p.onOpen(r.id)}>
              {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <div className="noimg"><Ic n="file-media" s={22} /></div>}
              <div className="cap">
                <div className="tt">{r.title}</div>
                {meta(r, f)}
              </div>
            </button>
          )
        })}
        </div>
      </div>
    )

  return (
    <div className={'list' + (p.view === 'social' ? ' social' : '')} ref={box} data-testid="list" role="listbox" aria-label={t('文章')}>
      {p.rows.map((r) => {
        const f = p.feeds.get(r.feedId)
        const social = f?.kind === 'social'
        const media = f?.kind === 'video' || f?.kind === 'audio'
        return (
          <div
            key={r.id}
            className={(social ? 'soc' : 'li') + (p.open === r.id ? ' on' : '') + (r.read ? ' rd' : '')}
            data-id={r.id}
            data-title={r.title}
            role="option"
            aria-selected={p.open === r.id}
            onClick={() => p.onOpen(r.id)}
          >
            {!r.read && <span className="u" aria-label={t('未读')} />}
            {social ? (
              <>
                <div className="who">
                  <FeedIcon feed={f} s={20} />
                  <b>{r.author || f?.title}</b>
                  <span className="t3">{ago(r.publishedAt, now, lang)}</span>
                </div>
                <div className="tx">{tidySnippet(r.summary || r.title)}</div>
                {r.imageUrl && <img className="simg" src={r.imageUrl} alt="" loading="lazy" />}
              </>
            ) : (
              <>
                <div className="col">
                  <div className="tt">{r.title}</div>
                  {meta(r, f)}
                  {r.summary && <div className="sm">{tidySnippet(r.summary)}</div>}
                </div>
                {(r.imageUrl || media) && (
                  <div className={'thumb' + (media ? ' wide' : '')}>
                    {r.imageUrl && <img src={r.imageUrl} alt="" loading="lazy" />}
                    {media && <Ic n={f?.kind === 'audio' ? 'radio-tower' : 'play-circle'} s={20} />}
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
