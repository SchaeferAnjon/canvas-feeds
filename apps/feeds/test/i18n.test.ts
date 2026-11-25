/** 界面上的每一句中文都有英文：扫 src 里每一处 t('…') / T('…')，en.ts 里都要有 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EN } from '../src/shared/en'
import { tr } from '../src/shared/i18n'

const SRC = join(__dirname, '../src')
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []))

/** t(…) 和 T(…)（模块加载时就定的表里，用的时候再 t()）里的中文原句 */
function keys(): Set<string> {
  const out = new Set<string>()
  for (const f of files(SRC)) {
    if (f.endsWith('en.ts')) continue
    const s = readFileSync(f, 'utf8')
    for (const m of s.matchAll(/\b[tT]\(\s*'((?:[^'\\]|\\.)*)'/g)) out.add(m[1]!.replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
    for (const m of s.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) out.add(m[1]!.replace(/\\\\/g, '\\'))
  }
  return out
}

describe('界面文字', () => {
  it('每一句都有英文', () => {
    const missing = [...keys()].filter((k) => /[一-鿿]/.test(k) && !(k in EN))
    expect(missing).toEqual([])
  })
  it('英文里的 {变量} 和中文一样', () => {
    const bad = Object.entries(EN).filter(([zh, en]) => [...zh.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join() !== [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join())
    expect(bad).toEqual([])
  })
  it('填变量', () => {
    expect(tr('zh', '{n} 篇未读', { n: 3 })).toBe('3 篇未读')
    expect(tr('en', '{n} 篇未读', { n: 3 })).toBe(EN['{n} 篇未读']!.replace('{n}', '3'))
    expect(tr('en', '没有这一句')).toBe('没有这一句')
    // 英文单数：n 是 1 用「#1」那一条，中文不变
    expect(tr('en', '{n} 处划线', { n: 1 })).toBe('1 highlight')
    expect(tr('en', '{n} 处划线', { n: 2 })).toBe('2 highlights')
    expect(tr('zh', '{n} 处划线', { n: 1 })).toBe('1 处划线')
  })
})
