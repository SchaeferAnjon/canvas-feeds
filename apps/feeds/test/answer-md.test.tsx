// AI 回答正文（renderer/host.tsx 的小 Markdown）：中文标点挨着 ** 也加粗，和画布笔记同一份规则（@cn/format 的 emphasisPair，task-87ztb）
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CJK_BOLD, CM_KEEP } from '../../../packages/format/test/emphasis-samples'

vi.mock('../src/renderer/api', () => ({ api: {} }))
vi.mock('../src/renderer/ui', () => ({ AiIc: () => null }))
const { Markdown } = await import('../src/renderer/host')

it('中文标点挨着 ** 也加粗；CommonMark 原来不加粗的照旧', () => {
  for (const md of CJK_BOLD) {
    const html = renderToStaticMarkup(<Markdown text={md} />)
    expect(html, md).toContain(`<b>${md.slice(md.indexOf('**') + 2, md.lastIndexOf('**')).replace(/"/g, '&quot;')}</b>`)
    expect(html, md).not.toContain('**')
  }
  for (const { md, bold } of CM_KEEP.filter((x) => x.md.includes('**'))) expect(renderToStaticMarkup(<Markdown text={md} />).includes('<b>'), md).toBe(bold)
})
