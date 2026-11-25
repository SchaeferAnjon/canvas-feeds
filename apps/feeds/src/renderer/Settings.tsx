/**
 * 设置：用画布笔记设置的框架 @cn/design/settings（居中弹窗，左边分页、右边一页一个头、按组一张细线表，改了马上存、底下一句说会怎样、带「撤回」），
 * 和画布今日同一个样子（偏好「画布今日设置照画布笔记」）。五页：一般、外观、抓取、库、AI。
 */
import { useEffect, useMemo, useState } from 'react'
import { Codicon, type CodiconName } from '@cn/design'
import { AppearancePage, Group, type LookSkin, PageHead, Row, Sel, SettingsShell, Toggle, useSaid } from '@cn/design/settings'
import '@cn/design/settings.css'
import { AiPicker, engineFamily } from '@cn/ai-chat/ai-picker'
import type { ChatAiState } from '@cn/ai-chat/host'
import aurora from '@notes-assets/covers/aurora.jpg'
import cave from '@notes-assets/covers/ice-cave.jpg'
import { activeSkin, allSkins, panelsGlass, SKINS, skinOf } from '../../../notes/src/shared/appearance'
import { themeInfo } from '../../../notes/src/shared/vscode-theme'
import { t, T } from '../shared/i18n'
import { cleanFolder, DEFAULT_FOLDER, REFRESH_CHOICES } from '../shared/settings'
import type { Appearance, FeedsSettings } from '../shared/types'
import { api, errText } from './api'
import { saveSettings, setState, useData } from './store'
import { AiIc } from './ui'
import { familyView } from '@cn/family'
import { FAMILY_ICONS } from '@cn/family/icons'
import { FamilyPage } from '@cn/design/settings'
import { loadFamily, recheckFamily, setFamilyLink, useFamily } from '../../../notes/src/renderer/family-store'
import { ago } from '../shared/views'
import { updateError, updateLine } from '../shared/update'

export type SettingsPage = 'general' | 'today' | 'look' | 'fetch' | 'vault' | 'ai' | 'family'

const PAGES: { id: SettingsPage; icon: CodiconName; name: string; desc: string }[] = [
  { id: 'general', icon: 'settings-gear', name: T('一般'), desc: T('语言、什么时候算读过、AI 摘要、版本和更新') },
  { id: 'today', icon: 'home', name: T('今日一版'), desc: T('首页那一版报纸：几点出、每版几条、版面、你的口味') },
  { id: 'look', icon: 'symbol-color', name: T('外观'), desc: T('主题、界面风格、窗口背景；默认跟画布笔记') },
  { id: 'fetch', icon: 'rss', name: T('抓取'), desc: T('本机抓取：多久抓一轮、RSSHub 地址、OPML') },
  { id: 'vault', icon: 'library', name: T('库'), desc: T('存进画布笔记的那个库、默认放哪') },
  { id: 'ai', icon: 'sparkle', name: T('AI'), desc: T('摘要和问这篇用哪一家') },
  { id: 'family', icon: 'multiple-windows', name: T('软件家族'), desc: T('画布笔记、画布今日、ParaRead 这些和画布订阅一家的软件') },
]

const SKIN_EN: Record<string, string> = { mint: 'Mint', sky: 'Sky', sakura: 'Sakura', lilac: 'Lilac', stone: 'Stone', pine: 'Pine', petrol: 'Deep lake', cocoa: 'Cocoa', ink: 'Ink', graphite: 'Graphite' }

export function SettingsDialog({ page: first, onClose, say: _say }: { page: SettingsPage; onClose(): void; say(m: string): void }) {
  const [page, setPage] = useState<SettingsPage>(first)
  useEffect(() => setPage(first), [first])
  const cur = PAGES.find((p) => p.id === page)!
  const text = useMemo(() => ({ title: t('设置'), nav: t('设置分页'), close: t('关闭设置'), closeTip: t('关闭设置 esc'), saved: (hint: string) => t('已存 · {hint}', { hint }), undo: t('撤回') }), [])
  const sections = [{ pages: PAGES.map((p) => ({ id: p.id, name: t(p.name), icon: p.id === 'ai' ? <AiIc s={16} /> : <Codicon name={p.icon} size={16} /> })) }]
  return (
    <SettingsShell text={text} sections={sections} page={page} onPage={(id) => setPage(id as SettingsPage)} onClose={onClose}>
      <PageHead icon={cur.id === 'ai' ? <AiIc s={18} /> : <Codicon name={cur.icon} size={18} />} title={t(cur.name)} desc={t(cur.desc)} />
      {page === 'general' && <GeneralPage />}
      {page === 'today' && <TodaySettings />}
      {page === 'look' && <LookPage />}
      {page === 'fetch' && <FetchPage />}
      {page === 'vault' && <VaultPage />}
      {page === 'ai' && <AiPage />}
      {page === 'family' && <FamilySettings onGo={(row) => setPage(row === 'followNotes' ? 'look' : 'vault')} />}
    </SettingsShell>
  )
}

/** 改一项：马上存，底下说一句，带「撤回」 */
function useChange() {
  const said = useSaid()
  return (patch: Partial<FeedsSettings>, back: Partial<FeedsSettings>, hint: string) => {
    void saveSettings(patch)
    said.saved(hint, () => void saveSettings(back))
  }
}

const on = (name: string) => t('打开了「{name}」', { name })
const off = (name: string) => t('关掉了「{name}」', { name })

function GeneralPage() {
  const s = useData().state!.settings
  const change = useChange()
  const flip = (k: 'readOnOpen' | 'readOnScroll' | 'autoSummary', name: string) => (v: boolean) => change({ [k]: v }, { [k]: !v }, v ? on(name) : off(name))
  return (
    <>
      <Group title={t('语言')}>
        <Row id="lang" label={t('界面语言')} desc={t('跟系统时，系统是中文就用中文')}>
          <Sel
            label={t('界面语言')}
            value={s.lang}
            options={[
              ['auto', t('跟系统')],
              ['zh', '中文'],
              ['en', 'English'],
            ]}
            onChange={(lang) => change({ lang }, { lang: s.lang }, t('界面语言换了'))}
          />
        </Row>
      </Group>
      <Group title={t('什么时候算读过')}>
        <Row id="readOnOpen" label={t('点开算读')} desc={t('点开一篇就标成已读')}>
          <Toggle on={s.readOnOpen} label={t('点开算读')} onChange={flip('readOnOpen', t('点开算读'))} />
        </Row>
        <Row id="readOnScroll" label={t('滚过算读')} desc={t('列表往下滚，整行滚出上沿的标成已读')}>
          <Toggle on={s.readOnScroll} label={t('滚过算读')} onChange={flip('readOnScroll', t('滚过算读'))} />
        </Row>
      </Group>
      <Group title={t('AI 摘要')}>
        <Row id="autoSummary" label={t('打开文章就生成摘要')} desc={t('关着时点了「生成摘要」才生成，不花额度')}>
          <Toggle on={s.autoSummary} label={t('打开文章就生成摘要')} onChange={flip('autoSummary', t('打开文章就生成摘要'))} />
        </Row>
      </Group>
      <Group title={t('关于')}>
        <UpdateRow onFlip={(v) => change({ autoUpdate: v }, { autoUpdate: !v }, v ? on(t('自动检查更新')) : off(t('自动检查更新')))} />
      </Group>
    </>
  )
}

const step = (label: string, run: () => void, id: string) => (
  <>
    {' · '}
    <button className="sa-lnk" onClick={run} data-testid={id}>
      {label}
    </button>
  </>
)

/** 版本和更新（照画布今日）：一行。左边「自动检查更新」，说明是版本、检查更新的状态和能点的那一步（现在查一次 / 再查一次 / 重启更新、看看改了什么），右边是开关 */
function UpdateRow({ onFlip }: { onFlip: (on: boolean) => void }) {
  const { state, update: st } = useData()
  const [checking, setChecking] = useState(false)
  const s = state!.settings
  const lang = state!.lang
  const err = st?.phase === 'error' ? updateError(st.error, st.version, lang) : null
  const check = async () => {
    setChecking(true)
    try {
      await api.checkUpdate()
    } finally {
      setChecking(false)
    }
  }
  const canCheck = !checking && (st?.phase === 'idle' || st?.phase === 'latest' || st?.phase === 'error')
  const dev = st?.phase === 'off'
  return (
    <Row
      id="update"
      dim={dev}
      label={t('自动检查更新')}
      desc={
        <>
          <span className={err && !err.soft ? 'uerr' : undefined} data-testid="update-line">
            {t('版本 {v}', { v: state!.version })}
            {st && ` · ${updateLine(st, s.autoUpdate, lang)}`}
            {canCheck && step(err ? t('再查一次') : t('现在查一次'), () => void check(), 'update-check')}
            {st?.phase === 'ready' && step(t('重启更新'), () => void api.installUpdate(), 'update-install')}
            {st?.phase === 'ready' && step(t('看看改了什么'), () => void api.openRelease(), 'update-notes')}
          </span>
          {st?.phase === 'downloading' && (
            <i className="ubar" aria-hidden>
              <i style={{ width: `${st.percent}%` }} />
            </i>
          )}
        </>
      }
    >
      <Toggle on={s.autoUpdate && !dev} label={t('自动检查更新')} disabled={dev} onChange={onFlip} />
    </Row>
  )
}

function TodaySettings() {
  const s = useData().state!.settings
  const change = useChange()
  const e = s.edition
  const [slots, setSlots] = useState(e.slots.join(', '))
  const [secs, setSecs] = useState(e.sections.join('、'))
  const [prompt, setPrompt] = useState(e.prompt)
  useEffect(() => setSlots(e.slots.join(', ')), [e.slots.join()])
  useEffect(() => setSecs(e.sections.join('、')), [e.sections.join()])
  useEffect(() => setPrompt(e.prompt), [e.prompt])
  const setEd = (p: Partial<typeof e>, hint: string) => change({ edition: { ...e, ...p } }, { edition: e }, hint)
  return (
    <>
      <Group title={t('首页')}>
        <Row id="startPage" label={t('打开时先看今日一版')} desc={t('关着时打开就是文章列表；今日一版在左图标栏最上面')}>
          <Toggle on={s.startPage === 'today'} label={t('打开时先看今日一版')} onChange={(v) => change({ startPage: v ? 'today' : 'list' }, { startPage: s.startPage }, v ? on(t('打开时先看今日一版')) : off(t('打开时先看今日一版')))} />
        </Row>
      </Group>
      <Group title={t('怎么编')}>
        <Row id="slots" label={t('几点出')} desc={t('一天几版，逗号隔开；软件开着时到点自己编（用 设置 › AI 里那一家）')}>
          <form
            className="hub"
            onSubmit={(ev) => {
              ev.preventDefault()
              const list = slots.split(/[,，、\s]+/).filter(Boolean)
              setEd({ slots: list }, t('今日一版几点出改好了'))
            }}
          >
            <input className="field" value={slots} placeholder="07:00, 13:00, 21:00" onChange={(ev) => setSlots(ev.target.value)} data-testid="ed-slots-input" />
            <button className="btn sec sm" type="submit" disabled={slots === e.slots.join(', ')} data-testid="ed-slots-save">
              {t('存')}
            </button>
          </form>
        </Row>
        <Row id="perEdition" label={t('每版几条')} desc={t('头条不算；其余的折起来，在「全部」里')}>
          <Sel label={t('每版几条')} value={e.perEdition} options={[8, 12, 16, 20].map((n) => [n, t('{n} 条', { n })] as const)} onChange={(n) => setEd({ perEdition: n }, t('每版 {n} 条', { n }))} />
        </Row>
        <Row id="sections" label={t('版面')} desc={t('空着时 AI 自己分；想固定就写几个，用顿号隔开')}>
          <form
            className="hub"
            onSubmit={(ev) => {
              ev.preventDefault()
              setEd({ sections: secs.split(/[,，、]+/).map((x) => x.trim()).filter(Boolean) }, t('版面改好了'))
            }}
          >
            <input className="field" value={secs} placeholder={t('科技、中文博客、社交里有人说')} onChange={(ev) => setSecs(ev.target.value)} data-testid="ed-sections-input" />
            <button className="btn sec sm" type="submit" disabled={secs === e.sections.join('、')}>
              {t('存')}
            </button>
          </form>
        </Row>
        <Row id="edPrompt" label={t('你另外的要求')} desc={t('写给编辑的一两句，比如「英文的多选几篇」')}>
          <form
            className="hub"
            onSubmit={(ev) => {
              ev.preventDefault()
              setEd({ prompt: prompt.trim() }, t('要求记下了'))
            }}
          >
            <input className="field" value={prompt} onChange={(ev) => setPrompt(ev.target.value)} data-testid="ed-prompt-input" />
            <button className="btn sec sm" type="submit" disabled={prompt.trim() === e.prompt}>
              {t('存')}
            </button>
          </form>
        </Row>
      </Group>
      <Group title={t('口味')}>
        <Row id="dislikes" label={t('不想看这类')} desc={e.dislikes.length ? t('点过 {n} 次，最近一次：{x}', { n: e.dislikes.length, x: e.dislikes[e.dislikes.length - 1]! }) : t('今日一版里悬停一条点「不想看这类」，下一版少选这类')}>
          {e.dislikes.length > 0 && (
            <button className="btn sec sm" onClick={() => setEd({ dislikes: [] }, t('口味清空了'))}>
              {t('清空')}
            </button>
          )}
        </Row>
        <Row id="less" label={t('这个源少给我')} desc={s.less.length ? t('{n} 个源：分拣时排在后面，今日一版少选', { n: s.less.length }) : t('分拣台里按 M 记下')}>
          {s.less.length > 0 && (
            <button className="btn sec sm" onClick={() => change({ less: [] }, { less: s.less }, t('都恢复了'))}>
              {t('都恢复')}
            </button>
          )}
        </Row>
      </Group>
    </>
  )
}

function LookPage() {
  const { state, dark, themes } = useData()
  const change = useChange()
  const s = state!.settings
  const own = s.appearance
  const lang = state!.lang
  const all = allSkins(themes.map(themeInfo))
  const name = (id: string) => {
    const k = all.find((x) => x.id === id)
    return !k ? id : k.imported || lang === 'zh' ? k.name : (SKIN_EN[k.id] ?? k.name)
  }
  const skins: LookSkin[] = [...SKINS.map((k) => ({ id: k.id, tab: k.tab, tone: k.tone, name: name(k.id), note: lang === 'zh' ? k.note : '' })), ...themes.map((th) => ({ id: th.id, tab: th.tab, tone: th.tone, name: th.name, note: th.source, imported: true }))]
  const active = skinOf(activeSkin({ ...state!.look, homeStyle: 'a', homeWinBg: false, winBgFile: null }, dark), all)
  const now = own.followSystem ? (dark ? own.night : own.day) : own.skin
  const setLookTo = (next: Appearance, hint: string) => change({ appearance: next }, { appearance: own }, hint)
  return (
    <>
      <Group title="" label={t('外观跟谁')}>
        <Row id="followNotes" label={t('跟画布笔记')} desc={s.followNotes ? t('主题、界面风格、窗口背景和画布笔记一样 · 现在：{skin}', { skin: name(active.id) }) : t('主题、界面风格、窗口背景和画布笔记一样')}>
          <Toggle on={s.followNotes} label={t('跟画布笔记')} onChange={(v) => change({ followNotes: v }, { followNotes: !v }, v ? on(t('跟画布笔记')) : off(t('跟画布笔记')))} />
        </Row>
      </Group>
      {!s.followNotes && (
        <div className="sa-keep">
          <AppearancePage
            text={{
              theme: t('主题'),
              themeHint: t('点一张换上'),
              themeHintSys: t('跟着系统时：点浅色的换白天那套，点深色的换夜里那套'),
              light: t('浅色'),
              dark: t('深色'),
              imported: t('导入的 VS Code 主题'),
              day: t('白天'),
              night: t('夜里'),
              follow: t('跟着系统换浅深'),
              dayUse: t('白天用'),
              nightUse: t('夜里用'),
              frame: t('界面风格'),
              frameHint: t('两种都是画布笔记的样子'),
              winBg: t('窗口背景'),
              winBgHintA: t('照 VS Code 时只在标题栏和两条图标栏透出来'),
              winBgHintB: t('浮岛书桌时铺满整个窗口'),
            }}
            skins={skins}
            current={now}
            followSystem={own.followSystem}
            day={own.day}
            night={own.night}
            onPick={(k) => {
              if (now === k.id) return
              setLookTo(own.followSystem ? (k.tone === 'light' ? { ...own, day: k.id } : { ...own, night: k.id }) : { ...own, skin: k.id }, t('主题换成了{name}', { name: k.name }))
            }}
            onFollow={(v) => setLookTo(v ? { ...own, followSystem: true } : { ...own, followSystem: false, skin: now }, v ? on(t('跟着系统换浅深')) : off(t('跟着系统换浅深')))}
            onDay={(day) => setLookTo({ ...own, day }, t('白天用{name}', { name: name(day) }))}
            onNight={(night) => setLookTo({ ...own, night }, t('夜里用{name}', { name: name(night) }))}
            frame={{
              value: own.frame,
              pv: `url("${aurora}")`,
              a: { name: t('照 VS Code'), note: t('平的，细线分隔') },
              b: { name: t('浮岛书桌'), note: t('背景图铺满，圆角磨砂面板') },
              onChange: (frame) => setLookTo({ ...own, frame }, frame === 'a' ? t('界面风格换成了照 VS Code') : t('界面风格换成了浮岛书桌')),
            }}
            winBg={{
              value: own.winBg === 'custom' ? 'aurora' : own.winBg,
              options: [
                { id: 'wall', name: t('主题渐变'), bg: 'var(--wall-glow), var(--wall-base)' },
                { id: 'none', name: t('纯色'), bg: 'var(--title)' },
                { id: 'aurora', name: t('极光'), bg: `url("${aurora}") center/cover` },
                { id: 'cave', name: t('冰洞'), bg: `url("${cave}") center/cover` },
              ],
              onChange: (winBg) => setLookTo({ ...own, winBg }, t('窗口背景换了')),
            }}
            glass={{
              text: { label: t('面板透明度'), solid: t('不透'), clear: t('最透'), value: (n) => `${n}`, def: t('默认'), reset: t('回到默认'), on: t('浮岛书桌配背景图时，三栏透出背景'), off: t('选浮岛书桌和一张背景图时才有') },
              value: own.glassLevel,
              enabled: panelsGlass(own),
              onChange: (glassLevel) => setLookTo({ ...own, glassLevel }, t('面板透明度换成了 {n}', { n: glassLevel })),
            }}
          />
        </div>
      )}
    </>
  )
}

function FetchPage() {
  const { state } = useData()
  const said = useSaid()
  const f = state!.fetch
  const [hub, setHub] = useState(f.rsshubBase)
  useEffect(() => setHub(f.rsshubBase), [f.rsshubBase])
  const setFetch = async (p: { rsshubBase?: string; defaultIntervalMin?: number }, hint: string, back: { rsshubBase?: string; defaultIntervalMin?: number }) => {
    try {
      setState(await api.setFetch(p))
      said.saved(hint, () => void api.setFetch(back).then(setState))
    } catch (e) {
      said.say(errText(e))
    }
  }
  return (
    <>
      <Group title={t('多久抓一次')}>
        <Row id="refresh" label={t('每个源多久抓一轮')} desc={t('软件开着时在这台 Mac 上抓，没变的源只问一句（大多回 304）；睡醒补抓到点的')}>
          <Sel
            label={t('每个源多久抓一轮')}
            value={f.defaultIntervalMin}
            options={REFRESH_CHOICES.map((m) => [m, m < 60 ? t('{n} 分钟', { n: m }) : t('{n} 小时', { n: m / 60 })] as const)}
            onChange={(m) => void setFetch({ defaultIntervalMin: m }, t('每个源 {n} 分钟抓一轮', { n: m }), { defaultIntervalMin: f.defaultIntervalMin })}
          />
        </Row>
      </Group>
      <Group title={t('RSSHub')}>
        <Row id="rsshub" label={t('RSSHub 地址')} desc={t('B 站、微博、X 这类源经它抓（rsshub:// 开头的）。填你自己的，比如 NAS 上那台；公共的 rsshub.app 常回 403')}>
          <form
            className="hub"
            onSubmit={(e) => {
              e.preventDefault()
              void setFetch({ rsshubBase: hub }, hub.trim() ? t('RSSHub 换成了 {url}', { url: hub.trim() }) : t('RSSHub 地址清空了'), { rsshubBase: f.rsshubBase })
            }}
          >
            <input className="field" value={hub} placeholder="http://192.168.1.10:1200" onChange={(e) => setHub(e.target.value)} data-testid="rsshub-input" />
            <button className="btn sec sm" type="submit" disabled={hub.trim() === f.rsshubBase} data-testid="rsshub-save">
              {t('存')}
            </button>
          </form>
        </Row>
      </Group>
      <Group title={t('导入导出')}>
        <Row id="opml" label={t('OPML')} desc={t('从 Folo、Reeder、NetNewsWire 导出的 .opml：订阅和文件夹原样进来')}>
          <span className="row-btns">
            <button className="btn sec sm" onClick={() => void api.importOpml().then((r) => r && said.say(t('导入了 {n} 个源', { n: r.added.length })))}>
              {t('导入…')}
            </button>
            <button className="btn sec sm" onClick={() => void api.exportOpml().then((p) => p && said.say(t('导出到 {file}', { file: p })))}>
              {t('导出…')}
            </button>
          </span>
        </Row>
      </Group>
    </>
  )
}

function VaultPage() {
  const { state } = useData()
  const said = useSaid()
  const change = useChange()
  const v = state!.vault
  const s = state!.settings
  const [folder, setFolder] = useState(s.saveFolder)
  useEffect(() => setFolder(s.saveFolder), [s.saveFolder])
  return (
    <>
      <Group title={t('画布笔记的库')}>
        <Row id="vault" label={v.path ? v.path.replace(/^\/Users\/[^/]+/, '~') : t('还没有库')} desc={v.from === 'notes' ? t('跟画布笔记现在用的这个库') : v.from === 'chosen' ? t('自己选的') + (v.notesVault ? t('（画布笔记现在用：{p}）', { p: v.notesVault.replace(/^\/Users\/[^/]+/, '~') }) : '') : t('没找到画布笔记的库：选一个文件夹，存进去的就是普通 Markdown')}>
          <span className="row-btns">
            <button
              className="btn sec sm"
              data-testid="choose-vault"
              onClick={() =>
                void api.chooseVault().then(
                  (st) => st && (setState(st), said.say(t('库换成了 {p}', { p: st.vault.path ?? '' }))),
                  (e) => said.say(errText(e)),
                )
              }
            >
              {t('换一个…')}
            </button>
            {v.from === 'chosen' && v.notesVault && (
              <button className="btn ghost sm" onClick={() => void api.followNotesVault().then((st) => (setState(st), said.say(t('跟画布笔记的库了'))))}>
                {t('跟画布笔记')}
              </button>
            )}
          </span>
        </Row>
        {v.path && (
          <Row id="vaultGit" label={t('Git')} desc={v.git ? t('这个库是 Git 仓库：存进去一篇是一次提交，能撤回') : t('这个库不是 Git 仓库：存进去的照样能撤回（挪进库里的回收）')} info />
        )}
      </Group>
      <Group title={t('存进画布笔记')}>
        <Row id="saveFolder" label={t('默认放哪')} desc={t('库里的文件夹；同一个源下次先选上次存的地方')}>
          <form
            className="hub"
            onSubmit={(e) => {
              e.preventDefault()
              const f = cleanFolder(folder)
              setFolder(f)
              change({ saveFolder: f }, { saveFolder: s.saveFolder }, t('默认存进「{f}」', { f }))
            }}
          >
            <input className="field" value={folder} placeholder={DEFAULT_FOLDER} onChange={(e) => setFolder(e.target.value)} data-testid="save-folder-input" />
            <button className="btn sec sm" type="submit" disabled={folder === s.saveFolder} data-testid="save-folder-save">
              {t('存')}
            </button>
          </form>
        </Row>
      </Group>
    </>
  )
}

function AiPage() {
  const said = useSaid()
  const [ai, setAi] = useState<ChatAiState | null>(null)
  const load = () => void api.aiEngines().then(setAi)
  useEffect(load, [])
  const set = (p: { engine: string; model?: string; effort?: string } | null, name: string) => void api.aiSetPick(p).then(() => (load(), said.say(t('AI 换成了 {name}', { name }))))
  if (!ai) return null
  return (
    <Group title={t('摘要和问这篇')}>
      <Row id="aiPick" label={t('用哪一家')} desc={t('没选过时跟画布笔记 设置 › AI 里「AI 对话」那一行；第一批只接本机命令行（Claude Code、Codex、Gemini、OpenCode）')}>
        <AiPicker
          look="box"
          ids={{ family: 'set-ai-family', model: 'set-ai-model', effort: 'set-ai-effort' }}
          familyMenu={t('用哪一家')}
          familyHead={t('摘要和问这篇用哪一家')}
          label={t('AI')}
          families={ai.engines.map(engineFamily)}
          value={{ family: ai.chat.engine, ...(ai.chat.model !== undefined ? { model: ai.chat.model } : {}), ...(ai.chat.effort ? { effort: ai.chat.effort } : {}) }}
          unsetEffort={{ label: t('默认档'), note: t('用这一家自己的默认') }}
          onFamily={(id) => set(id ? { engine: id } : null, id ? (ai.engines.find((e) => e.id === id)?.label ?? id) : t('跟画布笔记'))}
          onModel={(model) => set({ engine: ai.chat.engine, model, ...(ai.chat.effort ? { effort: ai.chat.effort } : {}) }, model || t('默认模型'))}
          onEffort={(effort) => set({ engine: ai.chat.engine, ...(ai.chat.model !== undefined ? { model: ai.chat.model } : {}), ...(effort ? { effort } : {}) }, effort ?? t('默认档'))}
        />
      </Row>
    </Group>
  )
}

/** 设置 › 软件家族：和画布笔记、画布今日同一个页面（@cn/design/settings FamilyPage）、同一份名单；画布订阅还没有联动开关，全列在「家族里还有」 */
function FamilySettings({ onGo }: { onGo(row: string): void }) {
  const s = useFamily()
  const lang = useData().state!.lang
  useEffect(() => {
    void recheckFamily()
    const f = () => void recheckFamily()
    window.addEventListener('focus', f)
    return () => window.removeEventListener('focus', f)
  }, [])
  const view = useMemo(() => (s ? familyView({ host: 'canvas-feeds', hostVersion: s.version, list: s.list, installed: s.installed, links: s.links, knows: [], lang, vault: s.vault }) : null), [s, lang])
  if (!view) return null
  return (
    <FamilyPage
      view={view}
      icons={FAMILY_ICONS}
      text={{
        linked: t('能和画布订阅接上的'),
        linkedNote: t('开关存在库里，两边看到的是同一个'),
        more: t('家族里还有'),
        moreNote: t('暂时不和画布订阅联动'),
        installed: (v) => (v ? t('已装 {v}', { v }) : t('已装')),
        open: t('打开'),
        download: t('下载'),
        waiting: t('等你装好'),
        recheck: t('装好了，再看一下'),
        after: t('装了以后能开'),
        update: (name) => t('先更新{name}', { name }),
        novault: t('先选一个库'),
        source: s?.checkedAt ? t('名单每天从 apps.us-cloud.uk 看一次有没有新软件（上次 {w}），没网时用软件里带的那份', { w: ago(s.checkedAt, Date.now(), lang) }) : t('名单每天从 apps.us-cloud.uk 看一次有没有新软件，没网时用软件里带的那份'),
        hub: t('去总站看看'),
        opened: (name) => t('打开了{name}', { name }),
        openFailed: (name) => t('没打开{name}：它不在原来的地方了，要用再下载一次', { name }),
        downloadOpened: (name, url) => t('在浏览器里打开了{name}的下载页：{url}', { name, url }),
        found: (name, version) => t('认出来了：{name} {v}已装', { name, v: version ?? '' }),
        notYet: (name) => t('还没认出{name}：装进「应用程序」以后再点一下', { name }),
      }}
      onToggle={(id, on) => setFamilyLink(id, on)}
      onOpen={async (id) => {
        const ok = await window.cnFamily.open(id)
        if (!ok) await loadFamily()
        return ok
      }}
      onDownload={(id) => void window.cnFamily.download(id)}
      onRecheck={async (id) => (await recheckFamily()).installed[id] ?? null}
      onGo={onGo}
      onHub={() => void window.cnFamily.hub()}
    />
  )
}
