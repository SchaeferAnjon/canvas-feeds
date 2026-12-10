/**
 * AI：文章的摘要卡、右栏问这篇（共用包 @cn/ai-engines 起这台 Mac 上的命令行，和画布笔记同一张引擎表）。
 * - 用哪家：设置 › AI 里选过的（settings.ai）；没选过跟画布笔记 设置 › AI 里「AI 对话」那一行（读它的 userData/ai/settings.json，只读）。
 * - 只问不动手：不给工具、不开全能模式；文章正文、划线放进这一问里交过去（太长截到 14000 字）。
 * - 第一批只接本机命令行（Claude Code、Codex、Gemini、OpenCode）；API Key、本机模型那几家第二批（借画布笔记的 Key 要钥匙串弹窗，先不做）。
 * FE_AI_FAKE=1（画布笔记的 CN_AI_FAKE=1 也认）：命令行换成假的（照问的话答固定的几句，照样一个字一个字流过来），各家都当装好了；FE_AI_FAKE_MS 是假装想多久。
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEngines, type Engine, type EngineRun } from '@cn/ai-engines'
import { type AiPick, ALL_IDS, CLAUDE_DEFAULT, type EngineId, fitPick, INITIAL_PREFS, isCli, isEngineId, normalizePick, normalizePrefs, pickLabel, resolvePick } from '@cn/ai-engines/shared'
import type { Highlight } from '../shared/types'

export const FAKE = () => process.env.FE_AI_FAKE === '1' || process.env.CN_AI_FAKE === '1'

/** 交给 AI 的正文最多多少字 */
const MAX_TEXT = 14_000

export const SUMMARY_SYSTEM = `你是一个阅读助手，替用户先读一篇文章。只用文章里的内容，写 3 到 5 条要点，每条一行、以「- 」开头、不超过 60 个字；
用文章的语言之外的读者也看得懂的中文写；不加标题、不加开场白和结尾，不用加粗。`

export const CHAT_SYSTEM = `你在帮用户读一篇订阅来的文章（下面给了正文，每段前面是段号 [1] [2] …，还有用户划的线和想法）。
用中文回答，先给结论，短一点；说到文章里的某处时写「第 N 段」（N 是段号），用户点了能跳过去。
文章里没有的事照实说没写到；你自己补的背景知识说明是背景。不要编造链接。`

/** 对照翻译：一段一段翻，原样带回段号 */
export const TRANSLATE_SYSTEM = `你是翻译。把用户给的每一段翻成{lang}，一段一行，行首照抄原来的段号，写成「[段号] 译文」；
不加解释、不合并、不拆段、不漏段；专有名词、代码、网址照抄；原文已经是{lang}的那段照抄原文。`

/** 选中一段翻译 */
export const TRANSLATE_SEL_SYSTEM = `你是翻译。把用户选中的这段翻成{lang}，只给译文，不加解释。`

export const langWord = (target: 'zh' | 'en') => (target === 'zh' ? '简体中文' : '英文')

/** 对照翻译交给 AI 的：一段一行带段号 */
export const translatePrompt = (paras: readonly { n: number; text: string }[]) => paras.map((p) => `[${p.n}] ${p.text.replace(/\s+/g, ' ').trim()}`).join('\n')

/** AI 回的译文：认「[段号] 译文」开头的行，接着的几行（没段号的）算同一段 */
export function parseTranslated(text: string): Record<number, string> {
  const out: Record<number, string> = {}
  let cur: number | null = null
  for (const raw of text.split('\n')) {
    const l = raw.trim()
    if (!l) continue
    const m = /^\[(\d{1,4})\]\s*(.*)$/.exec(l)
    if (m) {
      cur = Number(m[1])
      out[cur] = m[2]!.trim()
    } else if (cur !== null) out[cur] = (out[cur] ? out[cur] + ' ' : '') + l
  }
  return out
}

/** 文章交给 AI 的那一份：标题、来源、正文一段一段（段号和阅读视图上的一样，界面数好了交过来） */
export interface ArticleText {
  title: string
  site?: string
  byline?: string
  paras: string[]
}

/** 正文一段一段、带段号（AI 回答里的「第 N 段」照它数，和阅读视图的段号一样）；太长截掉后面 */
export function numbered(paras: readonly string[]): string {
  const out: string[] = []
  let n = 0
  for (const [i, p] of paras.entries()) {
    const line = `[${i + 1}] ${p.trim()}`
    n += line.length
    if (n > MAX_TEXT) {
      out.push('……（后面太长，没给）')
      break
    }
    out.push(line)
  }
  return out.join('\n')
}

export function summaryPrompt(a: ArticleText): string {
  return `标题：${a.title}\n${a.site ? `来源：${a.site}\n` : ''}${a.byline ? `作者：${a.byline}\n` : ''}\n正文：\n${numbered(a.paras)}`
}

export function chatPrompt(a: ArticleText, hls: readonly Highlight[], history: readonly { role: string; text: string }[], q: string, quote?: string): string {
  const parts = [`文章：《${a.title}》\n${numbered(a.paras)}`]
  if (hls.length) parts.push(`用户的划线：\n${hls.map((h) => `- 「${h.anchor.quote}」${h.note ? ` 想法：${h.note}` : ''}`).join('\n')}`)
  if (history.length) parts.push(`前面的对话：\n${history.map((m) => `${m.role === 'user' ? '用户' : 'AI'}：${m.text}`).join('\n')}`)
  parts.push(`${quote ? `用户选中的那段：「${quote}」\n` : ''}用户现在问：${q}`)
  return parts.join('\n\n')
}

/** AI 回的要点：认「- 」「• 」「1. 」开头的行；一条都没有就按句子切 */
export function parsePoints(text: string): string[] {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const bullets = lines.filter((l) => /^([-*•]|\d+[.、)])\s*/.test(l)).map((l) => l.replace(/^([-*•]|\d+[.、)])\s*/, '').replace(/\*\*/g, '').trim())
  const got = bullets.length ? bullets : lines.join(' ').split(/(?<=[。！？.!?])\s*/).filter((s) => s.trim().length > 4)
  return got.slice(0, 6)
}

/** 假的命令行（e2e）：照问的话答，一小段一小段流过来 */
function fakeEngine(id: EngineId): Engine {
  return {
    id,
    label: id,
    // ui-text-keep-start：测试用的假 AI 回的话（样本内容，不是界面字）
    async run(r: EngineRun) {
      const wait = Number(process.env.FE_AI_FAKE_MS ?? 300)
      const title = /标题：(.+)/.exec(r.prompt)?.[1] ?? /文章：《(.+?)》/.exec(r.prompt)?.[1] ?? '这篇'
      const q = /用户现在问：(.+)$/s.exec(r.prompt)?.[1]?.trim() ?? ''
      const text = r.system.startsWith('你是一份个人报纸的编辑')
        ? fakeEdition(r.prompt)
        : r.system.startsWith('你在替读者把一个高产订阅源')
          ? JSON.stringify({ title: '这几篇主要在讲本机抓取', points: ['条件请求让一轮很快', '存进笔记的才进库'], picks: [...r.prompt.matchAll(/^\[([^\]]+)\] /gm)].slice(0, 1).map((m) => ({ id: m[1], why: '数字最具体' })) })
        : r.system.startsWith('你是翻译。把用户给的每一段')
          ? r.prompt
              .split('\n')
              .map((l) => /^\[(\d+)\] (.*)$/.exec(l))
              .filter((m): m is RegExpExecArray => !!m)
              .map((m) => `[${m[1]}] （译）${m[2]!.slice(0, 12)}`)
              .join('\n')
          : r.system.startsWith('你是翻译。把用户选中的')
            ? `（译）${r.prompt.slice(0, 20)}`
            : r.system === SUMMARY_SYSTEM
          ? `- 《${title}》讲的第一件事：本机抓取不要服务器\n- 第二件：条件请求大多回 304，一轮很快\n- 第三件：存进笔记的那一篇才进库`
          : q.includes('（测试：AI 出错）')
            ? ''
            : `（假 AI）你问的是「${q.slice(0, 30)}」。这篇的核心论点在第 1 段，例子在第 2 段。`
      if (!text) throw new Error('Claude Code 退出了（1）：测试用的失败')
      for (const piece of text.match(/.{1,8}/gs) ?? []) {
        await new Promise<void>((res, rej) => {
          const h = setTimeout(res, wait / 6)
          r.signal.addEventListener('abort', () => (clearTimeout(h), rej(Object.assign(new Error('停下了'), { name: 'AbortError' }))))
        })
        r.onText(piece)
      }
      return { text }
    },
  // ui-text-keep-end
  }
}

// ui-text-keep-start：假 AI 编的样本内容
/** 假 AI 编的一版：头条是前两篇，「科技」三篇、「社交里有人说」两篇，说过不想看的写进少看 */
function fakeEdition(prompt: string): string {
  const ids = [...prompt.matchAll(/^\[([^\]]+)\] /gm)].map((m) => m[1]!)
  const avoid = /读者点过「不想看这类」：\n- ([^\n]+)/.exec(prompt)?.[1]?.split(' · ')[0]?.slice(0, 6)
  return JSON.stringify({
    headline: ids.length >= 2 ? { title: '本地优先的软件又流行起来了', blurb: '几个源都在说同一件事：抓取、存储都放回自己的电脑上。', ids: ids.slice(0, 2), why: '两个源都在说' } : null,
    sections: [
      { name: '科技', total: 8, picks: ids.slice(2, 5).map((id, i) => ({ id, why: ['讲清楚了具体的数字', '有一张拿来就能用的清单', '和你上周存的那篇接得上'][i]! })) },
      { name: '社交里有人说', total: 5, picks: ids.slice(5, 7).map((id, i) => ({ id, why: ['一句话说到点子上', '底下有人补了亲身经历'][i]! })) },
    ],
    learned: { likes: ['AI 工程', '本地优先'], avoid: avoid ? [avoid] : [] },
  })
}
// ui-text-keep-end

export class FeedsAi {
  private engines = createEngines({
    key: () => undefined,
    sourceReady: () => false,
    sourceModels: () => [],
    ...(FAKE() ? { fake: (id) => fakeEngine(id), fakeCli: (id) => ({ path: `/test/${id}`, where: '~/.local/bin' }) } : {}),
  })

  /** notesDir：画布笔记的设置目录（读它 AI 对话那一行）；测试模式没给是 null */
  constructor(private notesDir: string | null) {}

  /** 画布笔记设置里「AI 对话」那一行（没设过是 Claude Code 的默认） */
  notesPick(): AiPick {
    let raw: { engine?: unknown; prefs?: unknown } = {}
    if (this.notesDir) {
      try {
        raw = JSON.parse(readFileSync(join(this.notesDir, 'ai', 'settings.json'), 'utf8')) as typeof raw
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e
      }
    }
    const legacy = isEngineId(raw.engine) ? raw.engine : undefined
    const prefs = raw.prefs === undefined && !legacy ? INITIAL_PREFS : normalizePrefs(raw.prefs, legacy)
    return resolvePick(prefs, 'chat')
  }

  /** 这一问用哪个：设置里选过的，没选过跟画布笔记 */
  pick(own: unknown): AiPick {
    const base = normalizePick(own) ?? this.notesPick()
    return fitPick(base.engine, this.engines.models(base.engine), { ...(base.model ? { model: base.model } : {}), ...(base.effort ? { effort: base.effort } : {}) })
  }

  label(p: AiPick): string {
    return pickLabel(p, this.engines.models(p.engine))
  }

  /** 输入框底行、设置里列的：第一批只列本机命令行四家 */
  list() {
    return this.engines.list().filter((e) => isCli(e.id))
  }

  ready(id: EngineId) {
    return this.engines.ready(id)
  }

  async run(p: AiPick, system: string, prompt: string, cwd: string, signal: AbortSignal, onText: (d: string) => void): Promise<string> {
    if (!ALL_IDS.includes(p.engine) || !isCli(p.engine)) throw new Error('画布订阅第一批只接本机命令行（Claude Code、Codex、Gemini、OpenCode）')
    if (!this.engines.ready(p.engine)) throw new Error(`本机未找到 ${this.label(p).split(' · ')[0]}，请在 设置 › AI 中更换`)
    mkdirSync(cwd, { recursive: true })
    const model = process.env.FE_AI_MODEL || p.model || (p.engine === 'claude' ? CLAUDE_DEFAULT : undefined)
    const effort = process.env.FE_AI_EFFORT || p.effort
    const r = await this.engines.engine(p.engine).run({ prompt, system, cwd, signal, onText, ...(model ? { model } : {}), ...(effort ? { effort } : {}) })
    return r.text
  }

  dispose() {
    this.engines.dispose()
  }
}
