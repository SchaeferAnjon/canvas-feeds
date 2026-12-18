/**
 * 「稍后读」那一篇两处同时改（task-d0gjb）：画布订阅加、画布今日勾，各走各的队；带上读时的样子写、撞上了重读再来，一条都不丢。
 * 这里用两个 LaterTasks（两条队）同时往同一篇加，代替「画布订阅加、画布今日改」。
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setLockDir } from '@cn/atomic'
import { laterTasks } from '@cn/feeds'
import { afterEach, expect, it } from 'vitest'
import { LaterTasks } from '../src/main/later'

let root = ''
afterEach(() => {
  setLockDir(null)
  rmSync(root, { recursive: true, force: true })
})

it('两条队同时各加 15 篇：30 篇都在，没有悄悄丢的', async () => {
  root = mkdtempSync(join(tmpdir(), 'fe-later-'))
  execFileSync('git', ['init', '-q', root])
  setLockDir(join(root, '..', root.split('/').pop() + '-locks'))
  const a = new LaterTasks(() => root)
  const b = new LaterTasks(() => root)
  const jobs: Promise<unknown>[] = []
  for (let i = 0; i < 15; i++) {
    jobs.push(a.set(`a${i}`, true, `甲 ${i}`))
    jobs.push(b.set(`b${i}`, true, `乙 ${i}`))
  }
  await Promise.all(jobs)
  const text = readFileSync(join(root, a.pathIn(root)), 'utf8')
  const ids = laterTasks(text).map((x) => x.id).sort()
  expect(ids).toHaveLength(30)
  expect(new Set(ids).size).toBe(30)
}, 60_000)
