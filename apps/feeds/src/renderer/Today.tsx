/**
 * 今日一版（设计页 135 方向 B 做成方向 A 的首页，照 proto-b）：
 * - 中间：报头「今日一版」、日子和哪一版、从几个源几篇里编出几条、谁编的；几版的切换；头条（几个源都在说的同一件事，导语、说这件事的几篇、配图）；
 *   下面几个版面，每个只挑几条，写一句为什么选它；悬停「稍后读」「不想看这类」。点一条右栏「这一篇」。
 * - 左栏：今天几版（已读几篇 / 几条）、这一版的版面（点了跳过去）、它按什么编（最近学到的口味）。
 * 编的事在主进程（main/edition.ts），写法在 shared/edition.ts。
 */
import { useCallback, useEffect, useState } from 'react'
import { t, getLang } from '../shared/i18n'
import { currentSlot, dayOf, type Edition, slotName } from '../shared/edition'
import type { ArticleRow, Feed } from '../shared/types'
import { ago } from '../shared/views'
import { api, errText } from './api'
import { saveSettings, useData } from './store'
import { AiIc, FeedIcon, Ic } from './ui'

export interface TodayState {
  date: string
  list: Edition[]
  slot: string
  setSlot(s: string): void
  cur: Edition | null
  rows: Map<string, ArticleRow>
  busy: boolean
  error: string | null
  make(): Promise<void>
}

/** 今天编过的几版、正看哪一版、选上的那几篇（读没读）；编一版 */
export function useToday(on: boolean): TodayState {
  const { state, articles } = useData()
  const prefs = state!.settings.edition
  const [date, setDate] = useState(() => dayOf(new Date()))
  const [list, setList] = useState<Edition[]>([])
  const [slot, setSlot] = useState(() => currentSlot(prefs, new Date()))
  const [rows, setRows] = useState<Map<string, ArticleRow>>(new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const d = dayOf(new Date())
    setDate(d)
    setList(await api.editions(d))
  }, [])
  useEffect(() => {
    if (on) void load()
  }, [on, load])
  useEffect(
    () =>
      api.onEdition((e) => {
        void load()
        setSlot(e.slot)
      }),
    [load],
  )
  // 选上的那几篇：读没读（左栏「已读 9 / 12」、读过的变灰）
  useEffect(() => {
    const ids = [...new Set(list.flatMap((e) => [...(e.headline?.ids ?? []), ...e.sections.flatMap((s) => s.picks.map((p) => p.id))]))]
    if (!ids.length) return setRows(new Map())
    void api.rows(ids).then((rs) => setRows(new Map(rs.map((r) => [r.id, r]))))
  }, [list, articles])
  const make = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      await api.makeEdition(`edition-${Date.now()}`, slot)
      await load()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }, [slot, load])
  return { date, list, slot, setSlot, cur: list.find((e) => e.slot === slot) ?? null, rows, busy, error, make }
}

const idsOf = (e: Edition) => [...new Set([...(e.headline?.ids ?? []), ...e.sections.flatMap((s) => s.picks.map((p) => p.id))])]

/** 一版里读了几篇 / 一共几条 */
export function readOf(e: Edition, rows: Map<string, ArticleRow>): { read: number; total: number } {
  const ids = idsOf(e)
  return { read: ids.filter((id) => rows.get(id)?.read).length, total: ids.length }
}

const hmNow = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 下一版什么时候出：「21:00」，今天都出完了是「明早 07:00」 */
export function nextSlotText(slots: string[]): string {
  const now = hmNow()
  const next = slots.find((s) => s > now)
  return next ?? t('明天 {slot}', { slot: slots[0] ?? '07:00' })
}

export function TodayPage({ td, feeds, picked, onPick, onLater, onSettings }: { td: TodayState; feeds: Map<string, Feed>; picked: string | null; onPick(id: string): void; onLater(r: ArticleRow): void; onSettings(): void }) {
  const { state } = useData()
  const lang = getLang()
  const prefs = state!.settings.edition
  const e = td.cur
  const [gone, setGone] = useState<Set<string>>(new Set())
  const d = new Date()
  const dateText = lang === 'zh' ? `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${'日一二三四五六'[d.getDay()]}` : d.toLocaleDateString('en', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })
  const now = hmNow()
  const item = (id: string, why: string) => {
    const r = td.rows.get(id)
    if (!r) return null
    const f = feeds.get(r.feedId)
    return (
      <div key={id} className={'st' + (r.read ? ' rd' : '') + (picked === id ? ' on' : '') + (gone.has(id) ? ' gone' : '')} data-testid="ed-item" data-id={id} onClick={() => onPick(id)}>
        <div className="tt">{r.title || (r.summary.length > 60 ? r.summary.slice(0, 60) + '…' : r.summary)}</div>
        {why && <div className="why">{why}</div>}
        <div className="meta">
          <FeedIcon feed={f} s={12} />
          <span className="src">{f?.title ?? ''}</span>
          <span>·</span>
          <span>{ago(r.publishedAt, Date.now(), lang)}</span>
        </div>
        <div className="fb" onClick={(ev) => ev.stopPropagation()}>
          <button className="ib" data-tip={t('稍后读')} aria-label={t('稍后读')} onClick={() => onLater(r)}>
            <Ic n="bookmark" s={13} />
          </button>
          <button
            className="ib"
            data-tip={t('不想看这类')}
            aria-label={t('不想看这类')}
            data-testid="ed-dislike"
            onClick={() => {
              setGone((g) => new Set([...g, id]))
              void api.dislike(id).then(() => void saveSettings({}))
            }}
          >
            <Ic n="thumbsdown" s={13} />
          </button>
        </div>
      </div>
    )
  }
  const lead = e?.headline
  const leadImg = lead?.ids.map((id) => td.rows.get(id)?.imageUrl).find(Boolean)
  const leadFeeds = new Set(lead?.ids.map((id) => td.rows.get(id)?.feedId).filter(Boolean)).size
  return (
    <div className="paper" data-testid="today-page" data-part="今日一版">
      <div className="pg">
        <div className="mast">
          <h1>{t('今日一版')}</h1>
          <div className="sub">
            <span>
              {dateText} · {slotName(td.slot, lang)}
            </span>
            {e && <span>{t('从 {s} 个订阅源、{a} 篇中选出 {n} 条', { s: e.sources, a: e.articles, n: idsOf(e).length })}</span>}
            {e && (
              <span className="by">
                <AiIc s={12} />
                {t('{by} 编', { by: e.by.split(' · ')[0] ?? e.by })}
              </span>
            )}
          </div>
          <div className="eds" role="tablist" aria-label={t('哪一版')}>
            {prefs.slots.map((s) => (
              <button key={s} role="tab" aria-selected={td.slot === s} className={td.slot === s ? 'on' : ''} onClick={() => td.setSlot(s)} data-testid="ed-slot">
                {slotName(s, lang)} {s}
              </button>
            ))}
          </div>
        </div>
        {!e ? (
          <div className="ed-empty" data-testid="ed-empty">
            {td.slot > now ? (
              <p>{t('{slot} 出这一版：到时应用打开即自动生成', { slot: td.slot })}</p>
            ) : (
              <>
                <p>{t('这一版尚未生成。AI 读取上一版之后的新标题，选出头条和几个版面，每条附一句入选理由。')}</p>
                {td.error && <p className="warn">{t('没编出来：{why}', { why: td.error })}</p>}
                <button className="btn pri" disabled={td.busy} onClick={() => void td.make()} data-testid="ed-make">
                  <AiIc s={14} />
                  {td.busy ? t('正在编…') : t('现在编一版')}
                </button>
              </>
            )}
            <button className="lnk" onClick={onSettings}>
              {t('这一版怎么编')}
            </button>
          </div>
        ) : (
          <>
            {lead && (
              <>
                <div className="kick">{leadFeeds >= 2 ? t('头条 · {n} 个订阅源报道', { n: leadFeeds }) : t('头条 · {n} 篇都在说', { n: lead.ids.length })}</div>
                <div className={'lead' + (leadImg ? '' : ' noimg')} data-testid="ed-lead">
                  <div>
                    <h2 onClick={() => onPick(lead.ids[0]!)}>{lead.title}</h2>
                    <p>{lead.blurb}</p>
                    <div className="srcs">
                      {lead.ids.map((id) => {
                        const r = td.rows.get(id)
                        if (!r) return null
                        const f = feeds.get(r.feedId)
                        return (
                          <div key={id} className={r.read ? 'rd' : ''} onClick={() => onPick(id)} data-testid="ed-lead-src">
                            <FeedIcon feed={f} s={13} />
                            <span>
                              {f?.title ?? ''} · {r.title}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                  {leadImg && (
                    <figure>
                      <img className="img" src={leadImg} alt="" />
                      <figcaption className="t3">{t('配图取自头条第一篇')}</figcaption>
                    </figure>
                  )}
                </div>
              </>
            )}
            <div className="cols">
              {e.sections.map((s) => (
                <div key={s.name} className="sec" id={`sec-${s.name}`} data-testid="ed-section">
                  <h3>
                    {s.name}
                    <span className="t3">{t('{total} 篇里挑 {n}', { total: s.total, n: s.picks.length })}</span>
                  </h3>
                  {s.picks.map((p) => item(p.id, p.why))}
                </div>
              ))}
            </div>
            <div className="ed-foot t3">{t('{when}编的 · 其余 {n} 篇在「全部」里', { when: ago(e.at, Date.now(), lang), n: Math.max(0, e.articles - idsOf(e).length) })}</div>
          </>
        )}
      </div>
    </div>
  )
}

export function TodayLeft({ td }: { td: TodayState; onSettings?(): void }) {
  const { state } = useData()
  const lang = getLang()
  const s = state!.settings
  const now = hmNow()
  const e = td.cur
  const learned = [...td.list].reverse().find((x) => x.learned.likes.length || x.learned.avoid.length)?.learned
  return (
    <aside className="left" data-part="左栏：今日一版">
      <div className="ph">
        <b>{t('今日一版')}</b>
      </div>
      <div className="lscroll">
        <div className="mh2">{t('今天')}</div>
        {s.edition.slots.map((slot) => {
          const ed = td.list.find((x) => x.slot === slot)
          const rd = ed ? readOf(ed, td.rows) : null
          return (
            <button key={slot} className={'row' + (td.slot === slot ? ' on' : '')} onClick={() => td.setSlot(slot)} data-testid="ed-left-slot">
              <Ic n="note" s={16} />
              <span className="nm">
                {slotName(slot, lang)} {slot}
              </span>
              <span className="t3 sm">{rd ? (rd.read ? t('已读 {r} / {n}', { r: rd.read, n: rd.total }) : t('新 · {n} 条', { n: rd.total })) : slot > now ? t('{slot} 出', { slot }) : t('尚未生成')}</span>
            </button>
          )
        })}
        {e && e.sections.length > 0 && (
          <>
            <div className="mh2">{t('版面')}</div>
            {e.headline && (
              <button className="row" onClick={() => document.querySelector('.paper .kick')?.scrollIntoView({ behavior: 'smooth' })}>
                <Ic n="list-flat" s={16} />
                <span className="nm">{t('头条')}</span>
              </button>
            )}
            {e.sections.map((sec) => (
              <button key={sec.name} className="row" onClick={() => document.getElementById(`sec-${sec.name}`)?.scrollIntoView({ behavior: 'smooth' })}>
                <Ic n="list-flat" s={16} />
                <span className="nm">{sec.name}</span>
              </button>
            ))}
          </>
        )}
        <div className="mh2">{t('它按什么编')}</div>
        <div className="taste" data-testid="ed-taste">
          <p className="t3">{t('打开、读完、保存到笔记的算「想看」；点了「不想看」的算反例。最近学到：')}</p>
          <div className="chips">
            {learned?.likes.map((w) => (
              <span key={w} className="pill acc">
                {w}
              </span>
            ))}
            {learned?.avoid.map((w) => (
              <span key={w} className="pill">
                {t('少看：{w}', { w })}
              </span>
            ))}
            {!learned && <span className="t3 sm">{t('编过一版以后写在这里')}</span>}
          </div>
        </div>
      </div>
    </aside>
  )
}

/** 右栏「这一篇」：今日一版里点的那一条，为什么在这一版、正文；存进画布笔记、稍后读、读全文（去文章列表里读，能划线、问 AI） */
export function PickTab({ row, why, feed, onSave, onLater, onRead, onAsk }: { row: ArticleRow | null; why: string; feed: Feed | undefined; onSave(): void; onLater(): void; onRead(): void; onAsk(): void }) {
  const [html, setHtml] = useState('')
  useEffect(() => {
    setHtml('')
    if (!row) return
    void api.article(row.id).then((d) => d && setHtml(d.readable.html))
  }, [row?.id])
  if (!row) return <div className="r-empty t3">{t('在今日一版里点一条')}</div>
  return (
    <div className="rp-body pick" data-testid="pick-panel">
      {why && (
        <div className="why-box">
          <Ic n="sparkle" s={12} />
          {t('为什么在这一版：{why}', { why })}
        </div>
      )}
      <div className="meta">
        <FeedIcon feed={feed} s={13} />
        <span className="src">{feed?.title ?? ''}</span>
        <span>·</span>
        <span>{ago(row.publishedAt, Date.now(), getLang())}</span>
        <span>·</span>
        <button className="lnk" onClick={onRead} data-testid="pick-read">
          {t('读全文')}
        </button>
      </div>
      {row.title && <h2 className="ptt">{row.title}</h2>}
      <div className="pbody" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="pacts">
        <button className="btn pri sm" onClick={onSave}>
          <Ic n="save" s={13} />
          {t('保存到画布笔记')}
        </button>
        <button className={'btn sec sm' + (row.later ? ' on' : '')} onClick={onLater}>
          <Ic n="bookmark" s={13} />
          {t('稍后读')}
        </button>
        <button className="btn sec sm" onClick={onAsk}>
          <AiIc s={13} />
          {t('问这篇')}
        </button>
      </div>
    </div>
  )
}
