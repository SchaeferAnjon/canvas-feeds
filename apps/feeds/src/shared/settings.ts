/**
 * 画布订阅自己的设置怎么读：手改坏了、少了几项、旧版本存的都补成能用的（纯函数，主进程和单元测试用）。
 * 外观默认跟画布笔记（和画布今日一样）；不跟时用自己存的那份，规矩照画布笔记 shared/appearance.ts 的 normalizeSettings。
 */
import { normalizeSettings, type SkinInfo } from '../../../notes/src/shared/appearance'
import { normalizeEditionPrefs } from './edition'
import type { Appearance, FeedsSettings } from './types'

/** 存进画布笔记默认放哪：剪藏/（2026-11-25 任务书定） */
export const DEFAULT_FOLDER = '剪藏'

/** 多久抓一轮能选的（分钟）；核心最少 15 */
export const REFRESH_CHOICES = [15, 30, 60, 120, 360] as const

export function lookFromNotes(raw: unknown, user: readonly SkinInfo[] = []): Appearance {
  const a = normalizeSettings(raw, user).appearance
  return {
    followSystem: a.followSystem,
    day: a.day,
    night: a.night,
    skin: a.skin,
    frame: a.frame,
    winBg: a.winBg === 'custom' ? 'aurora' : a.winBg,
    wallMix: a.wallMix,
    wallMove: a.wallMove,
    wallSpeed: a.wallSpeed,
    glassLevel: a.glassLevel,
  }
}

const str = (x: unknown, d: string) => (typeof x === 'string' ? x : d)
const bool = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d)

/** 库内的文件夹路径：去掉两头的 /、不许 ..、不许绝对路径；坏的回默认 */
export function cleanFolder(x: unknown): string {
  if (typeof x !== 'string') return DEFAULT_FOLDER
  const p = x.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/')
  if (!p || p.split('/').some((s) => s === '..' || s === '.' || s.startsWith('.'))) return DEFAULT_FOLDER
  return p
}

export function normalizeFeedsSettings(raw: unknown, user: readonly SkinInfo[] = []): FeedsSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const ai = o.ai && typeof o.ai === 'object' && typeof (o.ai as { engine?: unknown }).engine === 'string' ? (o.ai as FeedsSettings['ai']) : null
  const byFeed: Record<string, string> = {}
  if (o.folderByFeed && typeof o.folderByFeed === 'object') for (const [k, v] of Object.entries(o.folderByFeed)) if (typeof v === 'string') byFeed[k] = cleanFolder(v)
  return {
    lang: o.lang === 'zh' || o.lang === 'en' ? o.lang : 'auto',
    vault: typeof o.vault === 'string' && o.vault.startsWith('/') ? o.vault : null,
    readOnOpen: bool(o.readOnOpen, true),
    readOnScroll: bool(o.readOnScroll, true),
    autoSummary: bool(o.autoSummary, false),
    noteAsks: bool(o.noteAsks, true),
    saveFolder: cleanFolder(str(o.saveFolder, DEFAULT_FOLDER)),
    recentFolders: Array.isArray(o.recentFolders) ? [...new Set(o.recentFolders.filter((x): x is string => typeof x === 'string').map(cleanFolder))].slice(0, 6) : [],
    folderByFeed: byFeed,
    ai: ai ? { engine: ai.engine, ...(typeof ai.model === 'string' ? { model: ai.model } : {}), ...(typeof ai.effort === 'string' ? { effort: ai.effort } : {}) } : null,
    followNotes: bool(o.followNotes, true),
    // 自己那份外观：照画布笔记的规矩补齐（主题名不认得回默认）
    appearance: lookFromNotes({ appearance: o.appearance }, user),
    left: bool(o.left, true),
    right: bool(o.right, false),
    startPage: o.startPage === 'list' ? 'list' : 'today',
    edition: normalizeEditionPrefs(o.edition),
    less: Array.isArray(o.less) ? [...new Set(o.less.filter((x): x is string => typeof x === 'string'))].slice(0, 200) : [],
    autoUpdate: bool(o.autoUpdate, true),
    updateCheckedAt: typeof o.updateCheckedAt === 'number' && o.updateCheckedAt > 0 ? o.updateCheckedAt : null,
  }
}

/** 存进一个文件夹以后：最近用过的排前面，这个源下次先选它 */
export function rememberFolder(s: FeedsSettings, feedId: string, folder: string): Pick<FeedsSettings, 'recentFolders' | 'folderByFeed'> {
  const f = cleanFolder(folder)
  return { recentFolders: [f, ...s.recentFolders.filter((x) => x !== f)].slice(0, 6), folderByFeed: { ...s.folderByFeed, [feedId]: f } }
}

/** 视频默认存到哪（设计页 135：存进去就是「剪藏/视频/<标题>.md」，和画布笔记看视频存的地方一样） */
export const VIDEO_FOLDER = '剪藏/视频'

/** 存这一篇时先选哪个文件夹：上次存这个源的地方；没有时视频进「剪藏/视频」，别的是默认 */
export const folderFor = (s: FeedsSettings, feedId: string, kind?: string) => s.folderByFeed[feedId] ?? (kind === 'video' ? VIDEO_FOLDER : s.saveFolder)

/** RSSHub 地址：只要 http(s)，去掉末尾的 /；空是没填 */
export function cleanRsshub(x: string): string | null {
  const v = x.trim().replace(/\/+$/, '')
  if (!v) return ''
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:' ? v : null
  } catch {
    return null
  }
}
