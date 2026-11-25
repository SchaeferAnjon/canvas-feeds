/**
 * 界面和主进程之间传的东西。订阅源、文章、划线、计数、抓取状态直接用核心包 @cn/feeds 的类型（纯数据，经 IPC 原样传）；
 * 这里只放软件自己的：设置、库、外观、AI 摘要、AI 对话。
 */
import type { ArticleRow, Feed, FeedKind, Folder, ViewId } from '@cn/feeds'
import type { Appearance as NotesAppearance } from '../../../notes/src/shared/appearance'
import type { EditionPrefs } from './edition'

export type { ArticleDetail, ArticleRow, Counts, DiscoverResult, Feed, FeedCandidate, FeedKind, FetchStatus, Folder, Highlight, HighlightAnchor, OpmlImportResult, Readable, RefreshSummary, SavePreview, SaveResult, SearchHit, ViewId } from '@cn/feeds'

export const KINDS: readonly FeedKind[] = ['article', 'social', 'picture', 'video', 'audio']
/** 左图标栏的格子，从上往下（一道横线隔开前六个和后三个） */
export const VIEWS: readonly ViewId[] = ['all', 'article', 'social', 'picture', 'video', 'audio', 'later', 'starred', 'highlights']

export type Lang = 'zh' | 'en'

/** 外观和画布笔记、画布今日同一套（主题、A / B 风格、窗口背景、主题渐变、面板透明度）；画布订阅不能从电脑选窗口背景图 */
export type Appearance = Pick<NotesAppearance, 'followSystem' | 'day' | 'night' | 'skin' | 'frame' | 'winBg' | 'wallMix' | 'wallMove' | 'wallSpeed' | 'glassLevel'>

/** 画布订阅自己的设置（userData/settings.json）；RSSHub 地址、多久抓一次存在核心那边（核心的 getSettings），界面一起改 */
export interface FeedsSettings {
  /** 界面语言；auto 跟系统 */
  lang: 'auto' | Lang
  /** 画布笔记的库：null 是跟画布笔记上次打开的那个 */
  vault: string | null
  /** 点开算读 */
  readOnOpen: boolean
  /** 列表里滚出上沿的算读 */
  readOnScroll: boolean
  /** 打开文章时自动生成 AI 摘要（默认关：点了才生成） */
  autoSummary: boolean
  /** 问答记进这篇的笔记（右栏 AI 输入框下面的开关，同画布笔记读网页时默认开）：存进画布笔记过的那篇每答一条接一条；存的时候带上已有的问答 */
  noteAsks: boolean
  /** 存进画布笔记默认放哪（库内路径） */
  saveFolder: string
  /** 最近存进的几个文件夹（存的时候列在前面） */
  recentFolders: string[]
  /** 每个源上次存到哪（下次存这个源的文章先选它） */
  folderByFeed: Record<string, string>
  /** AI 用哪一家：null 是跟画布笔记设置里「AI 对话」那一行 */
  ai: { engine: string; model?: string; effort?: string } | null
  /** 外观跟画布笔记 */
  followNotes: boolean
  appearance: Appearance
  left: boolean
  right: boolean
  /** 打开时先看哪一页：今日一版（默认，设计页 135「B 的今日一版做成 A 的首页」）或者文章列表 */
  startPage: 'today' | 'list'
  /** 今日一版怎么编（设置 › 今日一版） */
  edition: EditionPrefs
  /** 分拣台按了「这个源少给我」的源（排在后面、今日一版少选） */
  less: string[]
  /** 自动检查更新（设置 › 一般 › 关于；只有发布包会查） */
  autoUpdate: boolean
  /** 上次查到「已是最新」的时间（重开软件后也显示） */
  updateCheckedAt: number | null
}

/** 画布笔记的库：在哪、从哪来的、是不是 Git 仓库 */
export interface VaultInfo {
  path: string | null
  from: 'notes' | 'chosen' | 'none'
  git: boolean
  /** 画布笔记现在用的库 */
  notesVault: string | null
}

export interface AppState {
  settings: FeedsSettings
  /** 核心那边的：RSSHub 地址、新订的源多久抓一次 */
  fetch: { rsshubBase: string; defaultIntervalMin: number }
  vault: VaultInfo
  /** 现在用的外观（跟画布笔记时是画布笔记的） */
  look: Appearance
  lang: Lang
  e2e: boolean
  version: string
}

/** 一篇的 AI 摘要（存在 userData，不进库；存进画布笔记时写成 AI 总结块） */
export interface Summary {
  points: string[]
  by: string
  engine: string
  at: number
}

/** 右栏 AI 对话一条（一篇文章一段对话） */
export interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  by?: string
  engine?: string
  error?: string
  /** 选中一段问的：那一段 */
  quote?: string
  /** 这条回答记进了画布笔记的哪一篇（库内路径） */
  noted?: string
}

/** 界面要的一屏数据 */
export interface Snapshot {
  feeds: Feed[]
  folders: Folder[]
  rows: ArticleRow[]
}

/** 存进画布笔记的选项（对话框里勾的） */
export interface SaveChoice {
  folder: string
  full: boolean
  summary: boolean
  highlights: boolean
}

