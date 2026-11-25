/**
 * 界面上的字：中文原句当键（和 @cn/ai-chat、@cn/ai-engines 的 t 同一个写法），{name} 放变量；英文在 en.ts。
 * 新加的字一定要在 en.ts 补英文（test/i18n.test.ts 扫源码里每一处 t('…') 核对）。
 */
import { EN } from './en'
import type { Lang } from './types'

let lang: Lang = 'zh'
export const setLang = (l: Lang) => {
  lang = l
}
export const getLang = () => lang

/** 英文单数：n 是 1 时先找「原句#1」那一条（「1 highlight」不是「1 highlights」），没有就用原句的 */
export function tr(l: Lang, key: string, p?: Record<string, string | number>): string {
  const s = l === 'en' ? ((p?.n === 1 ? EN[key + '#1'] : undefined) ?? EN[key] ?? key) : key
  return p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s
}

export const t = (key: string, p?: Record<string, string | number>) => tr(lang, key, p)

/** 先记下、用的时候再 t() 的字（模块一加载就定的表：设置分页名、空对话那几颗）：原样返回，只给 test/i18n.test.ts 认 */
export const T = (s: string) => s
