/**
 * 右栏：三个标签。
 * - AI：和画布笔记同一个对话框（@cn/ai-chat：你问的那句、回答头、回答下面那排、输入框底行谁来答 · 模型 · effort），一篇文章一段对话；
 *   头上写「看得到」这篇文章、几处划线；回答里的「第 N 段」点了跳过去。
 * - 划线：这篇的划线和想法，点一条跳到正文那一处；「连同划线存进画布笔记」。
 * - 原网页：<webview> 开原文（内置的 Chromium，登录态和画布笔记的内置浏览器分开），能刷新、在浏览器里打开；网页里点的链接交给系统浏览器，这一格留在原文。
 */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { QueuedAsks } from '@cn/ai-chat/queued'
import { AiInput, useComposer, useConvPick } from '@cn/ai-chat/composer'
import type { Material } from '@cn/ai-chat/materials'
import { AnswerTurn, UserTurn } from '@cn/ai-chat/turns'
import { AnswerBar } from '@cn/ai-chat/answer-bar'
import { AiError } from '@cn/ai-chat/ai-error'
import { EngineLogo } from '@cn/ai-chat/engine-logo'
import { NewBelow, useFollow } from '@cn/ai-chat/follow'
import type { ChatPick } from '@cn/ai-chat/host'
import { t, T } from '../shared/i18n'
import type { ArticleRow, ChatMsg, Feed, Highlight } from '../shared/types'
import { hostOf } from '../shared/views'
import { api, errText } from './api'
import type { ReaderHandle } from './Reader'
import { saveSettings, useData } from './store'
import { AiIc, Ic, NotesIc } from './ui'

export type RightTab = 'ai' | 'hls' | 'web'

export function Right(p: {
  tab: RightTab
  onTab(t: RightTab): void
  row: ArticleRow | null
  feed: Feed | undefined
  onClose(): void
  reader: RefObject<ReaderHandle | null>
  ask: { q: string; quote?: string; seq: number } | null
  onSave(): void
  say(msg: string, more?: { tone?: 'error' }): void
}) {
  const tabs: [RightTab, 'sparkle' | 'quote' | 'globe', string][] = [
    ['ai', 'sparkle', t('AI')],
    ['hls', 'quote', t('划线')],
    ['web', 'globe', t('原网页')],
  ]
  return (
    <aside className="right" data-part="右栏：AI、划线、原网页">
      <div className="tabs">
        {tabs.map(([k, ic, name]) => (
          <button key={k} className={'tab' + (p.tab === k ? ' on' : '')} data-rtab={k} onClick={() => p.onTab(k)}>
            {k === 'ai' ? <AiIc s={14} /> : <Ic n={ic} s={14} />}
            {name}
          </button>
        ))}
        <span className="acts">
          <button className="ib" aria-label={t('隐藏右栏')} data-tip={t('隐藏右栏 ⌥⌘\\')} onClick={p.onClose}>
            <Ic n="close" s={14} />
          </button>
        </span>
      </div>
      <div className="rbody">
        {p.tab === 'ai' && <AiTab row={p.row} reader={p.reader} ask={p.ask} say={p.say} />}
        {p.tab === 'hls' && <HlTab row={p.row} reader={p.reader} onSave={p.onSave} />}
        {p.tab === 'web' && <WebTab row={p.row} />}
      </div>
    </aside>
  )
}

const PRESETS = [T('这篇的核心论点是什么'), T('作者说得对吗，有反例吗'), T('用三句话讲给没读过的人')]

function AiTab({ row, reader, ask, say }: { row: ArticleRow | null; reader: RefObject<ReaderHandle | null>; ask: { q: string; quote?: string; seq: number } | null; say(m: string, more?: { tone?: 'error' }): void }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [live, setLive] = useState<{ job: string; text: string; q: string; quote?: string } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const fol = useFollow(listRef)
  const c = useComposer(say)
  const cp = useConvPick<ChatPick>(undefined, (pk) => void api.aiSetPick(pk), say)
  const id = row?.id ?? null
  const { hls: hlVersion, state } = useData()
  const noteOn = state!.settings.noteAsks
  const [hlCount, setHlCount] = useState(0)
  /** 这篇存进画布笔记过的那一篇（问答记进它）；没存过是 null */
  const [noted, setNoted] = useState<string | null>(null)
  useEffect(() => {
    setNoted(null)
    if (!id) return
    const load = () => void api.savedNote(id).then(setNoted)
    load()
    window.addEventListener('fe:saved', load)
    return () => window.removeEventListener('fe:saved', load)
  }, [id])

  useEffect(() => {
    setMsgs([])
    setLive(null)
    if (!id) return
    void api.chat(id).then(setMsgs)
  }, [id])
  useEffect(() => {
    if (!id) return setHlCount(0)
    void api.highlights(id).then((x) => setHlCount(x.length))
  }, [id, hlVersion])
  useLayoutEffect(() => fol.stick(), [msgs, live])

  const send = async (q0: string, quote?: string) => {
    const a = reader.current?.text()
    if (!id || !a || live) return
    const q = q0.trim() || (quote ? t('这段是什么意思？') : '')
    if (!q) return
    const job = `ask-${Date.now()}`
    setLive({ job, text: '', q, ...(quote ? { quote } : {}) })
    fol.follow()
    const off = api.onAiStream((e) => e.job === job && setLive((l) => (l && l.job === job ? { ...l, text: e.text } : l)))
    try {
      setMsgs(await api.ask(job, id, q, a, quote))
    } catch (e) {
      say(errText(e), { tone: 'error' })
    } finally {
      off()
      setLive(null)
    }
  }

  /**
   * AI 在答时又发的（task-irkps）：问这篇是一次答完、没有步骤，插不进去，只能排队：问框顶上写「↵ 排队」，这一问答完依次问；撤销、停止退回问框
   */
  const [queued, setQueued] = useState<{ text: string; mats: Material[] }[]>([])
  const sendBox = () => {
    const mats = c.plain()
    const quote = mats.flatMap((m) => (m.kind === 'quote' ? [m.text] : [])).join('\n\n') || undefined
    const text = c.text.replace(/[①-⑳]/g, '').trim()
    if (!text && !quote) return
    if (live) {
      setQueued((q) => [...q, { text: c.text, mats }])
      c.clear()
      return
    }
    c.clear()
    void send(text, quote)
  }
  useEffect(() => {
    if (live || !queued.length) return
    const [a, ...rest] = queued
    setQueued(rest)
    const quote = a!.mats.flatMap((m) => (m.kind === 'quote' ? [m.text] : [])).join('\n\n') || undefined
    void send(a!.text.replace(/[①-⑳]/g, '').trim(), quote)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!live, queued.length])
  /** 撤销、停止：退回问框（打着的字接在后面） */
  const giveBack = (items: { text: string; mats: Material[] }[]) => {
    if (!items.length) return
    const text = items.map((a) => a.text).join('\n\n')
    c.restore(c.text.trim() ? `${text}\n\n${c.text}` : text, [...items.flatMap((a) => a.mats), ...c.plain()])
  }

  // 阅读视图里「问这篇」「问 AI」（选中一段）：带着那段进输入框；有问题直接问
  const lastAsk = useRef(0)
  useEffect(() => {
    if (!ask || ask.seq === lastAsk.current) return
    lastAsk.current = ask.seq
    if (ask.q) return void send(ask.q, ask.quote)
    if (ask.quote) c.add({ kind: 'quote', text: ask.quote, src: t('这篇文章') })
    setTimeout(() => c.ta.current?.focus(), 30)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.seq])

  if (!row) return <div className="r-empty t3">{t('先在中间选一篇文章，再问 AI')}</div>
  const lastAns = msgs.map((m) => m.role).lastIndexOf('assistant')
  return (
    <div className="chat reading-ai ai" data-testid="ai-panel">
      <div className="sees" data-testid="ai-sees">
        <span className="t3">{t('可读取')}</span>
        <span className="pill acc">
          <Ic n="note" s={11} />
          {t('这篇文章')}
        </span>
        {hlCount > 0 && <span className="pill">{t('{n} 处划线', { n: hlCount })}</span>}
        {noteOn && noted && (
          <span className="pill acc noting" data-testid="noting">
            <i />
            {t('正在记进《{name}》', { name: noted.split('/').pop()!.replace(/\.md$/, '') })}
          </span>
        )}
        <span className="sp" />
        {msgs.length > 0 && (
          <button className="ib" data-tip={t('清空这段对话')} aria-label={t('清空这段对话')} onClick={() => void api.chatClear(row.id).then(() => setMsgs([]))}>
            <Ic n="discard" s={13} />
          </button>
        )}
      </div>
      <div className="msgs-box">
        <div className="msgs" ref={listRef}>
          {!msgs.length && !live && (
            <div className="greet">
              <div className="gt">{t('读《{title}》时想问什么？', { title: row.title.length > 24 ? row.title.slice(0, 24) + '…' : row.title })}</div>
              <div className="gs">{t('在正文里选一段点「问 AI」，或者直接问')}</div>
              <div className="chips">
                {PRESETS.map((q) => (
                  <button key={q} onClick={() => void send(t(q))}>
                    {t(q)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, i) =>
            m.role === 'user' ? (
              <UserTurn key={m.id} text={m.text} {...(m.quote ? { quote: m.quote.length > 160 ? m.quote.slice(0, 160) + '…' : m.quote } : {})} tocLabel={m.text} />
            ) : (
              <AnswerTurn key={m.id} msg={i} src={t('AI 的回答')} testId="fe-answer" head={m.by ? { by: m.by } : null} logo={<EngineLogo id={m.engine ?? 'claude'} size={12} className="by-logo" />} {...(m.text ? { text: m.text } : {})} conv={`feeds:${row.id}`}>
                {m.error && <AiError raw={m.error} engine={{ id: m.engine ?? 'claude', ...(m.by ? { label: m.by } : {}) }} {...(i === lastAns && !live ? { onRetry: () => void send(msgs[i - 1]?.text ?? '', msgs[i - 1]?.quote) } : {})} />}
                {m.noted && (
                  <div className="noted t3" data-testid="fe-noted">
                    <Ic n="note" s={12} />
                    {t('已记进「{path}」', { path: m.noted })}
                  </div>
                )}
                {!m.error && m.text && (
                  <AnswerBar
                    acts={[{ id: 'copy', icon: 'copy', label: t('拷贝'), flash: { icon: 'check', label: t('已拷贝') }, onClick: () => void navigator.clipboard.writeText(m.text) }]}
                    replies={i === lastAns && !live ? [{ id: 'more', label: t('再讲细一点'), onClick: () => void send(t('再讲细一点')) }] : []}
                    on={i === lastAns}
                    text={{ more: t('更多'), moreReplies: t('快捷回复') }}
                    testId="fe-answer-bar"
                  />
                )}
              </AnswerTurn>
            ),
          )}
          {live && (
            <>
              <UserTurn text={live.q} {...(live.quote ? { quote: live.quote.slice(0, 160) } : {})} tocLabel={live.q} />
              <AnswerTurn msg={msgs.length + 1} src={t('AI 的回答')} testId="fe-answer-live" head={{ by: cp.label }} logo={<EngineLogo id={cp.pick.engine} size={12} className="by-logo" />} thinking={live.text ? null : t('正在想…')} {...(live.text ? { text: live.text } : {})} conv={`feeds:${row.id}`} />
            </>
          )}
        </div>
        <NewBelow f={fol} />
      </div>
      <div className="ai-input-wrap">
        <AiInput
          c={c}
          placeholder={t('问这篇文章…')}
          hint={t('↵ 发送 · ⇧↵ 换行')}
          picks={cp.picks}
          running={!!live}
          sendDisabled={!c.text.trim() && !c.mats.length}
          onSend={sendBox}
          onStop={() => {
            if (!live) return
            giveBack(queued)
            setQueued([])
            void api.aiStop(live.job)
          }}
          queue={{ onQueue: sendBox, queueOnly: true }}
          above={<QueuedAsks items={queued.map((a) => ({ text: a.text }))} onCancel={(i) => (giveBack([queued[i]!]), setQueued((q) => q.filter((_, j) => j !== i)))} testid="fe-queued" />}
          onNotice={say}
          list={listRef}
          below={
            <div className="ai-sws ai-omni fe-note-sw">
              <button
                className="om"
                role="switch"
                aria-checked={noteOn}
                aria-label={t('问答记进这篇的笔记')}
                data-testid="note-asks"
                data-tip={noted ? t('答一条记一条，记进画布笔记里的「{path}」', { path: noted }) : t('此文章保存到画布笔记时，一并写入已有问答；保存后每条新问答自动写入')}
                data-side="above-start"
                onClick={() => void saveSettings({ noteAsks: !noteOn })}
              >
                <span className="sw" aria-hidden="true" />
                <span className="nm">{t('记笔记')}</span>
                <span className={'say' + (noted ? '' : ' t3')}>{noted ? `·《${noted.split('/').pop()!.replace(/\.md$/, '')}》` : t('· 保存到画布笔记后才记录')}</span>
              </button>
            </div>
          }
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' && !e.shiftKey && !e.metaKey) {
              e.preventDefault()
              sendBox()
            }
          }}
        />
      </div>
    </div>
  )
}

function HlTab({ row, reader, onSave }: { row: ArticleRow | null; reader: RefObject<ReaderHandle | null>; onSave(): void }) {
  const [hls, setHls] = useState<Highlight[]>([])
  const { hls: v } = useData()
  useEffect(() => {
    if (!row) return setHls([])
    void api.highlights(row.id).then(setHls)
  }, [row, v, row?.highlightCount])
  if (!row) return <div className="r-empty t3">{t('先在中间选一篇文章')}</div>
  const jump = (h: Highlight) => {
    const m = document.querySelector<HTMLElement>(`.reader mark.hl[data-hl="${CSS.escape(h.id)}"]`)
    const n = m?.closest<HTMLElement>('[data-para]')?.dataset.para
    if (n) reader.current?.jump(Number(n))
  }
  return (
    <div className="rp-body" data-testid="hl-panel">
      <div className="t3 sm hl-head">{t('《{title}》 · {n} 处划线', { title: row.title.length > 22 ? row.title.slice(0, 22) + '…' : row.title, n: hls.length })}</div>
      {hls.length ? (
        hls.map((h) => (
          <button key={h.id} className="hlcard" onClick={() => jump(h)}>
            <q>{h.anchor.quote}</q>
            {h.note && (
              <div className="th">
                <Ic n="edit" s={12} />
                {h.note}
              </div>
            )}
          </button>
        ))
      ) : (
        <div className="r-empty t3">{t('在文章里选中一段，点「划线」')}</div>
      )}
      <div className="hl-ft">
        <button className="btn pri sm" onClick={onSave}>
          <NotesIc />
          {hls.length ? t('连同划线保存到画布笔记') : t('保存到画布笔记')}
        </button>
      </div>
    </div>
  )
}

function WebTab({ row }: { row: ArticleRow | null }) {
  const view = useRef<HTMLElement & { reload?: () => void; getURL?: () => string }>(null)
  const [url, setUrl] = useState(row?.url ?? '')
  useEffect(() => setUrl(row?.url ?? ''), [row?.url])
  useEffect(() => {
    const w = view.current
    if (!w) return
    const nav = (e: Event) => setUrl((e as Event & { url: string }).url)
    w.addEventListener('did-navigate', nav)
    w.addEventListener('did-navigate-in-page', nav)
    return () => {
      w.removeEventListener('did-navigate', nav)
      w.removeEventListener('did-navigate-in-page', nav)
    }
  }, [row?.url])
  if (!row?.url) return <div className="r-empty t3">{row ? t('这篇没有原网页地址') : t('先在中间选一篇文章')}</div>
  return (
    <div className="web" data-testid="web-panel">
      <div className="addr">
        <Ic n="lock" s={12} />
        <span className="host">{hostOf(url)}</span>
        <span className="path t3">{url.replace(/^https?:\/\/[^/]+/, '')}</span>
        <span className="sp" />
        <button className="ib" data-tip={t('刷新')} aria-label={t('刷新')} onClick={() => view.current?.reload?.()}>
          <Ic n="refresh" s={13} />
        </button>
        <button className="ib" data-tip={t('在浏览器中打开')} aria-label={t('在浏览器中打开')} data-testid="web-external" onClick={() => void api.openExternal(url)}>
          <Ic n="link-external" s={13} />
        </button>
      </div>
      {/* allowpopups：新窗口打开的链接才会交到主进程，由它转给系统浏览器（不开就被直接拦掉，点了没反应） */}
      {/* @ts-expect-error webview 是 Electron 的标签，React 不认 */}
      <webview ref={view} key={row.url} src={row.url} partition="persist:feeds-web" allowpopups="true" class="wv" />
    </div>
  )
}
