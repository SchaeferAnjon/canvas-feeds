/**
 * 阅读视图：来源行（源、时间、读完大约几分钟、原文）、宋体标题、AI 摘要卡（点了才生成，设置里能改成打开就生成）、清洗过的正文。
 * 正文里选中一段出小条：划线、写想法、问 AI、拷贝；点一处划线能改想法、删掉。RSS 只给了几句摘要时出「抓全文」。
 * AI 回答里的「第 N 段」点了跳到那一段、闪一下（host.tsx 的 jumpTo）。
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { t, getLang } from '../shared/i18n'
import type { ArticleRow, Feed, Highlight, Summary } from '../shared/types'
import { isFormula } from '@cn/format'
import { ago, batches, chaptersOf, hostOf, needsTranslation, readMinutes } from '../shared/views'
import { api, errText, type ArticleText, type Opened } from './api'
import { JUMP_EVENT } from './host'
import { anchorOf, numberParas, paintHighlights } from './reading'
import { bumpHls, useData } from './store'
import { Media } from './Media'
import { AiIc, FeedIcon, Ic } from './ui'

export interface ReaderHandle {
  /** 交给 AI 的这一篇（段号和正文上的一样） */
  text(): ArticleText | null
  highlights(): Highlight[]
  jump(n: number): void
}

export const Reader = forwardRef<ReaderHandle, {
  row: ArticleRow | null
  feed: Feed | undefined
  autoSummary: boolean
  onAsk(q: string, quote?: string): void
  onHighlightsChanged(): void
  onOpenWeb(): void
  onSave(): void
  say(msg: string): void
}>(function Reader(p, ref) {
  const { hls: hlVersion } = useData()
  const [docState, setDoc] = useState<Opened | null>(null)
  const [hls, setHls] = useState<Highlight[]>([])
  const [paras, setParas] = useState<string[]>([])
  const [sum, setSum] = useState<{ busy: boolean; live: string; error?: string }>({ busy: false, live: '' })
  const [sel, setSel] = useState<{ x: number; y: number; range: Range } | null>(null)
  const [note, setNote] = useState<{ x: number; y: number; range: Range | null; hl: Highlight | null; text: string } | null>(null)
  const [fullBusy, setFullBusy] = useState(false)
  // 对照翻译：开着时每段下面一行译文（画在段落的 data-tr 上，CSS ::after 画出来：不进正文的字，划线定位、选中都不受影响）
  const [bi, setBi] = useState<{ on: boolean; busy: boolean; done: number; total: number; error?: string }>({ on: false, busy: false, done: 0, total: 0 })
  const trs = useRef<Map<number, string>>(new Map())
  const biJob = useRef(0)
  // 选中一段「翻译」：小框里给译文
  const [selTr, setSelTr] = useState<{ x: number; y: number; text: string; busy: boolean; result?: string; error?: string } | null>(null)
  // 「选中一段…」那句说过一次就收：第一次选中文字、或者点掉以后不再出（偏好「提示条要能消失」）
  const [tipSeen, setTipSeen] = useState(() => {
    try {
      return localStorage.getItem('fe-sel-tip') === '1'
    } catch {
      return false
    }
  })
  const seeTip = () => {
    setTipSeen(true)
    try {
      localStorage.setItem('fe-sel-tip', '1')
    } catch {
      // 存不了只是下次再说一次
    }
  }
  const body = useRef<HTMLDivElement>(null)
  const seeTipRef = useRef(() => {})
  const scroller = useRef<HTMLDivElement>(null)
  const id = p.row?.id ?? null
  const job = useRef<string | null>(null)
  // 换了一篇、新的还没取回来时不画上一篇的（标题、正文闪一下旧的）
  const doc = docState && docState.row.id === id ? docState : null

  // 打开一篇：取正文、划线、摘要
  useEffect(() => {
    setDoc(null)
    setSel(null)
    setNote(null)
    setSelTr(null)
    setBi({ on: false, busy: false, done: 0, total: 0 })
    trs.current = new Map()
    biJob.current++
    setSum({ busy: false, live: '' })
    if (!id) return
    let live = true
    void api.article(id).then((d) => {
      if (!live || !d) return
      setDoc(d)
      setHls(d.highlights)
      scroller.current?.scrollTo(0, 0)
    })
    return () => {
      live = false
      if (job.current) void api.aiStop(job.current)
    }
  }, [id])

  // 别处改了划线（右栏删了一条）：重读
  useEffect(() => {
    if (!id || !hlVersion) return
    void api.highlights(id).then(setHls)
  }, [hlVersion, id])

  // 正文画进去、编号；划线画回去
  useEffect(() => {
    const el = body.current
    if (!el) return
    el.innerHTML = doc?.readable.html ?? ''
    const ps = doc ? numberParas(el) : []
    setParas(ps)
    // 视频：简介里的时间点已经在「分段」卡里，正文里那几行收起来
    if (p.feed?.kind === 'video' && chaptersOf(ps.join('\n')).length)
      for (const x of el.querySelectorAll<HTMLElement>('[data-para]')) if (/^\s*(\d{1,2}:)?\d{1,2}:\d{2}\s+\S/.test(x.textContent ?? '')) x.hidden = true
  }, [doc])
  useEffect(() => {
    if (body.current && doc) paintHighlights(body.current, hls)
  }, [hls, doc])

  /** 译文画到段落上（开着对照翻译时）；关着时都拿掉 */
  const paintTr = useCallback((on: boolean) => {
    const el = body.current
    if (!el) return
    for (const x of el.querySelectorAll<HTMLElement>('[data-para]')) {
      const tr = on ? trs.current.get(Number(x.dataset.para)) : undefined
      if (tr) x.dataset.tr = tr
      else delete x.dataset.tr
    }
  }, [])
  // 正文换了（抓了全文）：段号变了，照缓存重画
  useEffect(() => {
    if (!bi.on || !id || !doc) return
    void api.translations(id, getLang()).then((cache) => {
      trs.current = new Map(paras.flatMap((x, i) => (cache[x] ? [[i + 1, cache[x]!] as [number, string]] : [])))
      paintTr(true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paras])

  const translate = useCallback(async () => {
    if (!id || !doc) return
    if (bi.on) {
      biJob.current++
      setBi({ on: false, busy: false, done: 0, total: 0 })
      paintTr(false)
      return
    }
    const target = getLang()
    const my = ++biJob.current
    const todo = paras.map((text, i) => ({ n: i + 1, text })).filter((x) => needsTranslation(x.text, target, isFormula))
    setBi({ on: true, busy: !!todo.length, done: 0, total: todo.length })
    if (!todo.length) return p.say(t('这篇已经是要的语言了，不用翻'))
    let done = 0
    try {
      for (const g of batches(todo)) {
        const got = await api.translate(`tr-${my}-${done}`, id, g, target)
        if (my !== biJob.current) return
        for (const [n, tr] of Object.entries(got)) trs.current.set(Number(n), tr)
        done += g.length
        paintTr(true)
        setBi((b) => ({ ...b, done }))
      }
      setBi((b) => ({ ...b, busy: false }))
    } catch (e) {
      if (my === biJob.current) setBi((b) => ({ ...b, busy: false, error: errText(e) }))
    }
  }, [id, doc, bi.on, paras, paintTr, p])

  const articleText = useCallback((): ArticleText | null => {
    if (!doc) return null
    const site = p.feed?.title
    return { title: doc.readable.title || doc.row.title, ...(site ? { site } : {}), ...(doc.readable.byline ? { byline: doc.readable.byline } : {}), paras }
  }, [doc, paras, p.feed])

  const jump = useCallback((n: number) => {
    const el = body.current?.querySelector<HTMLElement>(`[data-para="${n}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    // 停在视口上方三分之一（偏好「页码链接跳到段」）
    const sc = scroller.current
    if (sc) setTimeout(() => sc.scrollBy({ top: -sc.clientHeight / 3 + 40, behavior: 'smooth' }), 260)
    el.classList.remove('flash')
    void el.offsetWidth
    el.classList.add('flash')
  }, [])
  useEffect(() => {
    const on = (e: Event) => jump((e as CustomEvent<number>).detail)
    window.addEventListener(JUMP_EVENT, on)
    return () => window.removeEventListener(JUMP_EVENT, on)
  }, [jump])

  useImperativeHandle(ref, () => ({ text: articleText, highlights: () => hls, jump }), [articleText, hls, jump])

  // AI 摘要：点了才生成（或设置里打开就生成）
  const summarize = useCallback(async () => {
    const a = articleText()
    if (!a || !id || sum.busy) return
    const j = `sum-${Date.now()}`
    job.current = j
    setSum({ busy: true, live: '' })
    const off = api.onAiStream((e) => e.job === j && setSum((s) => ({ ...s, live: e.text })))
    try {
      const s: Summary = await api.summary(j, id, a)
      setDoc((d) => (d && d.row.id === id ? { ...d, summary: s } : d))
      setSum({ busy: false, live: '' })
    } catch (e) {
      setSum({ busy: false, live: '', error: errText(e) })
    } finally {
      off()
      job.current = null
    }
  }, [articleText, id, sum.busy])
  useEffect(() => {
    if (p.autoSummary && doc && !doc.summary && paras.length && !sum.busy && !sum.error) void summarize()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, paras, p.autoSummary])

  seeTipRef.current = seeTip
  // 选中一段：小条浮在选区上方（不挡选区）
  useEffect(() => {
    const up = () =>
      setTimeout(() => {
        const s = getSelection()
        const el = body.current
        if (!s || s.isCollapsed || !el || !s.rangeCount) return setSel(null)
        const r = s.getRangeAt(0)
        if (!el.contains(r.commonAncestorContainer) || r.toString().trim().length < 2) return setSel(null)
        const b = r.getBoundingClientRect()
        setSel({ x: b.left + b.width / 2, y: b.top, range: r.cloneRange() })
        seeTipRef.current()
      }, 0)
    document.addEventListener('mouseup', up)
    return () => document.removeEventListener('mouseup', up)
  }, [])

  const addHl = async (range: Range, text = '') => {
    if (!id || !body.current) return
    const a = anchorOf(body.current, range)
    if (!a) return
    getSelection()?.removeAllRanges()
    setSel(null)
    try {
      const { h, noted } = await api.addHighlight(id, a, text || undefined)
      setHls((x) => [...x, h])
      bumpHls()
      p.say(noted ? t('已保存划线，并已添加到画布笔记「{path}」', { path: noted }) : text ? t('已保存划线和想法，保存到画布笔记时一起写入') : t('已保存划线，保存到画布笔记时一起写入'))
      p.onHighlightsChanged()
    } catch (e) {
      p.say(errText(e))
    }
  }

  // 点一处划线：改想法、删掉
  const onBodyClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a && a.getAttribute('href')) {
      e.preventDefault()
      const href = (a as HTMLAnchorElement).href
      if (/^https?:/.test(href)) void api.openExternal(href)
      return
    }
    const m = (e.target as HTMLElement).closest<HTMLElement>('mark.hl')
    if (!m || !getSelection()?.isCollapsed) return
    const h = hls.find((x) => x.id === m.dataset.hl)
    if (!h) return
    const b = m.getBoundingClientRect()
    setNote({ x: b.left + b.width / 2, y: b.bottom + 6, range: null, hl: h, text: h.note ?? '' })
  }

  const saveNote = async () => {
    if (!note) return
    const n = note
    setNote(null)
    if (n.hl) {
      const h = await api.updateHighlight(n.hl.id, n.text.trim())
      setHls((x) => x.map((y) => (y.id === h.id ? h : y)))
      bumpHls()
    } else if (n.range) await addHl(n.range, n.text.trim())
  }

  const fetchFull = async () => {
    if (!id) return
    setFullBusy(true)
    try {
      const d = await api.article(id, true)
      if (d) setDoc(d)
    } catch (e) {
      p.say(t('没抓到全文：{why}', { why: errText(e) }))
    } finally {
      setFullBusy(false)
    }
  }

  if (!p.row)
    return (
      <div className="reader" ref={scroller}>
        <div className="empty">
          <div className="empty-in">
            <Ic n="book" s={32} />
            <b>{t('选一篇来读')}</b>
            <span>{t('J / K 下一篇、上一篇')}</span>
          </div>
        </div>
      </div>
    )

  const r = p.row
  const s = doc?.summary
  const video = p.feed?.kind === 'video'
  const short = doc && doc.readable.source === 'feed' && doc.readable.textLength < 600 && !!r.url && p.feed?.kind !== 'video' && p.feed?.kind !== 'picture'
  const livePoints = sum.live
    .split('\n')
    .map((l) => l.replace(/^\s*([-*•]|\d+[.、)])\s*/, '').trim())
    .filter(Boolean)
  return (
    <div className="reader" ref={scroller} data-testid="reader">
      <article className="art">
        {/* 一项一格；分隔点跟在前一项末尾，折行时行首不出「·」 */}
        <div className="src">
          {[
            <>
              <FeedIcon feed={p.feed} s={14} />
              <span>{p.feed?.title}</span>
            </>,
            <span>{ago(r.publishedAt, Date.now(), getLang())}</span>,
            doc && <span>{t('约 {n} 分钟', { n: readMinutes(paras.join('')) })}</span>,
            r.url && (
              <button className="lnk" onClick={p.onOpenWeb} data-tip={hostOf(r.url)}>
                <Ic n="link-external" s={12} />
                {t('原文')}
              </button>
            ),
            short && (
              <button className="lnk" disabled={fullBusy} onClick={() => void fetchFull()} data-testid="fetch-full" data-tip={t('此订阅源只提供摘要：抓取原网页全文')}>
                <Ic n={fullBusy ? 'loading' : 'cloud-download'} s={12} />
                {fullBusy ? t('正在抓全文…') : t('只有摘要 · 抓全文')}
              </button>
            ),
          ]
            .filter(Boolean)
            .map((part, i, all) => (
              <span className="nw" key={i}>
                {part}
                {i < all.length - 1 && <span>·</span>}
              </span>
            ))}
        </div>
        <h1>{doc?.readable.title || r.title}</h1>
        {(r.author || doc?.readable.byline) && <div className="by t3">{doc?.readable.byline || r.author}</div>}
        <Media row={r} feed={p.feed} text={paras.join('\n') || r.summary} onAsk={() => p.onAsk('')} onSave={p.onSave} onWeb={p.onOpenWeb} />
        {!video && (
        <div className={'aicard' + (sum.busy ? ' busy' : '')} data-part="AI 摘要卡" data-testid="ai-summary">
          <div className="hd">
            <AiIc s={14} />
            <span>{t('AI 摘要')}</span>
            {s && <span className="t3">· {s.by}</span>}
            <span className="sp" />
            {s && !sum.busy && (
              <button className="ib" data-tip={t('重新生成')} aria-label={t('重新生成')} onClick={() => void summarize()}>
                <Ic n="refresh" s={13} />
              </button>
            )}
          </div>
          {sum.busy ? (
            <ul className="live">{livePoints.length ? livePoints.map((x, i) => <li key={i}>{x}</li>) : <li className="t3">{t('正在读这篇…')}</li>}</ul>
          ) : s ? (
            <ul>
              {s.points.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : (
            <div className="gen">
              <span className="t3">{sum.error ? t('没生成出来：{why}', { why: sum.error }) : t('点一下，AI 先替你读一遍，写几条要点')}</span>
              <button className="btn sec sm" data-testid="gen-summary" disabled={!doc} onClick={() => void summarize()}>
                <AiIc s={13} />
                {sum.error ? t('再试一次') : t('生成摘要')}
              </button>
            </div>
          )}
          <div className="row2">
            <button className="btn sec sm" onClick={() => p.onAsk('')}>
              <Ic n="comment-discussion" s={13} />
              {t('问这篇')}
            </button>
            <button className={'btn sec sm' + (bi.on ? ' on' : '')} data-testid="bilingual" aria-pressed={bi.on} disabled={!doc} onClick={() => void translate()} data-tip={bi.on ? t('收起译文') : t('每段下面一行译文')}>
              <Ic n={bi.busy ? 'loading' : 'globe'} s={13} />
              {bi.busy ? t('正在翻 {done}/{total} 段', { done: bi.done, total: bi.total }) : bi.on ? t('收起对照') : t('对照翻译')}
            </button>
            <button className="btn sec sm" onClick={p.onSave}>
              <Ic n="save" s={13} />
              {t('保存到画布笔记')}
            </button>
          </div>
        </div>
        )}
        {!doc && <div className="t3 loading-body">{t('正在取正文…')}</div>}
        {bi.error && (
          <div className="warn sm bi-err" data-testid="bilingual-error">
            {t('没翻完：{why}', { why: bi.error })}
          </div>
        )}
        <div className={'abody' + (bi.on ? ' bi' : '')} ref={body} data-testid="article-body" onClick={onBodyClick} />
        {doc && !tipSeen && (
          <p className="t3 foot" data-testid="sel-tip">
            {t('选中一段：划线、写想法、问 AI。')}
            <button className="ib" aria-label={t('好')} data-tip={t('好')} onClick={seeTip}>
              <Ic n="close" s={12} />
            </button>
          </p>
        )}
      </article>
      {sel && (
        <div className="selbar" style={{ left: sel.x, top: sel.y }} data-testid="selbar" onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => void addHl(sel.range)}>
            <Ic n="quote" s={14} />
            {t('划线')}
          </button>
          <button
            onClick={() => {
              const b = sel.range.getBoundingClientRect()
              setNote({ x: b.left + b.width / 2, y: b.bottom + 6, range: sel.range, hl: null, text: '' })
              setSel(null)
            }}
          >
            <Ic n="edit" s={14} />
            {t('写想法')}
          </button>
          <button
            onClick={() => {
              const q = sel.range.toString().trim()
              setSel(null)
              getSelection()?.removeAllRanges()
              p.onAsk('', q)
            }}
          >
            <AiIc s={14} />
            {t('问 AI')}
          </button>
          <button
            data-testid="sel-translate"
            onClick={() => {
              const text = sel.range.toString().trim()
              const b = sel.range.getBoundingClientRect()
              setSel(null)
              setSelTr({ x: b.left + b.width / 2, y: b.bottom + 6, text, busy: true })
              void api.translateSel(`trs-${Date.now()}`, text, getLang()).then(
                (result) => setSelTr((x) => (x && x.text === text ? { ...x, busy: false, result } : x)),
                (e) => setSelTr((x) => (x && x.text === text ? { ...x, busy: false, error: errText(e) } : x)),
              )
            }}
          >
            <Ic n="globe" s={14} />
            {t('翻译')}
          </button>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(sel.range.toString())
              setSel(null)
              p.say(t('已拷贝'))
            }}
          >
            <Ic n="copy" s={14} />
            {t('拷贝')}
          </button>
        </div>
      )}
      {selTr && (
        <div className="notepop trpop" style={{ left: selTr.x, top: selTr.y }} data-testid="sel-tr-pop" onMouseDown={(e) => e.stopPropagation()}>
          <q>{selTr.text.length > 120 ? selTr.text.slice(0, 120) + '…' : selTr.text}</q>
          <div className="trres" data-testid="sel-tr-result">
            {selTr.busy ? <span className="t3">{t('正在翻…')}</span> : selTr.error ? <span className="warn">{t('没翻出来：{why}', { why: selTr.error })}</span> : selTr.result}
          </div>
          <div className="ft">
            <span className="sp" />
            {selTr.result && (
              <button className="btn sec sm" onClick={() => (void navigator.clipboard.writeText(selTr.result!), p.say(t('已拷贝')))}>
                {t('拷贝译文')}
              </button>
            )}
            <button className="btn sec sm" onClick={() => setSelTr(null)}>
              {t('关闭')}
            </button>
          </div>
        </div>
      )}
      {note && (
        <div className="notepop" style={{ left: note.x, top: note.y }} data-testid="note-pop" onMouseDown={(e) => e.stopPropagation()}>
          {note.hl && <q>{note.hl.anchor.quote}</q>}
          <textarea
            autoFocus
            placeholder={t('写下你的想法…')}
            value={note.text}
            onChange={(e) => setNote({ ...note, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || !e.shiftKey) && !e.nativeEvent.isComposing) (e.preventDefault(), void saveNote())
              if (e.key === 'Escape') setNote(null)
            }}
          />
          <div className="ft">
            {note.hl && (
              <button
                className="btn ghost sm danger"
                onClick={() => {
                  const h = note.hl!
                  setNote(null)
                  void api.removeHighlight(h.id).then(() => (setHls((x) => x.filter((y) => y.id !== h.id)), bumpHls()))
                }}
              >
                {t('删除这条划线')}
              </button>
            )}
            <span className="sp" />
            <button className="btn sec sm" onClick={() => setNote(null)}>
              {t('取消')}
            </button>
            <button className="btn pri sm" data-testid="note-save" onClick={() => void saveNote()}>
              {note.hl ? t('已修改') : t('记下')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
})
