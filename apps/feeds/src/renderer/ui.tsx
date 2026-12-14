/** 小零件：图标、源的小图标、提示条、方角开关 */
import { familyIcon } from '@cn/family/icons'
import { useState } from 'react'
import { Codicon, type CodiconName } from '@cn/design'
import { Toast as SharedToast } from '@cn/design/toast'
import { EngineLogo } from '@cn/ai-chat/engine-logo'
import { useData } from './store'
import type { Feed } from '../shared/types'
import { t } from '../shared/i18n'

export function Ic({ n, s = 16 }: { n: CodiconName; s?: number }) {
  return <Codicon name={n} size={s} />
}

/** 冲着画布笔记去的按钮（保存到画布笔记、在画布笔记打开）的图标：画布笔记的彩色 App 图标（task-a7qv9，偏好「去画布笔记用彩色图标」，@cn/family 共用那一份） */
export function NotesIc({ s = 14 }: { s?: number }) {
  return <img className="app-ic" src={familyIcon('canvas-notes', s)} width={s} height={s} alt="" draggable={false} />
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
  /** 一颗动作（「在画布笔记打开」）；img：按钮上的图（画布笔记的彩色 App 图标） */
  act?: { label: string; run(): void; img?: string }
  undo?: () => void
  ms?: number
  /** 出错了：红色叉、读屏马上念（role=alert） */
  tone?: 'ok' | 'error'
}

/**
 * 提示（2026-12-10 偏好「提示弹在左栏底部」，task-ga8e5）：和画布笔记、画布今日、ParaRead 同一份（@cn/design/toast），
 * 弹在左栏最下面、往上叠；左栏收起时贴左图标栏右边、底栏上面。4.2 秒收起，鼠标停在上面不计时
 */
export function Toast({ toast, onDone }: { toast: ToastData | null; onDone(k: number): void }) {
  if (!toast) return null
  return (
    <SharedToast
      slot="feeds"
      testId="toast"
      className="toast"
      tone={toast.tone ?? 'ok'}
      text={toast.msg}
      nonce={toast.k}
      ms={toast.ms ?? 4200}
      // 收起的是哪一条（k）：到点收起和刚来的新一句撞在一起时，别把新的那句也清掉
      onClose={() => onDone(toast.k)}
      actions={[
        ...(toast.act ? [{ label: toast.act.label, run: toast.act.run, ...(toast.act.img ? { img: toast.act.img } : {}) }] : []),
        ...(toast.undo ? [{ label: t('撤销'), icon: 'discard' as const, attrs: { 'data-act': 'undo' }, run: toast.undo }] : []),
      ]}
    />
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
