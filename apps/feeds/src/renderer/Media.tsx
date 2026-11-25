/**
 * 视频、音频、图片的看法（设计页 135 方向 A 的 A2）：
 * - 视频：阅读视图上面一个 16:9 的播放器（源里带视频文件的直接放；YouTube、B 站嵌官方的外链播放器，开在 <webview> 里，
 *   登录态和「原网页」一格同一个分区）；下面「分段」卡：视频简介里写的时间点，点了从那一秒放。
 *   字幕、双语、时刻块是画布笔记看视频那一套：在画布笔记的网页里打开这个视频就有（这里不另做一份）。
 * - 音频：一条播放条。
 * - 图片：PicViewer，图片墙里点开的大图（← → 上一张下一张，esc 关）。
 */
import { useEffect, useRef, useState } from 'react'
import { t, getLang } from '../shared/i18n'
import type { ArticleRow, Feed } from '../shared/types'
import { ago, chaptersOf, clockOf, embedOf } from '../shared/views'
import { api } from './api'
import { AiIc, FeedIcon, Ic } from './ui'

const isVideoFile = (url: string, type?: string) => /^video\//.test(type ?? '') || /\.(mp4|webm|m4v|mov)(\?|$)/i.test(url)
const isAudioFile = (url: string, type?: string) => /^audio\//.test(type ?? '') || /\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(url)

export function Media({ row, feed, text, onAsk, onSave, onWeb }: { row: ArticleRow; feed: Feed | undefined; text: string; onAsk(): void; onSave(): void; onWeb(): void }) {
  const file = row.enclosures.find((e) => isVideoFile(e.url, e.type) || isAudioFile(e.url, e.type))
  const video = feed?.kind === 'video' || (!!file && isVideoFile(file.url, file.type))
  const [start, setStart] = useState(0)
  const [seq, setSeq] = useState(0)
  // 嵌的播放器点了封面才挂上（没点时是封面加播放钮，不是一块黑）
  const [playing, setPlaying] = useState(false)
  const el = useRef<HTMLVideoElement | null>(null)
  useEffect(() => (setStart(0), setSeq(0), setPlaying(false)), [row.id])
  if (!video) return file ? <audio className="player" controls src={file.url} data-testid="audio-player" /> : null
  const embed = file ? null : embedOf(row.url, start)
  const chapters = chaptersOf(text)
  const seek = (s: number) => {
    if (el.current) {
      el.current.currentTime = s
      void el.current.play().catch(() => undefined)
    } else {
      setStart(s)
      setSeq((n) => n + 1)
      setPlaying(true)
    }
  }
  return (
    <div className="media" data-part="视频">
      <div className="vbox" data-testid="video-player">
        {file ? (
          <video ref={el} controls src={file.url} poster={row.imageUrl} />
        ) : embed && playing ? (
          // @ts-expect-error webview 是 Electron 的标签，React 不认
          <webview key={`${row.id}-${seq}`} src={embed} partition="persist:feeds-web" class="wv" data-testid="video-embed" />
        ) : embed ? (
          <button className="vcover" onClick={() => setPlaying(true)} data-testid="video-cover" aria-label={t('播放')}>
            {row.imageUrl && <img src={row.imageUrl} alt="" />}
            <Ic n="play-circle" s={44} />
          </button>
        ) : (
          <button className="vcover" onClick={onWeb} data-tip={t('这个视频嵌不进来：在右栏原网页里放')}>
            {row.imageUrl && <img src={row.imageUrl} alt="" />}
            <Ic n="play-circle" s={44} />
          </button>
        )}
      </div>
      <div className="aicard vparts" data-testid="video-parts">
        <div className="hd">
          <Ic n="list-unordered" s={14} />
          <span>{t('分段')}</span>
          <span className="t3">· {chapters.length ? t('视频简介里写的时间点') : t('简介里没写时间点')}</span>
        </div>
        {chapters.length > 0 && (
          <div className="chs">
            {chapters.map((c) => (
              <button key={c.t} className="ch" data-testid="chapter" onClick={() => seek(c.t)}>
                <span className="tm">{clockOf(c.t)}</span>
                <span className="lb">{c.label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="row2">
          <button className="btn sec sm" onClick={onAsk}>
            <AiIc s={13} />
            {t('问这个视频')}
          </button>
          <button className="btn sec sm" onClick={onSave}>
            <Ic n="save" s={13} />
            {t('存进画布笔记')}
          </button>
        </div>
      </div>
      <p className="t3 sm vnote">{t('字幕、双语、时刻块：在画布笔记的网页里打开这个视频，用的是画布笔记看视频那一套。')}</p>
    </div>
  )
}

/** 图片墙里点开的大图：一篇里的几张图（正文里的，没有就是缩略图），下面标题、来源、动作；← → 上一篇下一篇，esc 关 */
export function PicViewer(p: {
  row: ArticleRow
  feed: Feed | undefined
  onClose(): void
  onStep(d: 1 | -1): void
  onStar(): void
  onLater(): void
  onSave(): void
  onWeb(): void
}) {
  const [imgs, setImgs] = useState<string[]>(p.row.imageUrl ? [p.row.imageUrl] : [])
  const [cap, setCap] = useState('')
  const [k, setK] = useState(0)
  useEffect(() => {
    setK(0)
    setImgs(p.row.imageUrl ? [p.row.imageUrl] : [])
    setCap('')
    let live = true
    void api.article(p.row.id).then((d) => {
      if (!live || !d) return
      const doc = new DOMParser().parseFromString(d.readable.html, 'text/html')
      const srcs = [...doc.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').filter((s) => /^(https?:|data:image\/)/.test(s))
      const all = [...new Set([...srcs, ...(p.row.imageUrl ? [p.row.imageUrl] : [])])]
      if (all.length) setImgs(all)
      setCap((doc.body.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 280))
    })
    return () => {
      live = false
    }
  }, [p.row.id, p.row.imageUrl])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return
      if (e.key === 'Escape') (e.preventDefault(), e.stopImmediatePropagation(), p.onClose())
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopImmediatePropagation()
        p.onStep(e.key === 'ArrowRight' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [p])
  const r = p.row
  return (
    <div className="picv" data-testid="pic-viewer" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <button className="ib nav l" aria-label={t('上一张')} data-tip={t('上一张 ←')} onClick={() => p.onStep(-1)}>
        <Ic n="chevron-left" s={22} />
      </button>
      <div className="stage">
        <div className="big">{imgs[k] ? <img src={imgs[k]} alt={r.title} data-testid="pic-big" /> : <Ic n="file-media" s={40} />}</div>
        {imgs.length > 1 && (
          <div className="strip">
            {imgs.map((s, i) => (
              <button key={s} className={i === k ? 'on' : ''} onClick={() => setK(i)} aria-label={t('第 {n} 张', { n: i + 1 })}>
                <img src={s} alt="" />
              </button>
            ))}
          </div>
        )}
        <div className="pcap">
          <div className="col">
            <div className="tt">{r.title}</div>
            <div className="meta">
              <FeedIcon feed={p.feed} s={13} />
              <span className="src">{p.feed?.title ?? ''}</span>
              <span>·</span>
              <span>{ago(r.publishedAt, Date.now(), getLang())}</span>
            </div>
            {cap && cap !== r.title && <div className="sm">{cap}</div>}
          </div>
          <div className="acts">
            <button className="act" data-tip={t('关闭 esc')} aria-label={t('关闭')} data-testid="pic-close" onClick={p.onClose}>
              <Ic n="close" s={14} />
            </button>
          </div>
        </div>
      </div>
      <button className="ib nav r" aria-label={t('下一张')} data-tip={t('下一张 →')} onClick={() => p.onStep(1)}>
        <Ic n="chevron-right" s={22} />
      </button>
    </div>
  )
}
