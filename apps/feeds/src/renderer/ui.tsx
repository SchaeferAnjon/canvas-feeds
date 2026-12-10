/** 小零件：图标、源的小图标、提示条、方角开关 */
import { useEffect, useState } from 'react'
import { Codicon, type CodiconName } from '@cn/design'
import { UndoButton } from '@cn/ai-chat/answer-bar'
import { EngineLogo } from '@cn/ai-chat/engine-logo'
import { useData } from './store'
import type { Feed } from '../shared/types'
import { t } from '../shared/i18n'

export function Ic({ n, s = 16 }: { n: CodiconName; s?: number }) {
  return <Codicon name={n} size={s} />
}

/** 交给 AI 的地方画正在用的那一家的标志（DESIGN.md「AI 图标用引擎标志」），格子 s、标志画 87.5% */
export function AiIc({ s = 14 }: { s?: number }) {
  const ai = useData().ai
  return <EngineLogo id={ai?.engine ?? 'claude'} size={s} className="ai-ic" />
}

const KIND_ICON = { article: 'rss', social: 'comment-discussion', picture: 'file-media', video: 'device-camera-video', audio: 'radio-tower' } as const

/** 源的小图标：有网站图标用它；没有（或加载失败）画这一类的 Codicon，不画首字母块（DESIGN.md「不用首字母图标」） */
export function FeedIcon({ feed, s = 16 }: { feed: Pick<Feed, 'title' | 'iconUrl' | 'kind'> | undefined; s?: number }) {
  const [bad, setBad] = useState(false)
  if (feed?.iconUrl && !bad) return <img className="fico" src={feed.iconUrl} width={s} height={s} alt="" onError={() => setBad(true)} />
  return (
    <span className="fico ki" style={{ width: s, height: s }} aria-hidden>
      <Codicon name={KIND_ICON[feed?.kind ?? 'article']} size={Math.min(14, s)} />
    </span>
  )
}

export interface ToastData {
  k: number
  msg: string
  /** 一颗动作（「在画布笔记打开」） */
  act?: { label: string; run(): void }
  undo?: () => void
  ms?: number
}

export function Toast({ toast, onDone }: { toast: ToastData | null; onDone(): void }) {
  useEffect(() => {
    if (!toast) return
    const h = setTimeout(onDone, toast.ms ?? 4200)
    return () => clearTimeout(h)
  }, [toast, onDone])
  if (!toast) return null
  return (
    <div className="toast" role="status" key={toast.k}>
      <Ic n="check" s={14} />
      <span className="msg">{toast.msg}</span>
      {toast.act && (
        <button className="lnk" onClick={() => (toast.act!.run(), onDone())}>
          {toast.act.label}
        </button>
      )}
      {toast.undo && <UndoButton label={t('撤销')} onClick={() => (toast.undo!(), onDone())} />}
    </div>
  )
}

/** 方角开关（和画布笔记设置一样的 Toggle 在设置里；这里是对话框里那几颗勾） */
export function Check({ on, label, onChange, testId }: { on: boolean; label: string; onChange(v: boolean): void; testId?: string }) {
  return (
    <label className={'ck' + (on ? ' on' : '')} data-testid={testId}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i>{on && <Ic n="check" s={11} />}</i>
      {label}
    </label>
  )
}
