/**
 * 画布订阅的主进程：开窗口、开核心（@cn/feeds）、把核心的事经 IPC 交给界面；AI 摘要和问这篇（main/ai.ts）；
 * 存进画布笔记（核心写成画布笔记的剪藏格式、一次提交）、撤回、在画布笔记里打开；设置。
 */
import { app, autoUpdater as nativeUpdater, BrowserWindow, dialog, ipcMain, nativeTheme, session, shell, systemPreferences, type WebContents } from 'electron'
import { readFileSync, renameSync, mkdirSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import * as git from '@cn/git'
import { RECYCLE_DIR, setLockDir } from '@cn/atomic'
import { capQuitWait, disableSlowFeatures, flushSessions, skipWindowRestore } from '@cn/quit-fast'
import type { ArticleQuery, ArticleRow, FeedPatch, FeedsCore, HighlightAnchor, MarkScope, SaveOptions, SubscribeInput } from '@cn/feeds'
import { itemIdOf } from '@cn/feeds'
import { type NoteAsk, renderAsk, webSrc } from '@cn/format'
import { activeSkin, skinOf } from '../../../notes/src/shared/appearance'
import { ThemeStore } from '../../../notes/src/main/themes'
import { themeInfo } from '../../../notes/src/shared/vscode-theme'
import PKG from '../../package.json'
import { BRAND } from '../shared/brand'
import { cleanFolder, cleanRsshub, rememberFolder } from '../shared/settings'
import type { AppState, ChatMsg, FeedsSettings, Lang, SaveChoice, Summary } from '../shared/types'
import { type ArticleText, CHAT_SYSTEM, chatPrompt, FeedsAi, langWord, parsePoints, parseTranslated, SUMMARY_SYSTEM, summaryPrompt, TRANSLATE_SEL_SYSTEM, TRANSLATE_SYSTEM, translatePrompt } from './ai'
import { openCore } from './core'
import { LaterTasks } from './later'
import { Editions, makeEdition } from './edition'
import { buildDigests, type Digest, Digests } from './digest'
import { writeWidget } from './widget'
import { currentSlot, dayOf, type Edition } from '../shared/edition'
import { LocalStore } from './local'
import { effectiveLook, notesDataDir, SettingsFile, vaultInfo } from './settings'
import { E2E, guardScreen } from './test-mode'
import { registerFamily } from '../../../notes/src/main/family'
import { Updater } from '../../../notes/src/main/updater'
import { releaseUrl } from '../shared/update'

app.setPath('userData', process.env.FE_USER_DATA || join(app.getPath('appData'), BRAND.userDataDir))
app.setName(BRAND.name)
guardScreen()
// 隐藏窗口的网页不降优先级（要在 app ready 之前）：Electron 45 起从没显示过的窗口，渲染进程一开始就按「在后台」降优先级，机器一忙就一直停在加载中。
// 测试模式窗口从不显示；正式用时主窗口显示前也是隐藏的。scripts/test/renderer-backgrounding.test.ts 守着
app.commandLine.appendSwitch('disable-renderer-backgrounding')
// 退出要快（packages/quit-fast，和画布笔记、画布今日一样）：退出时会在后台优先级的线程上写盘的 Chromium 功能不开（盘忙时写不完，退出就一直等）；
// 不读、不存 AppKit 的窗口状态（上次被结束过，这次开起来就去问系统要「崩溃数据」，盘忙时一分钟不回话，退出跟着等）
disableSlowFeatures(app.commandLine)
skipWindowRestore(systemPreferences)

const notesDir = notesDataDir()
// 写库里的笔记时和画布笔记、画布今日用同一个锁目录（task-d0gjb）：稍后读那一篇画布今日也在改
setLockDir(process.env.CN_LOCK_DIR || join(notesDir ?? app.getPath('userData'), 'locks'))
/** 导入的 VS Code 主题：和画布笔记同一个文件夹（测试没给画布笔记的设置目录时放自己这里） */
const themes = new ThemeStore(join(notesDir ?? app.getPath('userData'), 'themes'))
const userSkins = () => themes.list().map(themeInfo)
const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'), userSkins)
const local = new LocalStore(app.getPath('userData'))
const ai = new FeedsAi(notesDir)
/** 稍后读进画布今日（库里 收件箱/稍后读.md） */
const laterTasks = new LaterTasks(() => vaultInfo(settings.read(), notesDir).path)
/** 今日一版（userData/editions/） */
const editions = new Editions(join(app.getPath('userData'), 'editions'))
/** 正在编的那一版（同一时间只编一版） */
let editing: Promise<Edition> | null = null
/** 汇总模式的源合成的汇总（userData/digests.json） */
const digests = new Digests(join(app.getPath('userData'), 'digests.json'))
let digesting: Promise<Digest[]> | null = null
let core: FeedsCore
let win: BrowserWindow | null = null
/** 正在跑的 AI（摘要、问答）：编号 → 停下 */
const running = new Map<string, AbortController>()
/** 检查更新（发布包才查）：whenReady 里建好；界面来问之前先等它 */
let updater: Updater | null = null
let updaterReady: Promise<void> = Promise.resolve()
/** 退出前的收尾做过了（before-quit 只拦第一次；装新版时 Squirrel 自己退，不拦） */
let quitting = false

function sysLang(): Lang {
  const l = (app.getPreferredSystemLanguages()[0] ?? app.getLocale() ?? 'zh').toLowerCase()
  return l.startsWith('zh') ? 'zh' : 'en'
}
const langOf = (s: FeedsSettings): Lang => (s.lang === 'auto' ? sysLang() : s.lang)

async function state(): Promise<AppState> {
  const s = settings.read()
  const c = await core.getSettings()
  return { settings: s, fetch: { rsshubBase: c.rsshubBase, defaultIntervalMin: c.defaultIntervalMin }, vault: vaultInfo(s, notesDir), look: effectiveLook(s, notesDir, userSkins()), lang: langOf(s), e2e: E2E, version: PKG.version }
}

const send = (ch: string, ...a: unknown[]) => win && !win.isDestroyed() && win.webContents.send(ch, ...a)

function winColor(): string {
  const look = effectiveLook(settings.read(), notesDir, userSkins())
  return skinOf(activeSkin(look, nativeTheme.shouldUseDarkColors), userSkins()).win
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 600,
    ...(E2E ? { x: -3000, y: 80 } : {}),
    title: BRAND.name,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 14 },
    backgroundColor: winColor(),
    show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true, webviewTag: true, ...(E2E ? { backgroundThrottling: false } : {}) },
  })
  win.once('ready-to-show', () => {
    if (!E2E) win?.show()
  })
  win.on('closed', () => (win = null))
  win.webContents.on('did-finish-load', () => {
    if (pendingItem) send('fe:openItem', pendingItem)
    pendingItem = null
  })
  // 原网页那一格（<webview>）里点的链接：开在系统浏览器里，这一格留在原文（见 guardWebview）
  win.webContents.on('did-attach-webview', (_e, wc) => guardWebview(wc))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/index.html`)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * 原网页那一格：网页里点的链接都交给系统浏览器，这一格一直是原文（格里没有后退，跳走了就回不去）。
 * - 新窗口打开的（target=_blank、window.open）：<webview> 要开 allowpopups 才走到这里，不开时 Chromium 直接拦掉、什么都不发生。
 * - 普通链接、网页自己改 location 跳到别的网址：will-navigate 拦下来。同页锚点（#xxx）不发 will-navigate，照旧在格里滚；
 *   软件自己开原文、刷新（loadURL、reload）也不发。跳到同一页（只差 #xxx）的放过，就地重开。
 */
function guardWebview(wc: WebContents) {
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (e) => {
    const noHash = (u: string) => u.replace(/#.*$/, '')
    if (noHash(e.url) === noHash(wc.getURL())) return
    e.preventDefault()
    if (/^https?:/.test(e.url)) void shell.openExternal(e.url)
  })
}

/** 画布笔记里打开库里一篇：canvas-notes://open?file=<库里的路径> */
const notesUrl = (path: string) => `${BRAND.notesScheme}://open?file=${encodeURIComponent(path)}`

/** 存进画布笔记要的库：没有就报一句人话 */
function needVault(): string {
  const v = vaultInfo(settings.read(), notesDir)
  if (!v.path) throw new Error('尚无画布笔记的库：在 设置 › 库 中选择一个文件夹')
  return v.path
}

/** 核心的存法选项：对话框里勾的 + 摘要（生成过的才带）+ 已有的 AI 问答（「问答记进这篇的笔记」开着时） */
async function saveOpts(id: string, c: SaveChoice): Promise<SaveOptions> {
  const sum = c.summary ? local.summary(id) : null
  const asks = settings.read().noteAsks ? await asksMd(id, '') : ''
  return { folder: cleanFolder(c.folder), fullText: c.full, images: c.full, highlights: c.highlights, ...(sum ? { summary: { text: sum.points.map((p) => `- ${p}`).join('\n'), by: sum.by } } : {}), ...(asks ? { extra: asks } : {}) }
}

/**
 * 一问 AI 写进笔记的样子：和画布笔记读网页时问答记进剪藏那篇同一个写法（@cn/format 的 renderAsk：### 问的那句、选中的那段带回原文的链接、
 * [!ai] AI 回答 · 谁答的 · 回到 AI 对话）。对话的 key 是 feeds:<文章编号>，回答编号用回答的时间（清空对话再问也不撞）
 */
function noteAskOf(id: string, user: ChatMsg, reply: ChatMsg, src?: { title: string; url?: string }): NoteAsk {
  return {
    key: `feeds:${id}`,
    msg: reply.at,
    q: user.text,
    a: reply.text,
    ...(reply.by ? { by: reply.by } : {}),
    ...(user.quote ? { quote: user.quote, ...(src?.url ? { src: webSrc('', src.title, src.url) } : {}) } : {}),
  }
}

/** 这篇已有的问答（答出来了的）都写成笔记的样子，存进画布笔记时接在文末 */
async function asksMd(id: string, note: string): Promise<string> {
  const msgs = local.chat(id)
  const row = await core.getArticle(id)
  const out: string[] = []
  msgs.forEach((m, i) => {
    const u = msgs[i - 1]
    if (m.role !== 'assistant' || m.error || !m.text.trim() || u?.role !== 'user') return
    out.push(renderAsk(noteAskOf(id, u, m, row ? { title: row.title, ...(row.url ? { url: row.url } : {}) } : undefined), note).trimEnd())
  })
  return out.join('\n\n')
}

const stem = (p: string) => (p.split('/').pop() ?? p).replace(/\.md$/i, '')
const short = (s: string) => {
  const l = s.replace(/\s+/g, ' ').trim()
  return [...l].length > 40 ? [...l].slice(0, 40).join('') + '…' : l
}

/** 库里能存进去的文件夹（存的时候选）：顶上两层的文件夹，不列点开头的、附件 */
function vaultFolders(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string, depth: number) => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const n of names.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))) {
      if (n.startsWith('.') || n === '附件' || n === 'node_modules') continue
      const p = join(dir, n)
      if (!statSync(p).isDirectory()) continue
      out.push(relative(root, p))
      if (depth < 1) walk(p, depth + 1)
    }
  }
  walk(root, 0)
  return out.slice(0, 200)
}

/** 跑一次 AI，一段一段把字推给界面（ai:stream），答完交回全文 */
async function runAi(job: string, system: string, prompt: string, onDelta: (d: string) => void): Promise<string> {
  const ctl = new AbortController()
  running.set(job, ctl)
  try {
    const p = ai.pick(settings.read().ai)
    return await ai.run(p, system, prompt, join(app.getPath('userData'), 'ai-cwd'), ctl.signal, onDelta)
  } finally {
    running.delete(job)
  }
}

/** 编一版（slot 不给是现在该看的那一版），编好存下、告诉界面 */
function editNow(job: string, slot?: string): Promise<Edition> {
  if (editing) return editing
  const s = settings.read()
  editing = (async () => {
    const p = ai.pick(s.ai)
    const feeds = await core.listFeeds()
    const skip = new Set(feeds.filter((f) => f.mode !== 'normal').map((f) => f.id))
    const e = await makeEdition(
      {
        core,
        prefs: s.edition,
        less: s.less,
        skip,
        now: new Date(),
        run: async (system, prompt) => ({ text: await runAi(job, system, prompt, () => undefined), by: ai.label(p), engine: p.engine }),
      },
      slot,
    )
    editions.save(e)
    send('fe:edition', e)
    return e
  })()
  const p = editing
  return p.finally(() => {
    if (editing === p) editing = null
  })
}

/** 汇总模式的源：攒够了就合成（force：「现在汇总」，不够也合成）；同一时间只跑一次 */
function digestNow(force = false, only?: string): Promise<Digest[]> {
  if (digesting) return digesting
  digesting = (async () => {
    const s = settings.read()
    const p = ai.pick(s.ai)
    const feeds = (await core.listFeeds()).filter((f) => f.mode === 'digest' && (!only || f.id === only))
    if (!feeds.length) return []
    const made = await buildDigests({ core, store: digests, feeds, force, now: Date.now(), run: async (system, prompt) => ({ text: await runAi(`digest-${Date.now()}`, system, prompt, () => undefined), by: ai.label(p), engine: p.engine }) })
    if (made.length) send('fe:digests')
    return made
  })()
  const p = digesting
  return p.finally(() => {
    if (digesting === p) digesting = null
  })
}

/** 画布笔记文件夹首页的「画布订阅」组件读的那一份：数据变了过一会儿重写 */
let widgetTimer: NodeJS.Timeout | null = null
function widgetSoon() {
  if (widgetTimer) clearTimeout(widgetTimer)
  widgetTimer = setTimeout(() => void writeWidget(app.getPath('userData'), core).catch((e) => console.error('写组件数据没成', e)), E2E ? 200 : 3000)
}

/** 到点自己编：现在该看的那一版还没编、钟点已经过了、有文章，就编（软件开着时每 5 分钟看一次） */
async function editWhenDue() {
  const s = settings.read()
  const now = new Date()
  const slot = currentSlot(s.edition, now)
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  if (slot > hm || editions.get(dayOf(now), slot)) return
  if (!(await core.listFeeds()).length) return
  await editNow(`edition-auto-${Date.now()}`).catch((e) => console.error('今日一版没编出来', e))
}

/** 画布今日里勾上了的稍后读：这边把那篇的稍后读拿掉 */
async function pullLater(): Promise<number> {
  const done = new Set(await laterTasks.done())
  if (!done.size) return 0
  const rows = (await core.listArticles({ view: 'later', limit: 200 })).rows.filter((r) => done.has(r.id))
  for (const r of rows) await core.setLater(r.id, false)
  return rows.length
}

/** canvas-feeds://item/<编号>（画布今日里稍后读那一行的链接）：打开那一篇；窗口还没好时等它好了再开 */
let pendingItem: string | null = null
function openItem(url: string) {
  const id = itemIdOf(url)
  if (!id) return
  if (win && !win.webContents.isLoading()) send('fe:openItem', id)
  else pendingItem = id
}
app.on('open-url', (e, url) => {
  e.preventDefault()
  openItem(url)
})

const errText = (e: unknown) => String((e as Error)?.message ?? e)

function registerIpc() {
  const h = <A extends unknown[], R>(ch: string, f: (...a: A) => R) => ipcMain.handle(ch, (_e, ...a) => f(...(a as A)))

  h('fe:state', state)
  h('fe:feeds', async () => ({ feeds: await core.listFeeds(), folders: await core.listFolders() }))
  h('fe:counts', () => core.counts())
  h('fe:list', (q: ArticleQuery) => core.listArticles({ limit: 200, ...q }))
  h('fe:article', async (id: string, full?: boolean) => {
    const row = await core.getArticle(id)
    if (!row) return null
    const readable = await core.readable(id, full ? { full: true } : {})
    return { row, readable, highlights: await core.listHighlights(id), summary: local.summary(id) }
  })
  h('fe:markRead', (ids: string[], read: boolean) => core.markRead(ids, read))
  h('fe:markAllRead', (scope: MarkScope) => core.markAllRead(scope))
  h('fe:star', (id: string, on: boolean) => core.setStarred(id, on))
  // 稍后读：核心记下（会同步），再往画布今日的「收件箱/稍后读.md」加一行（拿掉时勾上）；返回写到的那一篇，没写是 null
  h('fe:later', async (id: string, on: boolean) => {
    await core.setLater(id, on)
    const row = await core.getArticle(id)
    return laterTasks.set(id, on, row?.title ?? id)
  })
  h('fe:pullLater', pullLater)
  h('fe:search', (q: string) => core.search(q, { limit: 50 }))

  h('fe:discover', (input: string) => core.discover(input))
  h('fe:subscribe', (input: SubscribeInput) => core.subscribe(input))
  h('fe:unsubscribe', (id: string) => core.unsubscribe(id))
  h('fe:updateFeed', (id: string, patch: FeedPatch) => core.updateFeed(id, patch))
  h('fe:addFolder', (name: string) => core.addFolder(name))
  h('fe:refresh', (ids?: string[]) => core.refresh(ids))
  h('fe:status', () => core.status())
  h('fe:importOpml', async () => {
    const r = await dialog.showOpenDialog(win!, { title: '从 OPML 导入', properties: ['openFile'], filters: [{ name: 'OPML', extensions: ['opml', 'xml'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    return core.importOpml(readFileSync(r.filePaths[0], 'utf8'))
  })
  h('fe:exportOpml', async () => {
    const r = await dialog.showSaveDialog(win!, { title: '导出 OPML', defaultPath: join(app.getPath('downloads'), `${BRAND.nameZh}.opml`) })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, await core.exportOpml())
    return r.filePath
  })

  // 划线：这篇存进画布笔记过的，新划的这条马上补进那一篇的「划线」一节（一次提交）
  h('fe:addHighlight', async (articleId: string, anchor: HighlightAnchor, note?: string) => {
    const hl = await core.addHighlight(articleId, anchor, note ? { note } : {})
    const row = await core.getArticle(articleId)
    const r = await core.appendToNote(articleId, { highlights: true, message: `划线：${short(row?.title ?? '')}` })
    return { h: hl, noted: r && r.added ? r.path : null }
  })
  h('fe:savedNote', (articleId: string) => core.savedNote(articleId))
  h('fe:updateHighlight', (id: string, note: string) => core.updateHighlight(id, { note }))
  h('fe:removeHighlight', (id: string) => core.removeHighlight(id))
  h('fe:highlights', (articleId?: string) => core.listHighlights(articleId))

  // 存进画布笔记
  h('fe:vaultFolders', () => {
    const v = vaultInfo(settings.read(), notesDir)
    return v.path ? vaultFolders(v.path) : []
  })
  h('fe:previewSave', async (id: string, c: SaveChoice) => {
    needVault()
    return core.previewSave(id, await saveOpts(id, c))
  })
  h('fe:save', async (id: string, c: SaveChoice) => {
    const vault = needVault()
    const r = await core.saveToNotes(id, await saveOpts(id, c))
    const row = await core.getArticle(id)
    if (row) settings.set(rememberFolder(settings.read(), row.feedId, c.folder))
    return { ...r, open: notesUrl(r.path), vault }
  })
  // 撤回刚存的那篇：有提交就反向提交一次；没有 Git 的库挪进库里的回收（和画布笔记同一个地方），不直接删
  h('fe:undoSave', async (path: string, commit: string | null) => {
    const vault = needVault()
    if (commit) return void (await git.revert(vault, commit))
    const from = join(vault, path)
    if (!existsSync(from)) return
    const to = join(vault, RECYCLE_DIR, `${Date.now()}-${path.split('/').pop()}`)
    mkdirSync(dirname(to), { recursive: true })
    renameSync(from, to)
  })
  h('fe:openInNotes', (path: string) => shell.openExternal(notesUrl(path)))
  h('fe:openExternal', (url: string) => {
    if (!/^https?:\/\//.test(url)) throw new Error('只打开 http(s) 网址')
    return shell.openExternal(url)
  })

  // 设置
  h('fe:setSettings', async (p: Partial<FeedsSettings>) => {
    settings.set(p)
    const s = await state()
    win?.setBackgroundColor(winColor())
    return s
  })
  h('fe:setFetch', async (p: { rsshubBase?: string; defaultIntervalMin?: number }) => {
    const patch: { rsshubBase?: string; defaultIntervalMin?: number } = {}
    if (p.rsshubBase !== undefined) {
      const v = cleanRsshub(p.rsshubBase)
      if (v === null) throw new Error('RSSHub 地址要以 http:// 或 https:// 开头')
      patch.rsshubBase = v
    }
    if (p.defaultIntervalMin !== undefined) patch.defaultIntervalMin = Math.max(15, Math.round(p.defaultIntervalMin))
    await core.setSettings(patch)
    // 已经订了的源也照新的间隔抓
    if (patch.defaultIntervalMin) for (const f of await core.listFeeds()) if (f.intervalMin !== patch.defaultIntervalMin) await core.updateFeed(f.id, { intervalMin: patch.defaultIntervalMin })
    return state()
  })
  h('fe:chooseVault', async () => {
    const r = await dialog.showOpenDialog(win!, { title: '选画布笔记的库', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    settings.set({ vault: r.filePaths[0] })
    await core.setVault(r.filePaths[0])
    return state()
  })
  h('fe:followNotesVault', async () => {
    settings.set({ vault: null })
    await core.setVault(vaultInfo(settings.read(), notesDir).path)
    return state()
  })
  h('fe:themes', () => themes.list())

  // AI
  h('fe:aiEngines', () => {
    const s = settings.read()
    const list = ai.list()
    const pick = ai.pick(s.ai)
    return { engines: list, chat: pick, omni: false, none: !list.some((e) => !!e.path), intro: { ai: true } }
  })
  h('fe:aiSetPick', (p: FeedsSettings['ai']) => {
    settings.set({ ai: p })
    send('fe:aiChanged')
  })
  h('fe:aiLabel', () => {
    const p = ai.pick(settings.read().ai)
    return { engine: p.engine, label: ai.label(p) }
  })
  h('fe:aiStop', (job: string) => running.get(job)?.abort())
  h('fe:summary', async (job: string, id: string, a: ArticleText): Promise<Summary> => {
    const p = ai.pick(settings.read().ai)
    let acc = ''
    const text = await runAi(job, SUMMARY_SYSTEM, summaryPrompt(a), (d) => {
      acc += d
      send('fe:aiStream', { job, delta: d, text: acc })
    })
    const points = parsePoints(text)
    if (!points.length) throw new Error('AI 没有给出要点')
    const s: Summary = { points, by: ai.label(p), engine: p.engine, at: Date.now() }
    local.setSummary(id, s)
    return s
  })
  // 对照翻译：界面分好批一批一批交过来（翻好一批画一批）；翻过的那几段从缓存拿，不再花 AI
  h('fe:translate', async (job: string, id: string, paras: { n: number; text: string }[], target: Lang): Promise<Record<number, string>> => {
    const cache = local.translations(id, target)
    const out: Record<number, string> = {}
    const todo = paras.filter((p) => {
      const hit = cache[p.text]
      if (hit) out[p.n] = hit
      return !hit
    })
    if (!todo.length) return out
    const text = await runAi(job, TRANSLATE_SYSTEM.replaceAll('{lang}', langWord(target)), translatePrompt(todo), () => undefined)
    const got = parseTranslated(text)
    const add: Record<string, string> = {}
    for (const p of todo) {
      const tr = got[p.n]?.trim()
      if (!tr) continue
      out[p.n] = tr
      add[p.text] = tr
    }
    if (Object.keys(add).length) local.addTranslations(id, target, add)
    return out
  })
  h('fe:translations', (id: string, target: Lang) => local.translations(id, target))
  h('fe:translateSel', async (job: string, text: string, target: Lang) => (await runAi(job, TRANSLATE_SEL_SYSTEM.replaceAll('{lang}', langWord(target)), text.slice(0, 4000), () => undefined)).trim())
  // 今日一版
  h('fe:editions', (date: string) => editions.list(date))
  h('fe:makeEdition', (job: string, slot?: string) => editNow(job, slot))
  h('fe:rows', async (ids: string[]) => {
    const out: ArticleRow[] = []
    for (const id of ids.slice(0, 300)) {
      const d = await core.getArticle(id)
      if (!d) continue
      const { contentHtml: _c, fullHtml: _f, fullFetchedAt: _t, ...row } = d
      out.push(row)
    }
    return out
  })
  // 「不想看这类」：记进口味（标题 · 源），下一版交给 AI
  h('fe:dislike', async (id: string) => {
    const row = await core.getArticle(id)
    if (!row) return state()
    const feed = await core.getFeed(row.feedId)
    const s = settings.read()
    settings.set({ edition: { ...s.edition, dislikes: [...s.edition.dislikes.filter((x) => !x.startsWith(row.title + ' · ')), `${row.title} · ${feed?.title ?? ''}`].slice(-30) } })
    return state()
  })
  // 「这个源少给我」（分拣台 M）：记下这个源；on 为 false 是撤回
  h('fe:less', (feedId: string, on: boolean) => {
    const s = settings.read()
    settings.set({ less: on ? [...new Set([...s.less, feedId])] : s.less.filter((x) => x !== feedId) })
    return state()
  })
  // 汇总模式
  h('fe:digests', () => digests.list())
  h('fe:makeDigest', (feedId?: string) => digestNow(true, feedId))
  h('fe:digestRead', async (id: string) => {
    const list = digests.list()
    const d = list.find((x) => x.id === id)
    if (!d) return
    if (!d.read) {
      d.read = true
      digests.save(list)
    }
    await core.markRead(d.ids, true)
  })
  // 同步状态
  h('fe:syncStatus', () => core.syncStatus())
  h('fe:syncNow', async () => {
    try {
      await core.sync()
    } catch {
      // 没成的原因在 syncStatus 里
    }
    return core.syncStatus()
  })
  // 检查更新
  h('fe:updateStatus', async () => {
    await updaterReady
    return updater!.status()
  })
  h('fe:checkUpdate', async () => {
    await updaterReady
    try {
      return { ok: true, state: await updater!.check() }
    } catch {
      return { ok: false, state: updater!.status() }
    }
  })
  h('fe:installUpdate', async () => {
    await updaterReady
    return updater!.install()
  })
  h('fe:openRelease', async () => {
    await updaterReady
    await shell.openExternal(releaseUrl(updater!.status().version || PKG.version))
  })
  h('fe:chat', (id: string) => local.chat(id))
  h('fe:chatClear', (id: string) => local.setChat(id, []))
  h('fe:ask', async (job: string, id: string, q: string, a: ArticleText, quote?: string): Promise<ChatMsg[]> => {
    const p = ai.pick(settings.read().ai)
    const before = local.chat(id)
    const user: ChatMsg = { id: `u${Date.now()}`, role: 'user', text: q, at: Date.now(), ...(quote ? { quote } : {}) }
    local.setChat(id, [...before, user])
    const hls = await core.listHighlights(id)
    let acc = ''
    let reply: ChatMsg
    try {
      const text = await runAi(job, CHAT_SYSTEM, chatPrompt(a, hls, before.slice(-8), q, quote), (d) => {
        acc += d
        send('fe:aiStream', { job, delta: d, text: acc })
      })
      reply = { id: `a${Date.now()}`, role: 'assistant', text: text.trim(), at: Date.now(), by: ai.label(p), engine: p.engine }
    } catch (e) {
      if ((e as Error).name === 'AbortError') reply = { id: `a${Date.now()}`, role: 'assistant', text: acc, at: Date.now(), by: ai.label(p), engine: p.engine, error: '停下了' }
      else reply = { id: `a${Date.now()}`, role: 'assistant', text: acc, at: Date.now(), by: ai.label(p), engine: p.engine, error: errText(e) }
    }
    // 问答记进这篇的笔记：存进画布笔记过的那篇，答出来一条接一条（一次提交）
    if (!reply.error && reply.text && settings.read().noteAsks) {
      const row = await core.getArticle(id)
      const path = await core.savedNote(id)
      if (path) {
        const r = await core.appendToNote(id, { text: renderAsk(noteAskOf(id, user, reply, row ? { title: row.title, ...(row.url ? { url: row.url } : {}) } : undefined), path), message: `笔记：${stem(path)} · ${short(q)}` })
        if (r?.added) reply.noted = r.path
      }
    }
    const msgs = [...before, user, reply]
    local.setChat(id, msgs)
    return msgs
  })
}

app.whenReady().then(async () => {
  if (E2E) app.dock?.hide()
  else if (!app.isPackaged) app.dock?.setIcon(join(__dirname, '../../build/icon.png'))
  core = await openCore(app.getPath('userData'), vaultInfo(settings.read(), notesDir).path)
  // 核心的数据变了：告诉界面重读（订阅、文章、计数、抓取状态）
  core.onChange((e) => {
    send('fe:changed', e)
    if (e.what === 'articles' || e.what === 'state' || e.what === 'feeds' || e.what === 'folders') widgetSoon()
    // 新文章进来：汇总模式的源攒够了就合成（测试里不自己跑，点「现在汇总」）
    if (e.what === 'articles' && process.env.FE_NO_SCHEDULER !== '1') void digestNow().catch((err) => console.error('汇总没合成', err))
  })
  widgetSoon()
  registerIpc()
  // 设置 › 软件家族：和画布笔记、画布今日同一份（画布笔记的 main/family.ts，频道名一样）；名单里的画布订阅那几行联动在 packages/family/src/list.ts（cf- 开头）
  registerFamily({
    vault: () => {
      const v = vaultInfo(settings.read(), notesDir).path
      return v ? { root: v, name: v.split('/').pop() ?? v, abs: (rel: string) => join(v, rel) } : null
    },
    send,
    fetchOn: () => !E2E,
    test: E2E ? { installedFile: process.env.FE_FAMILY_INSTALLED_FILE } : null,
  })
  createWindow()
  updaterReady = setupUpdater()
  if (process.env.FE_NO_SCHEDULER !== '1') core.startScheduler()
  // 画布今日里稍后读那一行的链接打开这里（打包好的软件才登记，开发版和测试不抢系统的登记）
  if (app.isPackaged && !E2E) app.setAsDefaultProtocolClient(BRAND.scheme)
  void pullLater().catch(() => undefined)
  if (process.env.FE_NO_SCHEDULER !== '1') {
    setTimeout(() => void editWhenDue(), 20_000)
    setInterval(() => void editWhenDue(), 5 * 60_000)
  }
  nativeTheme.on('updated', () => win?.setBackgroundColor(winColor()))
})

/**
 * 检查更新：照画布今日（同一个 Updater 类，apps/notes/src/main/updater.ts）。发布包（打包时带了 app-update.yml）才查，开发版、本机自己打的包、
 * 端到端测试不查。查 brand.json 里 feeds.repo 的 Release（latest-mac.yml），启动 30 秒后一次、之后每 6 小时；下好了底栏最右端出「重启更新到 x」，
 * 不点就下次退出时装上。FE_UPDATE_URL：测试时指向本机的更新服务器（测试模式里只有给了它才查）
 */
async function setupUpdater() {
  const feedUrl = process.env.FE_UPDATE_URL ?? ''
  const supported = app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml')) && (!E2E || !!feedUrl)
  // electron-updater 是 CommonJS，autoUpdater 是取值时才建的属性：从 ESM 里 import 时它在 default 上
  type Engine = ConstructorParameters<typeof Updater>[0]['engine']
  const mod = supported ? ((await import('electron-updater')) as unknown as { autoUpdater?: Engine; default?: { autoUpdater: Engine } }) : null
  const engine = mod ? (mod.default?.autoUpdater ?? mod.autoUpdater) : undefined
  updater = new Updater({
    supported,
    enabled: () => settings.read().autoUpdate,
    feedUrl,
    engine,
    native: process.platform === 'darwin' ? nativeUpdater : null,
    inApps: !app.isPackaged || app.isInApplicationsFolder(),
    version: PKG.version,
    checkedAt: settings.read().updateCheckedAt ?? 0,
  })
  updater.on('state', (st) => {
    send('fe:update', st)
    if (st.phase === 'latest') settings.set({ updateCheckedAt: st.checkedAt })
  })
  // 装新版（quitAndInstall）时不拦 before-quit，照画布今日
  updater.on('quitting', () => (quitting = true))
  nativeUpdater.on('before-quit-for-update', () => (quitting = true))
  send('fe:update', updater.status())
  updater.start()
}

app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (!win) createWindow()
})
app.on('before-quit', (e) => {
  if (quitting) return
  quitting = true
  e.preventDefault()
  for (const c of running.values()) c.abort()
  core?.stopScheduler()
  // 本机库关好（最多等 3 秒），再把网页存储和 cookie（原网页那一格的分区也算）写盘：收尾时网络进程、主进程可能被直接结束（packages/quit-fast）
  void Promise.race([core?.close(), new Promise((r) => setTimeout(r, 3000))])
    .catch((err) => console.error('退出前关库没成', err))
    .then(() => flushSessions([session.defaultSession, session.fromPartition('persist:feeds-web')]))
    .finally(() => app.quit())
})
app.on('will-quit', () => {
  ai.dispose()
  // Chromium 收尾时最多等网络进程 10 秒，机器忙时常常等满：过 0.8 秒它还在就杀掉；主进程的 JS 走完 2 秒还没退就结束它（packages/quit-fast）
  capQuitWait(app, E2E ? join(app.getPath('userData'), 'quit-sh.log') : '')
})
