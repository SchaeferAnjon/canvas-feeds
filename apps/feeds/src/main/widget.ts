/**
 * 画布笔记文件夹首页的「画布订阅」组件读的那一份（设计页 135「文件夹首页『订阅』组件」）：
 * 画布订阅把每个订阅文件夹（和「全部」）最新的几篇写进自己设置目录里的 widget.json，画布笔记只读它（不碰画布订阅的数据库）。
 * 只在这台 Mac 上，不进库、不同步。写法（WIDGET_FILE、FeedsWidgetData）两边各认一份，改了两边一起改：
 * 画布笔记那边在 apps/notes/src/main/feeds-widget.ts。
 */
import { join } from 'node:path'
import { atomicWriteSync } from '@cn/atomic'
import type { FeedsCore } from '@cn/feeds'

export const WIDGET_FILE = 'widget.json'
/** 每组写几篇 */
const PER_GROUP = 8

export interface FeedsWidgetData {
  v: 1
  at: number
  groups: { id: string; name: string; unread: number; articles: { id: string; title: string; feed: string; publishedAt: number; read: boolean }[] }[]
}

export async function widgetData(core: FeedsCore, now: number): Promise<FeedsWidgetData> {
  const [feeds, folders, counts] = await Promise.all([core.listFeeds(), core.listFolders(), core.counts()])
  const name = new Map(feeds.map((f) => [f.id, f.title]))
  const group = async (id: string, label: string, q: { folderId?: string }, unread: number) => ({
    id,
    name: label,
    unread,
    articles: (await core.listArticles({ ...q, limit: PER_GROUP })).rows.map((r) => ({ id: r.id, title: r.title || r.summary.slice(0, 60), feed: name.get(r.feedId) ?? '', publishedAt: r.publishedAt, read: r.read })),
  })
  const groups = [await group('all', '全部', {}, counts.views.all)]
  for (const d of folders) groups.push(await group(d.id, d.name, { folderId: d.id }, counts.folders[d.id] ?? 0))
  return { v: 1, at: now, groups }
}

export async function writeWidget(dir: string, core: FeedsCore, now = Date.now()) {
  atomicWriteSync(join(dir, WIDGET_FILE), JSON.stringify(await widgetData(core, now)))
}
