/**
 * 左栏：这个视图里的源，按文件夹分组、能折叠，每行未读数；坏了的源名字后面一个黄色警告（悬停看原因）。
 * 头上：视图名 + 几篇未读，右边「现在抓一次」「只看未读」。右键一个源：改名、挪到别的文件夹、整源标成已读、退订。
 */
import { useState } from 'react'
import { t } from '../shared/i18n'
import type { ViewId } from '../shared/types'
import { feedGroups, isKindView } from '../shared/views'
import { viewName } from './App'
import { api, errText } from './api'
import { reloadFeeds, useData } from './store'
import { FeedIcon, Ic } from './ui'

/** 汇总模式每几篇合成一条能选的（同核心 @cn/feeds 的 DIGEST_CHOICES；界面不为一个数组把核心整个打进来） */
const DIGEST_CHOICES = [5, 10, 20, 30, 50] as const

export function Left(p: {
  view: ViewId
  feed: string | null
  folder: string | null
  unreadOnly: boolean
  onUnreadOnly(v: boolean): void
  onFeed(id: string | null): void
  onFolder(id: string | null): void
  onRefresh(): void
  onAdd(): void
  say(msg: string, more?: { tone?: 'error' }): void
}) {
  const { feeds, folders, counts, status } = useData()
  const [shut, setShut] = useState<Set<string>>(new Set())
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null)
  const groups = feedGroups(feeds, folders, p.view, t('未分组'))
  const listed = isKindView(p.view) || p.view === 'all'
  const head = counts?.views[p.view] ?? 0
  const total = groups.reduce((s, g) => s + g.unread, 0)
  const act = async (f: () => Promise<unknown>, done?: string) => {
    setMenu(null)
    try {
      await f()
      await reloadFeeds()
      if (done) p.say(done)
    } catch (e) {
      p.say(errText(e), { tone: 'error' })
    }
  }
  const menuFeed = menu ? feeds.find((f) => f.id === menu.id) : undefined
  return (
    <aside className="left" data-part="左栏：订阅源">
      <div className="ph">
        <b>{viewName(p.view)}</b>
        <span className="t3 cnt">{['later', 'starred', 'highlights'].includes(p.view) ? t('{n} 篇', { n: head }) : t('{n} 篇未读', { n: head })}</span>
        <span className="sp" />
        <button className={'ib' + (status?.running ? ' spinning' : '')} data-tip={t('立即抓取 · R')} aria-label={t('立即抓取')} data-testid="refresh" onClick={p.onRefresh}>
          <Ic n="refresh" s={14} />
        </button>
        <button className={'ib' + (p.unreadOnly ? ' on' : '')} data-tip={p.unreadOnly ? t('只看未读（点了看全部）') : t('显示全部（点击只显示未读）')} aria-label={t('只看未读')} aria-pressed={p.unreadOnly} data-testid="unread-only" onClick={() => p.onUnreadOnly(!p.unreadOnly)}>
          <Ic n="filter" s={14} />
        </button>
      </div>
      <div className="lscroll">
        <button className={'row' + (!p.feed && !p.folder ? ' on' : '')} onClick={() => (p.onFeed(null), p.onFolder(null))}>
          <Ic n="inbox" s={16} />
          <span className="nm">{t('全部')}</span>
          {listed && total > 0 && <span className="c">{total}</span>}
        </button>
        {!feeds.length && (
          <div className="empty-left">
            <p>{t('尚无订阅。')}</p>
            <button className="btn sec sm" onClick={p.onAdd}>
              <Ic n="add" s={13} />
              {t('添加订阅源')}
            </button>
          </div>
        )}
        {listed &&
          groups.map((g) => {
            const key = g.id ?? ''
            const closed = shut.has(key)
            return (
              <div key={key} className="grp-box">
                <div className={'grp' + (p.folder === g.id && g.id ? ' on' : '')}>
                  <button className="tw" aria-label={closed ? t('展开') : t('收起')} onClick={() => setShut((s) => (s.has(key) ? new Set([...s].filter((x) => x !== key)) : new Set([...s, key])))}>
                    <Ic n={closed ? 'chevron-right' : 'chevron-down'} s={12} />
                  </button>
                  <button className="gn" onClick={() => g.id && p.onFolder(g.id)}>
                    {g.name}
                  </button>
                  {g.unread > 0 && <span className="c">{g.unread}</span>}
                </div>
                {!closed &&
                  g.feeds.map((f) => (
                    <button
                      key={f.id}
                      className={'row feed' + (p.feed === f.id ? ' on' : '') + (f.unread ? '' : ' none')}
                      data-feed={f.title}
                      onClick={() => p.onFeed(f.id)}
                      onContextMenu={(e) => (e.preventDefault(), setMenu({ id: f.id, x: e.clientX, y: e.clientY }))}
                    >
                      <FeedIcon feed={f} />
                      <span className="nm">{f.title}</span>
                      {f.mode !== 'normal' && (
                        <span className="fmode" data-tip={f.mode === 'muted' ? t('静音：只在点开它时看得到') : t('每 {n} 篇汇总成一条', { n: f.digestEvery })} data-testid="feed-mode">
                          <Ic n={f.mode === 'muted' ? 'eye-closed' : 'layers'} s={12} />
                        </span>
                      )}
                      {(f.broken || f.lastError) && (
                        <span className="warn" data-tip={f.lastError ?? t('此订阅源抓取失败')}>
                          <Ic n="warning" s={12} />
                        </span>
                      )}
                      {f.unread > 0 && <span className="c">{f.unread}</span>}
                    </button>
                  ))}
              </div>
            )
          })}
      </div>
      {menu && menuFeed && (
        <div className="menu-scrim" onMouseDown={() => setMenu(null)}>
          <div className="menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
            <button onClick={() => (setMenu(null), setRename({ id: menuFeed.id, title: menuFeed.title }))}>
              <Ic n="edit" s={14} />
              {t('重命名…')}
            </button>
            <div className="msep" />
            <div className="mh">{t('移到文件夹')}</div>
            {folders.map((d) => (
              <button key={d.id} className={menuFeed.folderId === d.id ? 'on' : ''} onClick={() => void act(() => api.updateFeed(menuFeed.id, { folderId: d.id }))}>
                <Ic n="folder" s={14} />
                {d.name}
              </button>
            ))}
            <button onClick={() => void act(() => api.updateFeed(menuFeed.id, { folderId: null }))}>
              <Ic n="folder" s={14} />
              {t('未分组')}
            </button>
            <div className="msep" />
            <button onClick={() => void act(() => api.markAllRead({ feedId: menuFeed.id }), t('已将「{name}」全部标为已读', { name: menuFeed.title }))}>
              <Ic n="check-all" s={14} />
              {t('全部标为已读')}
            </button>
            <div className="msep" />
            <div className="mh">{t('进列表的方式')}</div>
            <button className={menuFeed.mode === 'normal' ? 'on' : ''} data-testid="mode-normal" onClick={() => void act(() => api.updateFeed(menuFeed.id, { mode: 'normal' }), t('「{name}」逐条显示', { name: menuFeed.title }))}>
              <Ic n="list-flat" s={14} />
              {t('逐条显示')}
            </button>
            {DIGEST_CHOICES.map((n) => (
              <button key={n} className={menuFeed.mode === 'digest' && menuFeed.digestEvery === n ? 'on' : ''} data-testid={`mode-digest-${n}`} onClick={() => void act(() => api.updateFeed(menuFeed.id, { mode: 'digest', digestEvery: n }), t('「{name}」每 {n} 篇汇总成一条', { name: menuFeed.title, n }))}>
                <Ic n="layers" s={14} />
                {t('每 {n} 篇汇总成一条', { n })}
              </button>
            ))}
            <button className={menuFeed.mode === 'muted' ? 'on' : ''} data-testid="mode-muted" onClick={() => void act(() => api.updateFeed(menuFeed.id, { mode: 'muted' }), t('「{name}」静音了：只在点开它时看得到', { name: menuFeed.title }))}>
              <Ic n="eye-closed" s={14} />
              {t('静音（只在点开它时看）')}
            </button>
            {menuFeed.mode === 'digest' && (
              <button data-testid="digest-now" onClick={() => void act(async () => p.say(t('已合成 {n} 条汇总', { n: (await api.makeDigest(menuFeed.id)).length })))}>
                <Ic n="sparkle" s={14} />
                {t('现在汇总')}
              </button>
            )}
            <div className="msep" />
            <button onClick={() => void act(() => api.refresh([menuFeed.id]))}>
              <Ic n="refresh" s={14} />
              {t('只抓取此订阅源')}
            </button>
            <button className="danger" onClick={() => void act(() => api.unsubscribe(menuFeed.id), t('退订了「{name}」', { name: menuFeed.title }))}>
              <Ic n="trash" s={14} />
              {t('退订')}
            </button>
          </div>
        </div>
      )}
      {rename && (
        <div className="scrim" onMouseDown={() => setRename(null)}>
          <form
            className="dlg small"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              const v = rename.title.trim()
              if (v) void act(() => api.updateFeed(rename.id, { title: v }))
              setRename(null)
            }}
          >
            <div className="hd">
              <h3>{t('重命名')}</h3>
            </div>
            <div className="bd">
              <input className="field" autoFocus value={rename.title} onChange={(e) => setRename({ ...rename, title: e.target.value })} />
            </div>
            <div className="ft">
              <button type="button" className="btn sec" onClick={() => setRename(null)}>
                {t('取消')}
              </button>
              <button type="submit" className="btn pri">
                {t('已修改')}
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  )
}
