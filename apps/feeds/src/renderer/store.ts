/**
 * 界面拿到的数据：软件状态（设置、库、外观）、订阅源、文件夹、计数、抓取状态。核心说变了就重读，组件用 useData() 读。
 * 外观（主题、A / B、窗口背景、主题渐变、面板透明度）也在这里套到 <html> 上，和画布今日同一套做法。
 */
import { useSyncExternalStore } from 'react'
import { applyGlass } from '@cn/design/glass'
import { applyWall } from '@cn/design/wall'
import aurora from '@notes-assets/covers/aurora.jpg'
import cave from '@notes-assets/covers/ice-cave.jpg'
import { activeSkin, skinOf } from '../../../notes/src/shared/appearance'
import { type ThemeFile, themeCss, themeInfo } from '../../../notes/src/shared/vscode-theme'
import { installThemeCss } from '../../../notes/src/renderer/skin'
import { setLang } from '../shared/i18n'
import type { AppState, Counts, Feed, FetchStatus, Folder } from '../shared/types'
import type { UpdateState } from '../shared/update'
import { api } from './api'

export interface Data {
  state: AppState | null
  feeds: Feed[]
  folders: Folder[]
  counts: Counts | null
  status: FetchStatus | null
  themes: ThemeFile[]
  dark: boolean
  /** 文章那边变了几次（列表、阅读视图看它变了就重读） */
  articles: number
  /** 划线变了几次 */
  hls: number
  /** 摘要和问这篇现在用哪一家（画 AI 图标用它的标志） */
  ai: { engine: string; label: string } | null
  /** 检查更新的状态（主进程推过来的） */
  update: UpdateState | null
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)')
let data: Data = { state: null, feeds: [], folders: [], counts: null, status: null, themes: [], dark: media().matches, articles: 0, hls: 0, ai: null, update: null }
const subs = new Set<() => void>()
const set = (p: Partial<Data>) => {
  data = { ...data, ...p }
  subs.forEach((f) => f())
  if (p.state || p.dark !== undefined || p.themes) applyLook()
}

export const getData = () => data
export const useData = (): Data =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => data,
  )

function applyLook() {
  const s = data.state
  if (!s) return
  const look = s.look
  installThemeCss(data.themes.map(themeCss).join('\n'))
  const skin = skinOf(activeSkin({ ...look, homeStyle: 'a', homeWinBg: false, winBgFile: null }, data.dark), data.themes.map(themeInfo))
  const r = document.documentElement
  r.dataset.skin = skin.id
  r.dataset.tone = skin.tone
  r.dataset.tabmark = skin.tab
  r.dataset.frame = look.frame
  applyGlass(look.glassLevel, r)
  const photo = look.winBg === 'aurora' ? aurora : look.winBg === 'cave' ? cave : null
  if (photo) {
    r.style.setProperty('--frame-photo', `url("${photo}")`)
    r.dataset.winbg = 'photo'
  } else {
    r.style.removeProperty('--frame-photo')
    r.dataset.winbg = look.winBg === 'wall' ? 'wall' : 'none'
  }
  applyWall({ mix: look.wallMix, move: look.wallMove, speed: look.wallSpeed }, { e2e: s.e2e })
  r.lang = s.lang === 'zh' ? 'zh-CN' : 'en'
  setLang(s.lang)
}

export async function reloadFeeds() {
  const [{ feeds, folders }, counts, status] = await Promise.all([api.feeds(), api.counts(), api.status()])
  set({ feeds, folders, counts, status })
}

export const setState = (state: AppState) => set({ state })

export async function boot() {
  const [state, themes] = await Promise.all([api.state(), api.themes()])
  setLang(state.lang)
  set({ state, themes })
  await reloadFeeds()
  const ai = () => void api.aiLabel().then((a) => set({ ai: a }))
  ai()
  api.onAiChanged(ai)
  api.onUpdate((update) => set({ update }))
  void api.updateStatus().then((update) => set({ update }))
  let t: ReturnType<typeof setTimeout> | null = null
  api.onChanged((e) => {
    if (e.what === 'articles' || e.what === 'state') set({ articles: data.articles + 1 })
    if (e.what === 'highlights') set({ hls: data.hls + 1 })
    // 抓取时一轮里会来很多声：合成一次重读
    if (t) clearTimeout(t)
    t = setTimeout(() => void reloadFeeds(), 120)
  })
  const m = media()
  m.addEventListener('change', () => set({ dark: m.matches }))
}

/** 这一处改了划线：别的地方（右栏划线、列表上的小标）跟着重读 */
export const bumpHls = () => set({ hls: data.hls + 1, articles: data.articles + 1 })

export async function saveSettings(p: Partial<AppState['settings']>) {
  set({ state: await api.setSettings(p) })
}
