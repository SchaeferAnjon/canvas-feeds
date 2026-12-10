/**
 * 检查更新的文案（设置 › 一般 › 关于的状态行、底栏最右端），照画布今日 shared/update.ts，中英文两套（字在 en.ts）。
 * 状态由主进程的 Updater（和画布笔记、画布今日同一个类，apps/notes/src/main/updater.ts）推过来。
 */
import type { UpdateState } from '../../../notes/src/shared/api'
import { BRAND } from './brand'
import { tr } from './i18n'
import type { Lang } from './types'

export type { UpdateState }

/** 一版在 GitHub 上的发布页 */
export const releaseUrl = (version: string) => `https://github.com/${BRAND.repo}/releases/tag/v${version}`

export interface UpdateError {
  text: string
  /** 找到了新版本却装不上（签名不对、只读位置、安装包下载不到）：底栏出「更新没装上」 */
  blocking: boolean
  /** 不算真的出错（GitHub 上还没有能自动更新的版本） */
  soft?: boolean
}

/** electron-updater / Squirrel 的原文报错换成看得懂的话；认不出的给原文第一行（最多 80 字） */
export function updateError(msg: string, version: string, lang: Lang): UpdateError {
  if (/code signature|code requirement|did not pass validation|designated requirement/i.test(msg)) return { text: tr(lang, '新版本的签名与当前版本不一致，未安装；请从 GitHub 发布页重新下载安装'), blocking: true }
  if (/read-only|EROFS/i.test(msg)) return { text: tr(lang, '画布订阅位于只读位置（如直接从安装盘打开），无法安装新版本；请移到「应用程序」后再打开'), blocking: true }
  const dl = /Cannot download "[^"]*", status (\d+)/.exec(msg)
  if (dl) return { text: tr(lang, '无法下载新版本 {v} 的安装包（{code}），请稍后重试', { v: version, code: dl[1]! }), blocking: true }
  if (/Cannot find channel/i.test(msg)) return { text: tr(lang, 'GitHub 上尚无可自动更新的新版本'), blocking: false, soft: true }
  if (/403/.test(msg) && /rate limit/i.test(msg)) return { text: tr(lang, 'GitHub 暂时限制检查（检查过于频繁），一小时后自动重试'), blocking: false }
  if (/net::|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|getaddrinfo|socket hang up/i.test(msg)) return { text: tr(lang, '无法连接 GitHub，请检查网络；稍后自动重试'), blocking: false }
  if (/ENOSPC/.test(msg)) return { text: tr(lang, '磁盘空间不足，新版本未下载完成；请释放空间后重试'), blocking: false }
  const first = msg.split('\n')[0]!.trim()
  return { text: first.length > 80 ? first.slice(0, 80) + '…' : first, blocking: false }
}

const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** 查过的时间：今天 18:02 / 昨天 21:05 / 11月12日 09:30（英文 today 18:02 / yesterday 21:05 / Nov 12 09:30） */
export function checkedLabel(ms: number, lang: Lang, now = Date.now()): string {
  const d = new Date(ms)
  const n = new Date(now)
  if (sameDay(d, n)) return tr(lang, '今天 {hm}', { hm: hm(d) })
  if (sameDay(d, new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1))) return tr(lang, '昨天 {hm}', { hm: hm(d) })
  const md = lang === 'en' ? d.toLocaleDateString('en', { month: 'short', day: 'numeric' }) : `${d.getMonth() + 1}月${d.getDate()}日`
  return `${md} ${hm(d)}`
}

/** 设置页的状态行 */
export function updateLine(s: UpdateState, autoOn: boolean, lang: Lang, now = Date.now()): string {
  switch (s.phase) {
    case 'off':
      return tr(lang, '开发版，不自动更新')
    case 'checking':
      return tr(lang, '正在 GitHub 上检查新版本…')
    case 'downloading':
      return tr(lang, '正在下载新版本 {v} · {p}%', { v: s.version, p: s.percent })
    case 'ready':
      return tr(lang, '新版本 {v} 已下载', { v: s.version })
    case 'latest':
      return tr(lang, '已是最新 · 上次检查 {when}', { when: checkedLabel(s.checkedAt, lang, now) })
    case 'error': {
      const e = updateError(s.error, s.version, lang)
      return e.blocking ? tr(lang, '安装失败：{e}', { e: e.text }) : tr(lang, '检查失败：{e}', { e: e.text })
    }
    default:
      if (!autoOn) return tr(lang, '自动检查已关闭')
      return s.checkedAt ? tr(lang, '上次检查：{when}，已是最新', { when: checkedLabel(s.checkedAt, lang, now) }) : tr(lang, '尚未检查；打开 30 秒后自动检查一次')
  }
}

/** 底栏要不要出一项：下好了，或者找到了新版却装不上 */
export function barKind(s: UpdateState | null, lang: Lang): 'ready' | 'failed' | null {
  if (!s) return null
  if (s.phase === 'ready') return 'ready'
  if (s.phase === 'error' && updateError(s.error, s.version, lang).blocking) return 'failed'
  return null
}
