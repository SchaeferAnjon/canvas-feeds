/** 今日一版（shared/edition.ts）、分拣台的排法（renderer/Sort.tsx 的 roundOf 照这里的规矩）、视频分段、对照翻译要不要翻 */
import { describe, expect, it } from 'vitest'
import { currentSlot, editionOrder, editionPrompt, editionSince, editionSystem, normalizeEditionPrefs, parseEdition, slotName } from '../src/shared/edition'
import { batches, chaptersOf, clockOf, embedOf, needsTranslation } from '../src/shared/views'

const prefs = normalizeEditionPrefs({})

describe('今日一版', () => {
  it('几点是哪一版：今天最晚一个过了的；一个都没到时是第一版；从上一版的钟点编起（第一版从昨天最后一版）', () => {
    expect(currentSlot(prefs, new Date(2026, 10, 25, 14, 0))).toBe('13:00')
    expect(currentSlot(prefs, new Date(2026, 10, 25, 6, 0))).toBe('07:00')
    expect(currentSlot(prefs, new Date(2026, 10, 25, 23, 0))).toBe('21:00')
    expect(editionSince(prefs, '13:00', new Date(2026, 10, 25, 14, 0))).toBe(new Date(2026, 10, 25, 7, 0).getTime())
    expect(editionSince(prefs, '07:00', new Date(2026, 10, 25, 8, 0))).toBe(new Date(2026, 10, 24, 21, 0).getTime())
    expect([slotName('07:00'), slotName('13:00'), slotName('21:00')]).toEqual(['早版', '午版', '晚版'])
  })
  it('设置读成能用的：钟点规整、排好、去重，坏的回默认；每版几条有上下限', () => {
    expect(normalizeEditionPrefs({ slots: ['9:00', '21:00', '9:00', '25:00'], perEdition: 1 })).toMatchObject({ slots: ['09:00', '21:00'], perEdition: 12 })
    expect(normalizeEditionPrefs({ slots: [] }).slots).toEqual(['07:00', '13:00', '21:00'])
    expect(normalizeEditionPrefs({ perEdition: 99 }).perEdition).toBe(40)
  })
  it('提示词：版面、条数、读者的要求和口味都带上', () => {
    const sys = editionSystem({ ...prefs, sections: ['科技', '社交'], perEdition: 8, prompt: '英文的多选' })
    expect(sys).toContain('版面就用这几个：科技、社交')
    expect(sys).toContain('一共不超过 8 篇')
    expect(sys).toContain('读者另外的要求：英文的多选')
    const p = editionPrompt([{ id: 'a_1', feed: '少数派', title: '标题', summary: '摘要' }], { likes: ['存过的'], dislikes: ['手机传闻 · 某站'], less: ['某源'] })
    expect(p).toContain('[a_1] 少数派 · 标题 · 摘要')
    expect(p).toContain('不想看这类」：\n- 手机传闻 · 某站')
    expect(p).toContain('这个源少给我」：某源')
  })
  it('读 AI 回的：编号不在候选里的扔掉、一篇只出现一次、头条至少两篇、空版面扔掉；读不出是 null', () => {
    const known = new Set(['a', 'b', 'c', 'd'])
    const got = parseEdition(
      '好的：\n```json\n' +
        JSON.stringify({
          headline: { title: '同一件事', blurb: '导语', ids: ['a', 'b', 'zz'], why: '两个源' },
          sections: [
            { name: '科技', total: 6, picks: [{ id: 'a', why: '重复' }, { id: 'c', why: '数字具体' }] },
            { name: '空的', picks: [{ id: 'zz' }] },
          ],
          learned: { likes: ['AI 工程'], avoid: ['手机传闻'] },
        }) +
        '\n```',
      known,
    )!
    expect(got.headline).toEqual({ title: '同一件事', blurb: '导语', ids: ['a', 'b'], why: '两个源' })
    expect(got.sections).toEqual([{ name: '科技', total: 6, picks: [{ id: 'c', why: '数字具体' }] }])
    expect(got.learned).toEqual({ likes: ['AI 工程'], avoid: ['手机传闻'] })
    expect(parseEdition('不是 JSON', known)).toBeNull()
    expect(parseEdition(JSON.stringify({ headline: { title: 'x', ids: ['a'] }, sections: [] }), known)).toBeNull()
    expect(editionOrder({ ...got, date: '', slot: '', at: 0, by: '', engine: '', sources: 0, articles: 0 })).toEqual(['a', 'b', 'c'])
  })
})

describe('视频、翻译', () => {
  it('简介里的时间点：两个以上才算分段，按时间排；秒写成 02:15 / 1:02:15', () => {
    expect(chaptersOf('这期讲冰岛。\n00:00 开场\n02:15 为什么选冰岛\n1:02:15 收尾')).toEqual([
      { t: 0, label: '开场' },
      { t: 135, label: '为什么选冰岛' },
      { t: 3735, label: '收尾' },
    ])
    expect(chaptersOf('只有一个 03:00 时间点')).toEqual([])
    expect([clockOf(135), clockOf(3735)]).toEqual(['02:15', '1:02:15'])
  })
  it('嵌得进来的播放器：YouTube 用 nocookie、B 站用外链播放器，带从第几秒放；别的是 null', () => {
    expect(embedOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 45)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=45')
    expect(embedOf('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(embedOf('https://www.bilibili.com/video/BV1xx411c7mD', 135)).toBe('https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&autoplay=0&t=135')
    expect(embedOf('https://example.test/v.mp4')).toBeNull()
  })
  it('对照翻译：已经是目标语言的、太短的、公式不翻；长文分批', () => {
    expect(needsTranslation('Long system prompts plus caching cut the bill.', 'zh')).toBe(true)
    expect(needsTranslation('长系统提示加缓存，花费能降一个数量级。', 'zh')).toBe(false)
    expect(needsTranslation('长系统提示加缓存。', 'en')).toBe(true)
    expect(needsTranslation('Plain English.', 'en')).toBe(false)
    expect(needsTranslation('ok', 'zh')).toBe(false)
    expect(needsTranslation('E = mc^2', 'zh', () => true)).toBe(false)
    const paras = Array.from({ length: 5 }, (_, i) => ({ n: i + 1, text: 'x'.repeat(1500) }))
    expect(batches(paras).map((b) => b.length)).toEqual([2, 2, 1])
  })
})
