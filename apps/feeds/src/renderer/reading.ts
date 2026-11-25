/**
 * 阅读视图正文上的几件事（在画好的 DOM 上做）：给每一段编号（AI 回答里「第 N 段」、交给 AI 的段号都是它）、
 * 选中一段记成划线的定位（原文加前后各 32 个字，照 W3C TextQuoteSelector，核心包存的就是这个）、把划线画回正文（<mark>）。
 */
import type { Highlight, HighlightAnchor } from '../shared/types'

const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, pre, blockquote, figcaption, dd, dt'

/** 正文里的段：一层一层往里，外面已经算过一段的不再算（引用里的段落算引用这一段） */
export function paraEls(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(BLOCK)]
  return all.filter((el) => {
    let p = el.parentElement
    while (p && p !== root) {
      if (p.matches(BLOCK)) return false
      p = p.parentElement
    }
    return !!el.textContent?.trim()
  })
}

/** 编号写到 data-para 上（从 1 数），交回每段的字 */
export function numberParas(root: HTMLElement): string[] {
  return paraEls(root).map((el, i) => {
    el.dataset.para = String(i + 1)
    return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
  })
}

/** 正文里所有字（按文本节点接起来）和每个文本节点从第几个字开始 */
function textMap(root: HTMLElement): { text: string; nodes: { node: Text; at: number }[] } {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: { node: Text; at: number }[] = []
  let text = ''
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    nodes.push({ node: n as Text, at: text.length })
    text += (n as Text).data
  }
  return { text, nodes }
}

const CTX = 32

/** 选中的那段记成定位：在正文里第几个字到第几个字，前后各 32 个字 */
export function anchorOf(root: HTMLElement, range: Range): HighlightAnchor | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
  const pre = document.createRange()
  pre.selectNodeContents(root)
  pre.setEnd(range.startContainer, range.startOffset)
  const { text } = textMap(root)
  const start = pre.toString().length
  const quote = range.toString()
  if (!quote.trim()) return null
  const end = start + quote.length
  return { quote, prefix: text.slice(Math.max(0, start - CTX), start), suffix: text.slice(end, end + CTX) }
}

/** 定位在正文里的位置：先找前后文都对上的，再找原文对上的；找不到是 null */
export function findAnchor(text: string, a: HighlightAnchor): { start: number; end: number } | null {
  const hits: number[] = []
  for (let i = text.indexOf(a.quote); i >= 0; i = text.indexOf(a.quote, i + 1)) hits.push(i)
  if (!hits.length) return null
  const score = (i: number) => {
    let s = 0
    if (a.prefix && text.slice(Math.max(0, i - a.prefix.length), i) === a.prefix) s += 2
    if (a.suffix && text.slice(i + a.quote.length, i + a.quote.length + a.suffix.length) === a.suffix) s += 2
    return s
  }
  const best = hits.reduce((b, i) => (score(i) > score(b) ? i : b), hits[0]!)
  return { start: best, end: best + a.quote.length }
}

/** 把划线画回正文：每条包成一个或几个 <mark class="hl" data-hl="编号">（跨了几个文本节点就几个）。先去掉以前画的 */
export function paintHighlights(root: HTMLElement, hls: readonly Highlight[]): void {
  for (const m of [...root.querySelectorAll('mark.hl')]) {
    const p = m.parentNode!
    while (m.firstChild) p.insertBefore(m.firstChild, m)
    p.removeChild(m)
    p.normalize()
  }
  for (const h of hls) {
    const { text, nodes } = textMap(root)
    const at = findAnchor(text, h.anchor)
    if (!at) continue
    for (const { node, at: from } of nodes) {
      const to = from + node.data.length
      if (to <= at.start || from >= at.end) continue
      const a = Math.max(at.start, from) - from
      const b = Math.min(at.end, to) - from
      let piece = node
      if (a > 0) piece = piece.splitText(a)
      if (b - a < piece.data.length) piece.splitText(b - a)
      const mark = document.createElement('mark')
      mark.className = 'hl' + (h.note ? ' has-note' : '')
      mark.dataset.hl = h.id
      if (h.note) mark.title = h.note
      piece.parentNode!.insertBefore(mark, piece)
      mark.appendChild(piece)
    }
  }
}

/** 划线在第几段（从 1 数）；找不到是 null */
export function paraOfHighlight(root: HTMLElement, id: string): number | null {
  const m = root.querySelector<HTMLElement>(`mark.hl[data-hl="${CSS.escape(id)}"]`)
  const p = m?.closest<HTMLElement>('[data-para]')
  return p ? Number(p.dataset.para) : null
}
