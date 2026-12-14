/**
 * 交给 @cn/ai-chat 的宿主（README「宿主要交什么」）：文案走画布订阅的 t()，图标交 Codicons（和画布笔记一样），
 * 引擎列表、换家走主进程（main/ai.ts）；回答正文用下面的小 Markdown 画，「第 N 段」画成能点的小牌（点了阅读视图跳到那一段、闪一下）。
 * 画布订阅的 AI 只回答、不动手：没有全能模式、没有贴图存盘（贴的图只在这一问里，不存）。
 */
import { Fragment, type ReactNode } from 'react'
import { Codicon, codiconEl, type CodiconName } from '@cn/design'
import { setAiChatHost } from '@cn/ai-chat/context'
import type { ChatHost, UiHost } from '@cn/ai-chat/host'
import { setI18n } from '@cn/ai-engines/shared'
import { emphasisPair } from '@cn/format'
import { EN as NOTES_EN } from '../../../notes/src/shared/i18n/en'
import { translate } from '../../../notes/src/shared/i18n/core'
import { EN } from '../shared/en'
import { getLang, t } from '../shared/i18n'

/** 共用组件（@cn/ai-chat、@cn/ai-engines）里的字：画布订阅自己的英文表没有的，用画布笔记那张（同一批组件，画布笔记已经译过） */
const tShared = (key: string, p?: Record<string, string | number | boolean | null | undefined>) => (getLang() === 'en' && !(key in EN) ? translate('en', NOTES_EN, key, p) : t(key, p ? (Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== 'ctx' && v !== null && v !== undefined)) as Record<string, string | number>) : undefined))
import { api } from './api'
import { AiIc } from './ui'

/** 「第 3 段」「第 3、4 段」：点了跳过去 */
export const JUMP_EVENT = 'fe:jump-para'
export const jumpTo = (n: number) => window.dispatchEvent(new CustomEvent(JUMP_EVENT, { detail: n }))

const CITE = /第\s*(\d{1,3})\s*段/g

function inline(s: string, key: string): ReactNode[] {
  // 先认 **粗**、`代码`、[字](网址)，剩下的字里再认「第 N 段」
  const out: ReactNode[] = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
  let at = 0
  let m: RegExpExecArray | null
  let k = 0
  const plain = (x: string) => {
    let i = 0
    let c: RegExpExecArray | null
    CITE.lastIndex = 0
    while ((c = CITE.exec(x))) {
      if (c.index > i) out.push(x.slice(i, c.index))
      const n = Number(c[1])
      out.push(
        <button key={`${key}-c${k++}`} className="cite" data-para={n} onClick={() => jumpTo(n)}>
          {c[0]}
        </button>,
      )
      i = c.index + c[0].length
    }
    if (i < x.length) out.push(x.slice(i))
  }
  while ((m = re.exec(s))) {
    // 加粗两头的记号照画布笔记编辑器的规则认（@cn/format 的 emphasisPair：中文标点挨着 ** 也算，task-87ztb）；认不上的从下一个字再找
    if (m[1] && !emphasisPair(s, m.index, m.index + m[0].length, 2)) {
      re.lastIndex = m.index + 1
      continue
    }
    if (m.index > at) plain(s.slice(at, m.index))
    if (m[1]) out.push(<b key={`${key}-b${k++}`}>{m[1]}</b>)
    else if (m[2]) out.push(<code key={`${key}-k${k++}`}>{m[2]}</code>)
    else
      out.push(
        <a key={`${key}-a${k++}`} href={m[4]} onClick={(e) => (e.preventDefault(), void api.openExternal(m![4]!))}>
          {m[3]}
        </a>,
      )
    at = m.index + m[0].length
  }
  if (at < s.length) plain(s.slice(at))
  return out
}

/** 回答正文：段落、- 列表、1. 列表、# 小标题、```代码```；不认 HTML（原样当字） */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  let n = 0
  while (i < lines.length) {
    const l = lines[i]!
    if (!l.trim()) {
      i++
      continue
    }
    if (l.startsWith('```')) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i]!.startsWith('```')) body.push(lines[i++]!)
      i++
      blocks.push(<pre key={n++}>{body.join('\n')}</pre>)
      continue
    }
    const h = /^(#{1,4})\s+(.+)/.exec(l)
    if (h) {
      blocks.push(<h4 key={n++}>{inline(h[2]!, `h${n}`)}</h4>)
      i++
      continue
    }
    if (/^\s*([-*•])\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]\s+/.test(l)
      const items: string[] = []
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/).test(lines[i]!)) items.push(lines[i++]!.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))
      const lis = items.map((x, j) => <li key={j}>{inline(x, `l${n}-${j}`)}</li>)
      blocks.push(ordered ? <ol key={n++}>{lis}</ol> : <ul key={n++}>{lis}</ul>)
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|```|\s*([-*•]|\d+[.)])\s+)/.test(lines[i]!)) para.push(lines[i++]!)
    blocks.push(
      <p key={n++}>
        {para.map((x, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(x, `p${n}-${j}`)}
          </Fragment>
        ))}
      </p>,
    )
  }
  return <div className="md">{blocks}</div>
}

const ui: UiHost = {
  t: (key, p) => tShared(key, p),
  icon: (name, o = {}) => (name === 'ai' ? <AiIc s={o.size ?? 16} /> : <Codicon name={name as CodiconName} {...(o.size ? { size: o.size } : {})} {...(o.className ? { className: o.className } : {})} />),
  iconEl: (name, size) => codiconEl((name === 'ai' ? 'sparkle' : name) as CodiconName, size),
  isKey: (e, id) => (id === 'quote' ? (e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'l' : (e.metaKey || e.ctrlKey) && e.key === 'Enter'),
  keyLabel: (id) => (id === 'quote' ? '⇧⌘L' : '⌘↵'),
}

/** 贴进来的图：只在这一次界面里（画布订阅的 AI 第一批不看图，贴了也只是存个名字） */
const pasted = new Map<string, string>()

const chat: ChatHost = {
  aiEngines: () => api.aiEngines(),
  onAiPrefsChanged: (cb) => api.onAiChanged(cb),
  aiSetEngine: (id) => api.aiSetPick({ engine: id }),
  aiSetOmni: async () => undefined,
  aiPaste: async (bytes, mime) => {
    const name = `p${Date.now()}`
    pasted.set(name, URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })))
    return name
  },
  aiPickImages: async () => [],
  pastedUrl: (name) => pasted.get(name) ?? '',
  renderMarkdown: (text) => <Markdown text={text} />,
  plainAnswer: (text) => text,
  copy: (text) => navigator.clipboard.writeText(text),
  openAiSettings: () => window.dispatchEvent(new CustomEvent('fe:open-settings', { detail: 'ai' })),
  aiErrorView: (raw) => {
    const line = raw.trim().split('\n')[0] ?? ''
    return { code: 'other', title: line || t('没有回答'), acts: ['retry', 'switch'], raw: raw.includes('\n') ? raw : null }
  },
}

/** 启动时、换了界面语言时交一次 */
export function installHost() {
  setI18n({
    t: (key, p) => tShared(key, p),
    list: (items) => (getLang() === 'zh' ? items.join('、') : items.join(', ')),
  })
  setAiChatHost(ui, chat)
}
