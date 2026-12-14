/**
 * 画布订阅的窗口：方向 A「三栏阅读台」（设计页 135，design/rss-reader/proto-a.html），外壳是画布笔记的 A「照 VS Code」/ B「浮岛书桌」：
 * 左图标栏是视图（全部、文章、社交、图片、视频、音频 ｜ 稍后读、星标、划线），左栏是这个视图里的源（按文件夹），
 * 中间是列表加阅读，右栏是 AI、这篇的划线、原网页；底栏是抓取状态和画布笔记连没连上。
 * 键：J / K 下一篇上一篇，S 星标，L 稍后读，O 原网页，R 现在抓一次，⌘1–⌘6 换视图，⌘J AI，⌘S 存进画布笔记，⌘\ 左栏，⌥⌘\ 右栏，⌘, 设置。
 */
import { familyIcon } from '@cn/family/icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CodiconName } from '@cn/design'
import { t } from '../shared/i18n'
import type { ArticleRow, ViewId } from '../shared/types'
import { VIEWS } from '../shared/types'
import { ago, keepOpen, step } from '../shared/views'
import { api, errText } from './api'
import { AddFeedDialog, SaveDialog, SearchPop } from './Dialogs'
import { installHost } from './host'
import { Left } from './Left'
import { List } from './List'
import { Reader, type ReaderHandle } from './Reader'
import { PicViewer } from './Media'
import { PickTab, TodayLeft, TodayPage, nextSlotText, useToday } from './Today'
import { ROUND, roundOf, SortDesk, SortLeft, type SortCounts, type SortOrder } from './Sort'
import { editionOrder, slotName } from '../shared/edition'
import { digestRow, DigestView, isDigestId, SyncPop } from './Digest'
import type { Digest } from '../main/digest'
import type { SyncStatus } from '@cn/feeds'
import { isKindView } from '../shared/views'
import { Right, type RightTab } from './Right'
import { SettingsDialog, type SettingsPage } from './Settings'
import { getData, reloadFeeds, saveSettings, setState, useData } from './store'
import { AiIc, Ic, Toast, type ToastData, NotesIc } from './ui'
import { ToastHost } from '@cn/design/toast'
import { barKind } from '../shared/update'

installHost()

export const VIEW_ICON: Record<ViewId, CodiconName> = {
  all: 'list-flat',
  article: 'note',
  social: 'comment-discussion',
  picture: 'file-media',
  video: 'device-camera-video',
  audio: 'radio-tower',
  later: 'bookmark',
  starred: 'star-empty',
  highlights: 'quote',
}
export const viewName = (v: ViewId) =>
  ({ all: t('全部'), article: t('文章'), social: t('社交'), picture: t('图片'), video: t('视频'), audio: t('音频'), later: t('稍后读'), starred: t('星标'), highlights: t('划线') })[v]

export function App() {
  const { state, feeds, folders, counts, status, articles, dark, ai: aiNow } = useData()
  const s = state!.settings
  const [view, setView] = useState<ViewId>('all')
  const [feed, setFeed] = useState<string | null>(null)
  const [folder, setFolder] = useState<string | null>(null)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [rows, setRows] = useState<ArticleRow[]>([])
  const [open, setOpen] = useState<string | null>(null)
  // 首页：今日一版（设置里能改成打开就是文章列表）；分拣台是文章列表上的一种看法
  const [page, setPage] = useState<'today' | 'list'>(() => s.startPage)
  const [sorting, setSorting] = useState(false)
  const [pick, setPick] = useState<{ row: ArticleRow; why: string } | null>(null)
  const [sortOrder, setSortOrder] = useState<SortOrder>('ai')
  const [cards, setCards] = useState<ArticleRow[]>([])
  const [sortTotal, setSortTotal] = useState(0)
  const [sortCounts, setSortCounts] = useState<SortCounts>({ later: 0, saved: 0, seen: 0 })
  // 汇总模式合成的汇总：在全部、类型视图里和文章排在一起
  const [digs, setDigs] = useState<Digest[]>([])
  useEffect(() => {
    const load = () => void api.digests().then(setDigs)
    load()
    return api.onDigests(load)
  }, [])
  // 同步状态（底栏那一格）
  const [syncSt, setSyncSt] = useState<SyncStatus | null>(null)
  const [syncOpen, setSyncOpen] = useState(false)
  const [rtab, setRtab] = useState<RightTab>('ai')
  const [dlg, setDlg] = useState<null | 'add' | 'save' | 'search'>(null)
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null)
  const [toast, setToast] = useState<ToastData | null>(null)
  const [ask, setAsk] = useState<{ q: string; quote?: string; seq: number } | null>(null)
  const reader = useRef<ReaderHandle>(null)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const fa = state!.look.frame === 'a'
  const say = useCallback((msg: string, more: Omit<ToastData, 'k' | 'msg'> = {}) => setToast({ k: Date.now(), msg, ...more }), [])

  // 列表：换视图、源、文件夹、只看未读，或者核心说文章变了，都重读
  const loadList = useCallback(async () => {
    const r = await api.list({ view, ...(feed ? { feedId: feed } : {}), ...(folder ? { folderId: folder } : {}), unreadOnly })
    // 汇总：只在全部、类型视图、文件夹里（点开那个源是逐篇的）
    const fs = new Map(getData().feeds.map((f) => [f.id, f]))
    const dg =
      feed || !(view === 'all' || isKindView(view))
        ? []
        : digs.filter((d) => {
            const f = fs.get(d.feedId)
            return !!f && (view === 'all' || f.kind === view) && (!folder || f.folderId === folder) && (!unreadOnly || !d.read)
          })
    const merged = dg.length ? [...r.rows, ...dg.map((d) => digestRow(d, fs.get(d.feedId)))].sort((a, b) => b.publishedAt - a.publishedAt) : r.rows
    setRows((prev) => (unreadOnly ? keepOpen(merged, prev, openRef.current) : merged))
  }, [view, feed, folder, unreadOnly, digs])
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => void loadList(), [loadList, articles])

  // 换了视图、源：开着的那篇不在新列表里就收起
  useEffect(() => {
    if (open && !rows.some((r) => r.id === open)) setOpen(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, feed, folder])

  const row = rows.find((r) => r.id === open) ?? null
  const feedOf = useMemo(() => new Map(feeds.map((f) => [f.id, f])), [feeds])
  // 图片：整栏瀑布流，点开是大图（没有阅读视图）；视频：左边封面列
  const feedKind = feed ? feedOf.get(feed)?.kind : undefined
  const picMode = view === 'picture' || feedKind === 'picture'
  // 右栏开没开：分拣台、图片、视频这几种看法默认关、单独记（设计稿 proto-c、proto-a 的图片和视频右栏都关着），文章照设置里记的
  const altView = sorting || picMode || view === 'video' || feedKind === 'video'
  const [rightAlt, setRightAlt] = useState(false)
  const rightOn = altView ? rightAlt : s.right

  const openRow = useCallback(
    (id: string | null) => {
      setOpen(id)
      if (!id) return
      const r = rowsRef.current.find((x) => x.id === id)
      // 汇总：打开就算读（它盖住的几篇由 DigestView 一起标）
      if (r && isDigestId(id)) {
        setRows((xs) => xs.map((x) => (x.id === id ? { ...x, read: true } : x)))
        setDigs((ds) => ds.map((d) => (d.id === id ? { ...d, read: true } : d)))
        return
      }
      if (r && !r.read && s.readOnOpen) {
        setRows((xs) => xs.map((x) => (x.id === id ? { ...x, read: true } : x)))
        void api.markRead([id], true)
      }
    },
    [s.readOnOpen],
  )

  const setRight = (on: boolean) => (altView ? setRightAlt(on) : void saveSettings({ right: on }))
  const openRight = (tab: RightTab, toggle = false) => {
    if (toggle && rightOn && rtab === tab) return setRight(false)
    setRtab(tab)
    if (!rightOn) setRight(true)
  }

  const toggleStar = useCallback(async (r: ArticleRow | null) => {
    if (!r) return
    await api.star(r.id, !r.starred)
    setRows((xs) => xs.map((x) => (x.id === r.id ? { ...x, starred: !r.starred } : x)))
    void reloadFeeds()
  }, [])
  const toggleLater = useCallback(
    async (r: ArticleRow | null) => {
      if (!r) return
      const wrote = await api.later(r.id, !r.later)
      setRows((xs) => xs.map((x) => (x.id === r.id ? { ...x, later: !r.later } : x)))
      say(r.later ? (wrote ? t('已从稍后读移除，画布今日中已完成') : t('已从稍后读移除')) : wrote ? t('已添加到稍后读，画布今日中同步显示') : t('已添加到稍后读'))
      void reloadFeeds()
    },
    [say],
  )

  const refresh = useCallback(async () => {
    try {
      const r = await api.refresh()
      say(t('抓取完成：新文章 {n} 篇，{same} 个订阅源无更新，{bad} 个抓取失败', { n: r.newArticles, same: r.notModified, bad: r.failed }))
    } catch (e) {
      say(errText(e), { tone: 'error' })
    }
  }, [say])

  // 打开一篇（画布今日里稍后读那一行的链接 canvas-feeds://item/…）：照搜索里点一篇那样开；窗口回到前面时认画布今日里勾上的
  useEffect(() => {
    const off = api.onOpenItem((id) => {
      void api.article(id).then((d) => {
        if (!d) return say(t('这篇已经不在本机了'))
        setView('all')
        setFeed(null)
        setFolder(null)
        setUnreadOnly(false)
        setRows((xs) => (xs.some((x) => x.id === id) ? xs : [d.row, ...xs]))
        setTimeout(() => openRow(id), 0)
      })
    })
    const focus = () => void api.pullLater().then((n) => n && void reloadFeeds())
    window.addEventListener('focus', focus)
    return () => (off(), window.removeEventListener('focus', focus))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 打开设置（AI 对话框里「去设置 › AI」）
  useEffect(() => {
    const on = (e: Event) => setSettingsPage(((e as CustomEvent<string>).detail as SettingsPage) ?? 'general')
    window.addEventListener('fe:open-settings', on)
    return () => window.removeEventListener('fe:open-settings', on)
  }, [])

  // 键盘
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, [contenteditable="true"], webview')
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === ',') return e.preventDefault(), setSettingsPage('general')
      if (mod && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'f')) return e.preventDefault(), setDlg('search')
      if (mod && !e.altKey && e.key === '\\') return e.preventDefault(), void saveSettings({ left: !s.left })
      if (mod && e.altKey && (e.key === '\\' || e.code === 'Backslash')) return e.preventDefault(), setRight(!rightOn)
      if (mod && e.key === '0') return e.preventDefault(), setPage('today'), setSorting(false)
      if (mod && e.key === '[') return e.preventDefault(), go('back')
      if (mod && e.key === ']') return e.preventDefault(), go('fwd')
      if (mod && e.key.toLowerCase() === 'j') return e.preventDefault(), openRight('ai', true)
      if (mod && e.key.toLowerCase() === 's') return e.preventDefault(), (page === 'today' ? pick : open) && setDlg('save')
      if (mod && e.key.toLowerCase() === 'e' && !e.shiftKey) return e.preventDefault(), sorting ? setSorting(false) : startSort()
      if (sorting && e.key === 'Escape') return e.preventDefault(), setSorting(false)
      if (mod && /^[1-6]$/.test(e.key)) {
        e.preventDefault()
        setPage('list')
        setSorting(false)
        setView(VIEWS[Number(e.key) - 1]!)
        setFeed(null)
        setFolder(null)
        return
      }
      if (typing || mod || e.altKey || dlg || settingsPage) return
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') {
        e.preventDefault()
        openRow(step(rowsRef.current, openRef.current, k === 'j' ? 1 : -1))
      } else if (k === 's') toggleStar(rowsRef.current.find((x) => x.id === openRef.current) ?? null)
      else if (k === 'l') void toggleLater(rowsRef.current.find((x) => x.id === openRef.current) ?? null)
      else if (k === 'o' && openRef.current) openRight('web', true)
      else if (k === 'r') void refresh()
      else if (e.key === 'Escape' && rightOn) setRight(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const saved = (res: { path: string; commit: string | null }) => {
    say(t('已保存到画布笔记「{path}」', { path: res.path }), {
      ms: 6000,
      // 去画布笔记的入口用画布笔记的彩色 App 图标（task-a7qv9，偏好「去画布笔记用彩色图标」）
      act: { label: t('在画布笔记打开'), run: () => void api.openInNotes(res.path), img: familyIcon('canvas-notes', 14) },
      undo: () =>
        void api.undoSave(res.path, res.commit).then(
          () => (say(t('已撤销')), void loadList()),
          (e) => say(errText(e), { tone: 'error' }),
        ),
    })
    void loadList()
    // 右栏的「问答记进这篇的笔记」换成记进刚存的那篇
    window.dispatchEvent(new Event('fe:saved'))
    // 主进程记下了「这个源存到哪」：设置重读一次，下次存这个源先选它
    void api.state().then(setState)
  }

  // 后退 / 前进：开过的文章（⌘[ / ⌘]）
  const hist = useRef<{ back: string[]; fwd: string[] }>({ back: [], fwd: [] })
  const lastOpen = useRef<string | null>(null)
  const walking = useRef(false)
  useEffect(() => {
    if (open && lastOpen.current && open !== lastOpen.current && !walking.current) {
      hist.current.back.push(lastOpen.current)
      hist.current.fwd = []
    }
    walking.current = false
    if (open) lastOpen.current = open
  }, [open])
  const go = (d: 'back' | 'fwd') => {
    const h = hist.current
    const to = d === 'back' ? h.back.pop() : h.fwd.pop()
    if (!to) return
    if (lastOpen.current) (d === 'back' ? h.fwd : h.back).push(lastOpen.current)
    walking.current = true
    if (!rowsRef.current.some((r) => r.id === to)) {
      setView('all')
      setFeed(null)
      setFolder(null)
    }
    openRow(to)
  }

  const unreadOf = (v: ViewId) => counts?.views[v] ?? 0

  // 同步状态：开着时、数据变了（store 重读计数时）、每分钟问一次
  useEffect(() => {
    const load = () => void api.syncStatus().then(setSyncSt)
    load()
    const h = setInterval(load, 60_000)
    return () => clearInterval(h)
  }, [status, counts])

  // 今日一版
  const td = useToday(page === 'today' || sorting)
  const openPick = (id: string) => {
    const r = td.rows.get(id)
    if (!r) return
    const why = td.cur ? (td.cur.headline?.ids.includes(id) ? td.cur.headline.why : (td.cur.sections.flatMap((x) => x.picks).find((x) => x.id === id)?.why ?? '')) : ''
    setPick({ row: { ...r, read: r.read || s.readOnOpen }, why })
    if (!r.read && s.readOnOpen) void api.markRead([id], true)
    if (!rightOn) setRight(true)
  }
  /** 去文章列表里读这一篇（今日一版「读全文」、分拣台「现在读」） */
  const goRead = (r: ArticleRow, ai = false) => {
    setPage('list')
    setSorting(false)
    setView('all')
    setFeed(null)
    setFolder(null)
    setUnreadOnly(false)
    setRows((xs) => (xs.some((x) => x.id === r.id) ? xs : [r, ...xs]))
    setTimeout(() => {
      openRow(r.id)
      if (ai) openRight('ai')
    }, 0)
  }

  // 分拣台：这个视图 / 源 / 文件夹里还没读的，一轮 10 张
  const startSort = (order = sortOrder) => {
    if (page !== 'list') return
    const today = td.list[td.list.length - 1] ?? null
    const round = roundOf(rows, order, editionOrder(today), s.less)
    setSortOrder(order)
    setCards(round)
    setSortTotal(round.length)
    setSortCounts({ later: 0, saved: 0, seen: 0 })
    setOpen(null)
    setSorting(true)
  }
  const roundsKey = `fe-sort-rounds-${td.date}`
  const [rounds, setRounds] = useState(() => {
    try {
      return Number(localStorage.getItem(roundsKey) ?? 0)
    } catch {
      return 0
    }
  })
  const finishCard = (r: ArticleRow, where: string) => {
    setRows((xs) => xs.map((x) => (x.id === r.id ? { ...x, read: true, later: where === 'later' ? true : x.later } : x)))
    setSortCounts((c) => ({ later: c.later + (where === 'later' ? 1 : 0), saved: c.saved + (where === 'saved' ? 1 : 0), seen: c.seen + (where === 'seen' || where === 'less' ? 1 : 0) }))
    setCards((cs) => {
      const rest = cs.filter((c) => c.id !== r.id)
      if (!rest.length && cs.length) {
        setRounds((n) => {
          try {
            localStorage.setItem(roundsKey, String(n + 1))
          } catch {
            // 记不下只是底栏的轮数不准
          }
          return n + 1
        })
      }
      return rest
    })
    void reloadFeeds()
  }
  const title = feed ? (feedOf.get(feed)?.title ?? '') : folder ? (folders.find((d) => d.id === folder)?.name ?? '') : viewName(view)
  const now = Date.now()
  const vault = state!.vault
  const saveRow = page === 'today' ? (pick?.row ?? null) : row

  return (
    <div className={`win ${fa ? 'fa' : 'fb'}${s.left ? '' : ' no-left'}${rightOn ? ' rs' : ''}`} data-part="画布订阅窗口" data-dark={dark ? '1' : '0'}>
      <div className="tb">
        <span className="lights" />
        <button className="ib" data-tip={t('隐藏左栏 ⌘\\')} aria-label={t('隐藏左栏')} onClick={() => void saveSettings({ left: !s.left })}>
          <Ic n={s.left ? 'layout-sidebar-left' : 'layout-sidebar-left-off'} />
        </button>
        <button className="ib" data-tip={t('后退 ⌘[')} aria-label={t('后退')} data-testid="back" onClick={() => go('back')}>
          <Ic n="arrow-left" />
        </button>
        <button className="ib" data-tip={t('前进 ⌘]')} aria-label={t('前进')} data-testid="fwd" onClick={() => go('fwd')}>
          <Ic n="arrow-right" />
        </button>
        <button className="srch" aria-label={t('搜索')} onClick={() => setDlg('search')}>
          <Ic n="search" s={14} />
          {/* 写的是现在读的这一篇（今日一版里是右栏「这一篇」那篇）；没在读就是占位字，不留上一页的 */}
          <span className="srch-t">{saveRow ? `${feedOf.get(saveRow.feedId)?.title ?? ''} / ${saveRow.title}` : t('搜索文章、订阅源')}</span>
          <kbd>⌘K</kbd>
        </button>
        <span className="sp" />
        <button className="ib" data-tip={t('隐藏右栏 ⌥⌘\\')} aria-label={t('隐藏右栏')} onClick={() => setRight(!rightOn)}>
          <Ic n={rightOn ? 'layout-sidebar-right' : 'layout-sidebar-right-off'} />
        </button>
      </div>
      <div className="body">
        <nav className="abar l" aria-label={t('视图')} data-part="左图标栏：视图">
          <button
            className={'ab' + (page === 'today' ? ' on' : '')}
            data-view="today"
            data-tip={t('今日一版 · ⌘0')}
            aria-label={t('今日一版')}
            aria-pressed={page === 'today'}
            onClick={() => {
              if (page === 'today' && s.left) return void saveSettings({ left: false })
              if (!s.left) void saveSettings({ left: true })
              setPage('today')
              setSorting(false)
            }}
          >
            <Ic n="home" s={fa ? 24 : 20} />
          </button>
          <div className="sep" />
          {VIEWS.map((v, i) => (
            <span key={v} style={{ display: 'contents' }}>
              {i === 6 && <div className="sep" />}
              <button
                className={'ab' + (page === 'list' && view === v ? ' on' : '')}
                data-view={v}
                data-tip={`${viewName(v)}${i < 6 ? ` · ⌘${i + 1}` : ''}`}
                aria-label={viewName(v)}
                aria-pressed={view === v}
                onClick={() => {
                  if (page === 'list' && view === v && !feed && !folder && s.left) return void saveSettings({ left: false })
                  if (!s.left) void saveSettings({ left: true })
                  setPage('list')
                  setSorting(false)
                  setView(v)
                  setFeed(null)
                  setFolder(null)
                }}
              >
                <Ic n={VIEW_ICON[v]} s={fa ? 24 : 20} />
                {(v === 'later' ? unreadOf('later') : 0) > 0 && <span className="n">{unreadOf('later')}</span>}
              </button>
            </span>
          ))}
          <span className="sp" />
          <button className="ab" data-tip={t('订阅新的订阅源')} aria-label={t('订阅新的订阅源')} data-testid="add-feed" onClick={() => setDlg('add')}>
            <Ic n="add" s={fa ? 24 : 20} />
          </button>
          <button className="ab" data-tip={t('设置 ⌘,')} aria-label={t('设置')} data-testid="open-settings" onClick={() => setSettingsPage('general')}>
            <Ic n="settings-gear" s={fa ? 24 : 20} />
          </button>
        </nav>
        {s.left && page === 'today' && <TodayLeft td={td} onSettings={() => setSettingsPage('today')} />}
        {s.left && page === 'list' && sorting && <SortLeft left={cards.length} counts={sortCounts} order={sortOrder} onOrder={(o) => startSort(o)} hasEdition={!!td.list.length} />}
        {s.left && page === 'list' && !sorting && (
          <Left
            view={view}
            feed={feed}
            folder={folder}
            unreadOnly={unreadOnly}
            onUnreadOnly={setUnreadOnly}
            onFeed={(id) => (setFeed(id), setFolder(null))}
            onFolder={(id) => (setFolder(id), setFeed(null))}
            onRefresh={() => void refresh()}
            onAdd={() => setDlg('add')}
            say={say}
          />
        )}
        <section className="center" data-part="中间：列表和阅读">
          {page === 'today' ? (
            <>
              <div className="tabs">
                <div className="tab on">
                  <Ic n="home" s={15} />
                  <span className="nm">{t('今日 · {slot}', { slot: slotName(td.slot, state!.lang) })}</span>
                </div>
                <div className="acts">
                  <button className="act" data-tip={t('几点出、每版几条、版面、口味')} onClick={() => setSettingsPage('today')}>
                    <Ic n="settings" s={14} />
                    <span>{t('这一版怎么编')}</span>
                  </button>
                  <button className="act" disabled={td.busy} data-testid="act-remake" onClick={() => void td.make()}>
                    <Ic n={td.busy ? 'loading' : 'refresh'} s={14} />
                    <span>{td.busy ? t('正在编…') : td.cur ? t('重新编') : t('现在编')}</span>
                  </button>
                </div>
              </div>
              <TodayPage td={td} feeds={feedOf} picked={pick?.row.id ?? null} onPick={openPick} onLater={(r) => void toggleLater(r)} onSettings={() => setSettingsPage('today')} />
            </>
          ) : sorting ? (
            <>
              <div className="tabs">
                <div className="tab on">
                  <Ic n="inbox" s={15} />
                  <span className="nm">{t('今天要分拣的')}</span>
                </div>
                <div className="acts">
                  <button className="act" data-testid="sort-exit" data-tip={t('回列表 · esc')} onClick={() => setSorting(false)}>
                    <Ic n="list-flat" s={14} />
                    <span>{t('换成列表看')}</span>
                  </button>
                </div>
              </div>
              <SortDesk cards={cards} total={sortTotal} feeds={feedOf} onDone={finishCard} onRead={(r) => goRead(r)} onExit={() => setSorting(false)} say={(m, more) => say(m, more ?? {})} />
            </>
          ) : (
          <>
          <div className="tabs">
            <div className="tab on">
              <Ic n={feed || folder ? 'rss' : VIEW_ICON[view]} s={15} />
              <span className="nm">{title}</span>
            </div>
            <div className="acts">
              <button className="act" data-testid="act-sort" data-tip={t('逐张分拣（E 已读 · L 稍后读 · 空格 立即阅读 · S 保存到笔记 · M 减少此订阅源） · ⌘E')} disabled={!rows.some((r) => !r.read)} onClick={() => startSort()}>
                <Ic n="inbox" s={14} />
                <span>{t('分拣')}</span>
              </button>
              {row && !isDigestId(row.id) && <span className="act-sep" aria-hidden />}
              {row && !isDigestId(row.id) && (
                <>
                  <button className={'act' + (row.later ? ' on' : '')} data-testid="act-later" data-tip={t('稍后读 · L')} onClick={() => void toggleLater(row)}>
                    <Ic n="bookmark" s={14} />
                    <span>{t('稍后读')}</span>
                  </button>
                  <button className={'act' + (row.starred ? ' on' : '')} data-testid="act-star" data-tip={t('星标 · S')} onClick={() => void toggleStar(row)}>
                    <Ic n={row.starred ? 'star-full' : 'star-empty'} s={14} />
                    <span>{t('星标')}</span>
                  </button>
                  <button className="act" data-testid="act-web" data-tip={t('原网页 · O')} onClick={() => openRight('web', true)}>
                    <Ic n="globe" s={14} />
                    <span>{t('原网页')}</span>
                  </button>
                  <button className="act strong" data-testid="act-save" data-tip={t('保存到画布笔记 · ⌘S')} onClick={() => setDlg('save')}>
                    <NotesIc />
                    <span>{t('保存到画布笔记')}</span>
                  </button>
                </>
              )}
            </div>
          </div>
          <div className={'split' + (picMode ? ' pic' : '')}>
            <List rows={rows} view={view} kind={feedKind} open={open} feeds={feedOf} onOpen={openRow} readOnScroll={s.readOnScroll} onScrolledRead={(ids) => {
              setRows((xs) => xs.map((x) => (ids.includes(x.id) ? { ...x, read: true } : x)))
              void api.markRead(ids, true)
            }} />
            {picMode && row && (
              <PicViewer
                row={row}
                feed={feedOf.get(row.feedId)}
                onClose={() => setOpen(null)}
                onStep={(d) => openRow(step(rowsRef.current, openRef.current, d))}
                onStar={() => void toggleStar(row)}
                onLater={() => void toggleLater(row)}
                onSave={() => setDlg('save')}
                onWeb={() => openRight('web')}
              />
            )}
            {!picMode && row && isDigestId(row.id) && digs.some((d) => d.id === row.id) && (
              <DigestView d={digs.find((d) => d.id === row.id)!} feed={feedOf.get(row.feedId)} onOpen={(r) => goRead(r)} />
            )}
            {!picMode && !(row && isDigestId(row.id)) && <Reader
              ref={reader}
              row={row}
              feed={row ? feedOf.get(row.feedId) : undefined}
              autoSummary={s.autoSummary}
              onAsk={(q, quote) => {
                openRight('ai')
                setAsk({ q, ...(quote ? { quote } : {}), seq: Date.now() })
              }}
              onHighlightsChanged={() => {
                if (rightOn && rtab !== 'hls') return
                openRight('hls')
              }}
              onOpenWeb={() => openRight('web')}
              onSave={() => setDlg('save')}
              say={say}
            />}
          </div>
          </>
          )}
        </section>
        {rightOn && page === 'today' && (
          <aside className="right" data-part="右栏：这一篇">
            <div className="tabs">
              <div className="tab on">
                <Ic n="note" s={14} />
                {pick ? (feedOf.get(pick.row.feedId)?.title ?? t('这一篇')) : t('这一篇')}
              </div>
              <span className="acts">
                <button className="ib" aria-label={t('隐藏右栏')} data-tip={t('隐藏右栏 ⌥⌘\\')} onClick={() => setRight(false)}>
                  <Ic n="close" s={14} />
                </button>
              </span>
            </div>
            <div className="rbody">
              <PickTab
                row={pick?.row ?? null}
                why={pick?.why ?? ''}
                feed={pick ? feedOf.get(pick.row.feedId) : undefined}
                onSave={() => setDlg('save')}
                onLater={() => pick && void toggleLater(pick.row).then(() => setPick((x) => (x ? { ...x, row: { ...x.row, later: !x.row.later } } : x)))}
                onRead={() => pick && goRead(pick.row)}
                onAsk={() => pick && goRead(pick.row, true)}
              />
            </div>
          </aside>
        )}
        {rightOn && page === 'list' && <Right tab={rtab} onTab={setRtab} row={sorting ? (cards[0] ?? null) : row} feed={(sorting ? cards[0] : row) ? feedOf.get((sorting ? cards[0]! : row!).feedId) : undefined} onClose={() => setRight(false)} reader={reader} ask={ask} onSave={() => setDlg('save')} say={say} />}
        <nav className="abar r" aria-label={t('右栏')}>
          <button className={'ab' + (rightOn && rtab === 'hls' ? ' on' : '')} data-tip={t('这篇的划线')} aria-label={t('这篇的划线')} onClick={() => openRight('hls', true)}>
            <Ic n="quote" s={fa ? 24 : 20} />
          </button>
          <button className={'ab' + (rightOn && rtab === 'web' ? ' on' : '')} data-tip={t('原网页 · O')} aria-label={t('原网页')} onClick={() => openRight('web', true)}>
            <Ic n="globe" s={fa ? 24 : 20} />
          </button>
          <span className="sp" />
          {/* AI 入口：B 在右图标栏最下面的圆钮，A 在底栏最右（DESIGN.v3 1.2、1.3） */}
          {!fa && (
            <button className={'ai-btn' + (rightOn && rtab === 'ai' ? ' on' : '')} data-tip={t('问 AI · ⌘J')} aria-label={t('问 AI')} data-testid="ai-btn" onClick={() => openRight('ai', true)}>
              <AiIc s={18} />
            </button>
          )}
        </nav>
      </div>
      <div className="status" data-part="底栏：抓取和画布笔记">
        <span className="si" data-testid="status-fetch">
          <Ic n={status?.running ? 'loading' : 'sync'} s={13} />
          {status?.running ? t('正在抓取 {n} 个订阅源…', { n: status.feeds }) : t('{n} 个订阅源 · 本机抓取 · {when}', { n: status?.feeds ?? feeds.length, when: status?.lastRunAt ? ago(status.lastRunAt, now, state!.lang) : t('尚未抓取') })}
        </span>
        {!!status?.brokenFeeds && (
          <span className="si warn">
            <Ic n="warning" s={13} />
            {t('{n} 个订阅源抓取失败', { n: status.brokenFeeds })}
          </span>
        )}
        {status?.nextRunAt && !status.running && (
          <span className="si">
            <Ic n="history" s={13} />
            {t('下一轮 {m} 分钟后', { m: Math.max(1, Math.round((status.nextRunAt - now) / 60_000)) })}
          </span>
        )}
        <span className="sp" />
        {page === 'today' && (
          <span className="si" data-testid="status-next-edition">
            <Ic n="history" s={13} />
            {t('下一版 {when}', { when: nextSlotText(s.edition.slots) })}
          </span>
        )}
        {sorting && (
          <span className="si" data-testid="status-rounds">
            {t('今天已分 {n} 轮', { n: rounds })}
          </span>
        )}
        {vault.path && syncSt && (
          <button className={'si' + (syncSt.lastError ? ' warn' : '')} data-testid="status-sync" data-tip={t('同步：订阅、已读、星标、稍后读、划线')} onClick={() => setSyncOpen(true)}>
            <Ic n={syncSt.syncing ? 'loading' : syncSt.lastError ? 'warning' : 'cloud'} s={13} />
            {syncSt.lastError
              ? t('同步没成')
              : syncSt.syncing
                ? t('正在同步…')
                : t('已读和划线同步 · {n} 台设备 · {when}', { n: Math.max(1, syncSt.devices.length), when: syncSt.lastAt ? ago(syncSt.lastAt, now, state!.lang) : t('尚未同步') })}
          </button>
        )}
        <button className="si" data-testid="status-vault" onClick={() => setSettingsPage('vault')}>
          <span className={'dot' + (vault.path ? '' : ' off')} />
          {vault.path ? t('画布笔记 · {name}', { name: vault.path.split('/').pop() ?? '' }) : t('未连接画布笔记的库')}
        </button>
        {fa && (
          <button className={'si ai-entry' + (rightOn && rtab === 'ai' ? ' on' : '')} data-tip={t('问 AI · ⌘J')} aria-label={t('问 AI')} data-testid="ai-btn" onClick={() => openRight('ai', true)}>
            <AiIc s={14} />
            <b>{aiNow?.label.split(' · ')[0] ?? 'AI'}</b>
          </button>
        )}
        <UpdateBar onSettings={() => setSettingsPage('general')} />
      </div>
      {dlg === 'add' && <AddFeedDialog onClose={() => setDlg(null)} say={say} onAdded={(id) => (setPage('list'), setSorting(false), setView('all'), setFeed(id), setFolder(null))} />}
      {dlg === 'search' && (
        <SearchPop
          onClose={() => setDlg(null)}
          onPick={(r) => {
            setView('all')
            setFeed(null)
            setFolder(null)
            setUnreadOnly(false)
            setRows((xs) => (xs.some((x) => x.id === r.id) ? xs : [r, ...xs]))
            setTimeout(() => openRow(r.id), 0)
          }}
        />
      )}
      {dlg === 'save' && saveRow && <SaveDialog row={saveRow} feed={feedOf.get(saveRow.feedId)} onClose={() => setDlg(null)} onSaved={saved} say={say} />}
      {syncOpen && syncSt && <SyncPop st={syncSt} onClose={() => setSyncOpen(false)} onSync={() => void api.syncNow().then(setSyncSt)} />}
      {settingsPage && <SettingsDialog page={settingsPage} onClose={() => setSettingsPage(null)} say={say} />}
      <Toast toast={toast} onDone={(k) => setToast((t) => (t?.k === k ? null : t))} />
      <ToastHost closeLabel={t('关闭')} place={[{ side: '.body > aside.left', rail: '.body > nav.abar.l', bar: '.status', title: '.tb' }]} />
      <Tips />
    </div>
  )
}

/** 图标栏、按钮悬停 0.4 秒出名字和快捷键（DESIGN.v3 1.1）：读 data-tip */
function Tips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; side: 'r' | 'l' | 'b' | 't' } | null>(null)
  useEffect(() => {
    let h: ReturnType<typeof setTimeout> | null = null
    let cur: Element | null = null
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.('[data-tip]')
      if (el === cur) return
      cur = el
      if (h) clearTimeout(h)
      if (!el) return setTip(null)
      const show = () => {
        const r = el.getBoundingClientRect()
        const side = el.closest('.abar.l') ? 'r' : el.closest('.abar.r') ? 'l' : el.closest('.status') ? 't' : 'b'
        const x = side === 'r' ? r.right + 8 : side === 'l' ? r.left - 8 : r.left + r.width / 2
        const y = side === 'r' || side === 'l' ? r.top + r.height / 2 : side === 't' ? r.top - 6 : r.bottom + 6
        setTip({ text: el.getAttribute('data-tip') ?? '', x, y, side })
      }
      // 已经亮着一个：同一条栏里换着指，马上换
      if (tip) show()
      else h = setTimeout(show, 400)
    }
    const out = () => {
      if (h) clearTimeout(h)
      cur = null
      setTip(null)
    }
    window.addEventListener('mouseover', over)
    window.addEventListener('mousedown', out)
    window.addEventListener('blur', out)
    return () => {
      window.removeEventListener('mouseover', over)
      window.removeEventListener('mousedown', out)
      window.removeEventListener('blur', out)
    }
  }, [tip])
  if (!tip) return null
  const tf = tip.side === 'r' ? 'translateY(-50%)' : tip.side === 'l' ? 'translate(-100%, -50%)' : tip.side === 't' ? 'translate(-50%, -100%)' : 'translateX(-50%)'
  return (
    <div className="tip" style={{ left: tip.x, top: tip.y, transform: tf }}>
      {tip.text}
    </div>
  )
}

/** 底栏最右端（照画布今日）：新版下好了「● 重启更新到 x」，点了重启装上；找到了新版却装不上「● 更新没装上」，点开设置看原因 */
function UpdateBar({ onSettings }: { onSettings: () => void }) {
  const { update: st, state } = useData()
  const [busy, setBusy] = useState(false)
  const kind = barKind(st, state?.lang ?? 'zh')
  if (!kind || !st) return null
  if (kind === 'failed')
    return (
      <button className="si upd" data-testid="update-bar" data-tip={t('新版本安装失败，在设置中查看原因')} onClick={onSettings}>
        <i className="udot err" />
        {t('更新安装失败')}
      </button>
    )
  return (
    <button
      className="si upd"
      data-testid="update-bar"
      disabled={busy}
      data-tip={t('新版本 {v} 已下载。点击重启以安装；也可在下次退出时自动安装。', { v: st.version })}
      onClick={() => {
        setBusy(true)
        void api.installUpdate().finally(() => setBusy(false))
      }}
    >
      <i className="udot" />
      {busy ? t('正在重启…') : t('重启更新到 {v}', { v: st.version })}
    </button>
  )
}
