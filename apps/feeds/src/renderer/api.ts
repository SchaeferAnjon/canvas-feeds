/** 主进程那头（main/index.ts registerIpc）带类型的一层 */
import type { ArticleQuery, ChangeEvent, FeedPatch, MarkScope, SubscribeInput } from '@cn/feeds'
import type { ChatAiState } from '@cn/ai-chat/host'
import type { ThemeFile } from '../../../notes/src/shared/vscode-theme'
import type { Edition } from '../shared/edition'
import type { Digest } from '../main/digest'
import type { SyncStatus } from '@cn/feeds'
import type { UpdateState } from '../shared/update'
import type {
  AppState,
  ArticleDetail,
  ArticleRow,
  ChatMsg,
  Counts,
  DiscoverResult,
  Feed,
  FeedsSettings,
  FetchStatus,
  Folder,
  Highlight,
  HighlightAnchor,
  OpmlImportResult,
  Readable,
  RefreshSummary,
  SaveChoice,
  SavePreview,
  SaveResult,
  SearchHit,
  Summary,
} from '../shared/types'

const inv = <T>(ch: string, ...a: unknown[]) => window.fe.invoke(ch, ...a) as Promise<T>

/** 交给 AI 的文章：标题、来源、正文一段一段（段号和阅读视图上的一样） */
export interface ArticleText {
  title: string
  site?: string
  byline?: string
  paras: string[]
}

export interface Opened {
  row: ArticleDetail
  readable: Readable
  highlights: Highlight[]
  summary: Summary | null
}

export const api = {
  state: () => inv<AppState>('fe:state'),
  feeds: () => inv<{ feeds: Feed[]; folders: Folder[] }>('fe:feeds'),
  counts: () => inv<Counts>('fe:counts'),
  list: (q: ArticleQuery) => inv<{ rows: ArticleRow[]; next?: string }>('fe:list', q),
  article: (id: string, full?: boolean) => inv<Opened | null>('fe:article', id, full),
  markRead: (ids: string[], read = true) => inv<void>('fe:markRead', ids, read),
  markAllRead: (scope: MarkScope) => inv<void>('fe:markAllRead', scope),
  star: (id: string, on: boolean) => inv<void>('fe:star', id, on),
  later: (id: string, on: boolean) => inv<string | null>('fe:later', id, on),
  pullLater: () => inv<number>('fe:pullLater'),
  search: (q: string) => inv<SearchHit[]>('fe:search', q),
  discover: (input: string) => inv<DiscoverResult>('fe:discover', input),
  subscribe: (input: SubscribeInput) => inv<Feed>('fe:subscribe', input),
  unsubscribe: (id: string) => inv<void>('fe:unsubscribe', id),
  updateFeed: (id: string, patch: FeedPatch) => inv<Feed>('fe:updateFeed', id, patch),
  addFolder: (name: string) => inv<Folder>('fe:addFolder', name),
  refresh: (ids?: string[]) => inv<RefreshSummary>('fe:refresh', ids),
  status: () => inv<FetchStatus>('fe:status'),
  importOpml: () => inv<OpmlImportResult | null>('fe:importOpml'),
  exportOpml: () => inv<string | null>('fe:exportOpml'),
  addHighlight: (articleId: string, anchor: HighlightAnchor, note?: string) => inv<{ h: Highlight; noted: string | null }>('fe:addHighlight', articleId, anchor, note),
  savedNote: (articleId: string) => inv<string | null>('fe:savedNote', articleId),
  updateHighlight: (id: string, note: string) => inv<Highlight>('fe:updateHighlight', id, note),
  removeHighlight: (id: string) => inv<void>('fe:removeHighlight', id),
  highlights: (articleId?: string) => inv<Highlight[]>('fe:highlights', articleId),
  vaultFolders: () => inv<string[]>('fe:vaultFolders'),
  previewSave: (id: string, c: SaveChoice) => inv<SavePreview>('fe:previewSave', id, c),
  save: (id: string, c: SaveChoice) => inv<SaveResult & { open: string; vault: string }>('fe:save', id, c),
  undoSave: (path: string, commit: string | null) => inv<void>('fe:undoSave', path, commit),
  openInNotes: (path: string) => inv<void>('fe:openInNotes', path),
  openExternal: (url: string) => inv<void>('fe:openExternal', url),
  setSettings: (p: Partial<FeedsSettings>) => inv<AppState>('fe:setSettings', p),
  setFetch: (p: { rsshubBase?: string; defaultIntervalMin?: number }) => inv<AppState>('fe:setFetch', p),
  chooseVault: () => inv<AppState | null>('fe:chooseVault'),
  followNotesVault: () => inv<AppState>('fe:followNotesVault'),
  themes: () => inv<ThemeFile[]>('fe:themes'),
  aiEngines: () => inv<ChatAiState>('fe:aiEngines'),
  aiSetPick: (p: FeedsSettings['ai']) => inv<void>('fe:aiSetPick', p),
  aiLabel: () => inv<{ engine: string; label: string }>('fe:aiLabel'),
  aiStop: (job: string) => inv<void>('fe:aiStop', job),
  summary: (job: string, id: string, a: ArticleText) => inv<Summary>('fe:summary', job, id, a),
  chat: (id: string) => inv<ChatMsg[]>('fe:chat', id),
  editions: (date: string) => inv<Edition[]>('fe:editions', date),
  digests: () => inv<Digest[]>('fe:digests'),
  makeDigest: (feedId?: string) => inv<Digest[]>('fe:makeDigest', feedId),
  digestRead: (id: string) => inv<void>('fe:digestRead', id),
  onDigests: (cb: () => void) => window.fe.on('fe:digests', cb),
  syncStatus: () => inv<SyncStatus>('fe:syncStatus'),
  syncNow: () => inv<SyncStatus>('fe:syncNow'),
  makeEdition: (job: string, slot?: string) => inv<Edition>('fe:makeEdition', job, slot),
  rows: (ids: string[]) => inv<ArticleRow[]>('fe:rows', ids),
  dislike: (id: string) => inv<AppState>('fe:dislike', id),
  less: (feedId: string, on: boolean) => inv<AppState>('fe:less', feedId, on),
  onEdition: (cb: (e: Edition) => void) => window.fe.on('fe:edition', (e) => cb(e as Edition)),
  translate: (job: string, id: string, paras: { n: number; text: string }[], target: 'zh' | 'en') => inv<Record<number, string>>('fe:translate', job, id, paras, target),
  translations: (id: string, target: 'zh' | 'en') => inv<Record<string, string>>('fe:translations', id, target),
  translateSel: (job: string, text: string, target: 'zh' | 'en') => inv<string>('fe:translateSel', job, text, target),
  chatClear: (id: string) => inv<void>('fe:chatClear', id),
  ask: (job: string, id: string, q: string, a: ArticleText, quote?: string) => inv<ChatMsg[]>('fe:ask', job, id, q, a, quote),
  onChanged: (cb: (e: ChangeEvent) => void) => window.fe.on('fe:changed', (e) => cb(e as ChangeEvent)),
  onAiStream: (cb: (e: { job: string; delta: string; text: string }) => void) => window.fe.on('fe:aiStream', (e) => cb(e as { job: string; delta: string; text: string })),
  onAiChanged: (cb: () => void) => window.fe.on('fe:aiChanged', cb),
  onOpenItem: (cb: (id: string) => void) => window.fe.on('fe:openItem', (id) => cb(id as string)),
  // 检查更新（发布包才查；开发版、测试是 off）
  updateStatus: () => inv<UpdateState>('fe:updateStatus'),
  checkUpdate: () => inv<{ ok: boolean; state: UpdateState }>('fe:checkUpdate'),
  installUpdate: () => inv<boolean>('fe:installUpdate'),
  openRelease: () => inv<void>('fe:openRelease'),
  onUpdate: (cb: (s: UpdateState) => void) => window.fe.on('fe:update', (s) => cb(s as UpdateState)),
}

/** 主进程报的错去掉 Electron 加的那截 */
export const errText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
