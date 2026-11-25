/**
 * 只放在这台 Mac 上、核心不管的：AI 摘要（userData/summaries.json）、每篇文章的 AI 对话（userData/chats/<文章编号>.json）、
 * 对照翻译的译文（userData/translations/<文章编号>.json）。
 * 都不进笔记库；存进画布笔记时摘要写成 AI 总结块。
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWriteSync } from '@cn/atomic'
import type { ChatMsg, Summary } from '../shared/types'

const readJson = <T>(path: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return fallback
    throw e
  }
}

/** 文章编号做文件名：只留字母数字和 -_（核心的编号本来就是这样，防一手） */
const safeId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120)

export class LocalStore {
  constructor(private dir: string) {
    mkdirSync(join(dir, 'chats'), { recursive: true })
  }

  private get sumPath() {
    return join(this.dir, 'summaries.json')
  }

  summary(id: string): Summary | null {
    return readJson<Record<string, Summary>>(this.sumPath, {})[id] ?? null
  }

  setSummary(id: string, s: Summary) {
    const all = readJson<Record<string, Summary>>(this.sumPath, {})
    all[id] = s
    atomicWriteSync(this.sumPath, JSON.stringify(all))
  }

  chat(id: string): ChatMsg[] {
    return readJson<ChatMsg[]>(join(this.dir, 'chats', `${safeId(id)}.json`), [])
  }

  setChat(id: string, msgs: ChatMsg[]) {
    atomicWriteSync(join(this.dir, 'chats', `${safeId(id)}.json`), JSON.stringify(msgs))
  }

  /** 对照翻译的缓存：原文那一段 → 译文（按段落的字认，抓了全文、段号变了也用得上），每种目标语言一份 */
  translations(id: string, lang: string): Record<string, string> {
    return readJson<Record<string, Record<string, string>>>(join(this.dir, 'translations', `${safeId(id)}.json`), {})[lang] ?? {}
  }

  addTranslations(id: string, lang: string, add: Record<string, string>) {
    const file = join(this.dir, 'translations', `${safeId(id)}.json`)
    const all = readJson<Record<string, Record<string, string>>>(file, {})
    all[lang] = { ...(all[lang] ?? {}), ...add }
    mkdirSync(join(this.dir, 'translations'), { recursive: true })
    atomicWriteSync(file, JSON.stringify(all))
  }
}
