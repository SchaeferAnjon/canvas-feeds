/**
 * 两个对话框：订阅（粘网址、源地址、rsshub:// 路由；放进哪个文件夹；从 OPML 导入、导出）和存进画布笔记（放哪、带什么、会写成什么样）。
 */
import { useEffect, useMemo, useState } from 'react'
import { t } from '../shared/i18n'
import { cleanFolder, folderFor } from '../shared/settings'
import type { ArticleRow, DiscoverResult, Feed, SaveChoice, SearchHit } from '../shared/types'
import { api, errText } from './api'
import { reloadFeeds, useData } from './store'
import { Check, Ic } from './ui'

function Dlg(p: { title: string; icon: 'rss' | 'save'; sub?: string; onClose(): void; children: React.ReactNode; foot: React.ReactNode; wide?: boolean; testId: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [p])
  return (
    <div className="scrim" onMouseDown={p.onClose}>
      <div className={'dlg' + (p.wide ? ' wide' : '')} role="dialog" aria-label={p.title} data-testid={p.testId} onMouseDown={(e) => e.stopPropagation()}>
        <div className="hd">
          <Ic n={p.icon} s={16} />
          <h3>{p.title}</h3>
          {p.sub && <span className="t3 sm">{p.sub}</span>}
          <span className="sp" />
          <button className="ib" aria-label={t('关闭')} onClick={p.onClose}>
            <Ic n="close" />
          </button>
        </div>
        <div className="bd">{p.children}</div>
        <div className="ft">{p.foot}</div>
      </div>
    </div>
  )
}

export function AddFeedDialog(p: { onClose(): void; say(m: string): void; onAdded(id: string): void }) {
  const { folders, state } = useData()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<DiscoverResult | null>(null)
  const [folder, setFolder] = useState<string | null>(folders[0]?.id ?? null)
  const [newFolder, setNewFolder] = useState<string | null>(null)
  const find = async () => {
    const v = q.trim()
    if (!v) return
    setBusy(true)
    try {
      setFound(await api.discover(v))
    } catch (e) {
      setFound({ input: v, candidates: [], error: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  const sub = async (url: string) => {
    setBusy(true)
    try {
      let folderId = folder
      if (newFolder !== null && newFolder.trim()) folderId = (await api.addFolder(newFolder.trim())).id
      const f = await api.subscribe({ url, folderId })
      await reloadFeeds()
      p.say(t('已订阅「{name}」', { name: f.title }))
      p.onAdded(f.id)
      p.onClose()
    } catch (e) {
      p.say(t('没订上：{why}', { why: errText(e) }))
    } finally {
      setBusy(false)
    }
  }
  const opml = async () => {
    try {
      const r = await api.importOpml()
      if (!r) return
      await reloadFeeds()
      p.say(t('导入了 {n} 个源，{old} 个本来就订了，{bad} 个读不出来', { n: r.added.length, old: r.existing.length, bad: r.failed.length }))
      p.onClose()
    } catch (e) {
      p.say(errText(e))
    }
  }
  const noHub = !state?.fetch.rsshubBase
  return (
    <Dlg
      title={t('订阅')}
      icon="rss"
      testId="add-dialog"
      onClose={p.onClose}
      foot={
        <>
          <button className="btn sec" data-testid="import-opml" onClick={() => void opml()}>
            <Ic n="cloud-download" s={13} />
            {t('从 Folo / OPML 导入')}
          </button>
          <button className="btn ghost" onClick={() => void api.exportOpml().then((f) => f && p.say(t('导出到 {file}', { file: f.split('/').pop() ?? f })))}>
            {t('导出 OPML')}
          </button>
          <span className="sp" />
          <button className="btn sec" onClick={p.onClose}>
            {t('关闭')}
          </button>
        </>
      }
    >
      <form
        className="find"
        onSubmit={(e) => {
          e.preventDefault()
          void find()
        }}
      >
        <input className="field" autoFocus value={q} placeholder={t('网址、RSS 地址，或 rsshub://bilibili/user/video/…')} onChange={(e) => setQ(e.target.value)} data-testid="add-input" />
        <button type="submit" className="btn pri" disabled={busy || !q.trim()} data-testid="add-find">
          {busy && !found ? t('正在找…') : t('找源')}
        </button>
      </form>
      <div className="lab">{t('粘一个网页、源地址或 RSSHub 路由；OPML 文件在下面导入。没有数量上限。')}</div>
      {found?.error && !found.candidates.length && <div className="err">{found.error}</div>}
      {found?.candidates.map((c) => (
        <div className="found" key={c.url} data-testid="candidate">
          <Ic n="rss" s={20} />
          <div className="fi">
            <b>{c.title || c.url}</b>
            <span className="t3 sm"> · {({ article: t('文章'), social: t('社交'), picture: t('图片'), video: t('视频'), audio: t('音频') } as const)[c.kind]}</span>
            <br />
            <code>{c.url}</code>
            {c.needsRsshub && noHub && <div className="warn sm">{t('要先在 设置 › 抓取 填你的 RSSHub 地址')}</div>}
            {c.hint && (
              <div className="t3 sm" data-testid="candidate-hint">
                {t(c.hint)}
              </div>
            )}
          </div>
          {c.subscribedAs ? (
            <span className="t3 sm">{t('已经订了')}</span>
          ) : (
            <button className="btn pri sm" disabled={busy} data-testid="subscribe" onClick={() => void sub(c.url)}>
              {t('订阅')}
            </button>
          )}
        </div>
      ))}
      <div className="lab">{t('放进哪个文件夹')}</div>
      <div className="seg">
        {folders.map((d) => (
          <button key={d.id} className={folder === d.id && newFolder === null ? 'on' : ''} onClick={() => (setFolder(d.id), setNewFolder(null))}>
            <Ic n="folder" s={12} />
            {d.name}
          </button>
        ))}
        <button className={folder === null && newFolder === null ? 'on' : ''} onClick={() => (setFolder(null), setNewFolder(null))}>
          {t('不放')}
        </button>
        {newFolder === null ? (
          <button onClick={() => setNewFolder('')} data-testid="new-folder">
            <Ic n="add" s={11} />
            {t('新建')}
          </button>
        ) : (
          <input className="field mini" autoFocus placeholder={t('文件夹名')} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} data-testid="new-folder-name" />
        )}
      </div>
    </Dlg>
  )
}

/** ⌘K：搜这台 Mac 上抓到的所有文章（标题、摘要、正文），回车开第一条 */
export function SearchPop(p: { onClose(): void; onPick(row: ArticleRow): void }) {
  const { feeds } = useData()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [at, setAt] = useState(0)
  useEffect(() => {
    const v = q.trim()
    if (!v) return setHits([])
    let live = true
    const h = setTimeout(() => void api.search(v).then((r) => live && (setHits(r), setAt(0))), 120)
    return () => {
      live = false
      clearTimeout(h)
    }
  }, [q])
  const pick = (h: SearchHit | undefined) => h && (p.onPick(h.row), p.onClose())
  return (
    <div className="scrim top" onMouseDown={p.onClose}>
      <div className="pal" role="dialog" aria-label={t('搜索')} data-testid="search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-in">
          <Ic n="search" s={16} />
          <input
            autoFocus
            value={q}
            placeholder={t('搜这台 Mac 上抓到的文章')}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') p.onClose()
              if (e.key === 'ArrowDown') (e.preventDefault(), setAt((a) => Math.min(hits.length - 1, a + 1)))
              if (e.key === 'ArrowUp') (e.preventDefault(), setAt((a) => Math.max(0, a - 1)))
              if (e.key === 'Enter') pick(hits[at])
            }}
            data-testid="search-input"
          />
        </div>
        {q.trim() && (
          <div className="pal-list">
            {!hits.length && <div className="t3 pal-none">{t('没搜到')}</div>}
            {hits.map((h, i) => (
              <button key={h.row.id} className={'pal-row' + (i === at ? ' on' : '')} onMouseEnter={() => setAt(i)} onClick={() => pick(h)}>
                <b>{h.row.title}</b>
                <span className="t3 sm">
                  {feeds.find((f) => f.id === h.row.feedId)?.title ?? ''} ·{' '}
                  {h.snippet.split(/[⟪⟫]/).map((x, k) => (k % 2 ? <mark key={k}>{x}</mark> : x))}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function SaveDialog(p: { row: ArticleRow; feed: Feed | undefined; onClose(): void; onSaved(r: { path: string; commit: string | null }): void; say(m: string): void }) {
  const { state } = useData()
  const s = state!.settings
  const vault = state!.vault
  const [folders, setFolders] = useState<string[]>([])
  const [choice, setChoice] = useState<SaveChoice>({ folder: folderFor(s, p.row.feedId, p.feed?.kind), full: p.feed?.kind !== 'video' && p.feed?.kind !== 'picture', summary: true, highlights: true })
  const [other, setOther] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ path: string; markdown: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [hasSummary, setHasSummary] = useState(false)
  useEffect(() => void api.vaultFolders().then(setFolders), [])
  useEffect(() => void api.article(p.row.id).then((d) => setHasSummary(!!d?.summary)), [p.row.id])
  const opts = useMemo(() => [...new Set([folderFor(s, p.row.feedId, p.feed?.kind), ...s.recentFolders, s.saveFolder, '收件箱', ...folders.filter((f) => !f.includes('/')).slice(0, 6)])].slice(0, 8), [folders, s, p.row.feedId])
  const eff: SaveChoice = { ...choice, folder: other !== null ? cleanFolder(other) : choice.folder, summary: choice.summary && hasSummary }
  const key = JSON.stringify(eff)
  useEffect(() => {
    if (!vault.path) return
    let live = true
    const h = setTimeout(
      () =>
        void api.previewSave(p.row.id, eff).then(
          (r) => live && (setPreview(r), setErr(null)),
          (e) => live && setErr(errText(e)),
        ),
      120,
    )
    return () => {
      live = false
      clearTimeout(h)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, vault.path])
  const save = async () => {
    if (busy || !vault.path) return
    setBusy(true)
    try {
      const r = await api.save(p.row.id, eff)
      p.onClose()
      p.onSaved(r)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') (e.preventDefault(), void save())
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  })
  return (
    <Dlg
      title={t('存进画布笔记')}
      icon="save"
      sub={vault.path ? t('库：{name}', { name: vault.path.split('/').pop() ?? '' }) : undefined}
      testId="save-dialog"
      wide
      onClose={p.onClose}
      foot={
        <>
          <span className="t3 sm note">{vault.git ? t('写成画布笔记的剪藏格式，一次 Git 提交，能撤回') : t('写成画布笔记的剪藏格式（这个库不是 Git 仓库，撤回时挪进库里的回收）')}</span>
          <button className="btn sec" onClick={p.onClose}>
            {t('取消')}
          </button>
          <button className="btn pri" disabled={busy || !vault.path || !!err} onClick={() => void save()} data-testid="save-ok">
            {busy ? t('正在存…') : t('存进去 ⌘S')}
          </button>
        </>
      }
    >
      {!vault.path ? (
        <div className="err">
          {t('还没有画布笔记的库。')}
          <button className="lnk" onClick={() => (p.onClose(), window.dispatchEvent(new CustomEvent('fe:open-settings', { detail: 'vault' })))}>
            {t('去 设置 › 库 选一个')}
          </button>
        </div>
      ) : (
        <>
          <div className="lab">{t('放哪（按你上次存这个源的地方先选好）')}</div>
          <div className="seg" data-testid="save-folders">
            {opts.map((d) => (
              <button key={d} className={other === null && choice.folder === d ? 'on' : ''} onClick={() => (setOther(null), setChoice({ ...choice, folder: d }))}>
                <Ic n="folder" s={12} />
                {d}
              </button>
            ))}
            {other === null ? (
              <button onClick={() => setOther(choice.folder)} data-testid="save-other">
                <Ic n="edit" s={11} />
                {t('别的…')}
              </button>
            ) : (
              <input className="field mini" autoFocus value={other} placeholder={t('库里的文件夹，比如 阅读/本周')} onChange={(e) => setOther(e.target.value)} data-testid="save-other-input" />
            )}
          </div>
          <Check on={choice.full} label={t('带全文和图片（图片下到这篇的附件文件夹）')} onChange={(v) => setChoice({ ...choice, full: v })} testId="ck-full" />
          <Check on={choice.summary && hasSummary} label={hasSummary ? t('带 AI 摘要（写成 AI 总结块）') : t('带 AI 摘要（这篇还没生成）')} onChange={(v) => hasSummary && setChoice({ ...choice, summary: v })} testId="ck-summary" />
          <Check on={choice.highlights} label={t('带我的划线和想法（{n} 处）', { n: p.row.highlightCount })} onChange={(v) => setChoice({ ...choice, highlights: v })} testId="ck-hls" />
          <div className="lab">{preview ? t('会写成这样：{path}', { path: preview.path }) : t('会写成这样')}</div>
          {err ? <div className="err">{err}</div> : <pre className="md" data-testid="save-preview">{preview?.markdown ?? '…'}</pre>}
        </>
      )}
    </Dlg>
  )
}
