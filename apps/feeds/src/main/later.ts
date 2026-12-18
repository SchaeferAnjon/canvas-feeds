/**
 * 稍后读进画布今日：读写库里「收件箱/稍后读.md」（英文库只有 Inbox/ 时进 Inbox），一次改动一次提交。写法在核心包 @cn/feeds 的 later.ts。
 * - 点「稍后读」：加一行（勾过的改回没勾）；拿掉稍后读：勾上。
 * - pull()：画布今日里勾上的，把那篇的稍后读拿掉（软件打开、窗口回到前面时调）。
 * 没有库时什么都不做。同一时间只改一次（排队），别处正在改这一篇时读到的是最新的。
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWrite, isWriteClash, readStamped } from '@cn/atomic'
import { addLater, doneLater, LATER_NOTE, laterTasks } from '@cn/feeds'
import * as git from '@cn/git'

const pad = (n: number) => String(n).padStart(2, '0')
const todayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export class LaterTasks {
  private queue: Promise<unknown> = Promise.resolve()

  /** vault()：现在的库（没有是 null） */
  constructor(private vault: () => string | null) {}

  /** 库里放稍后读的那一篇（库内路径） */
  pathIn(root: string): string {
    const inbox = !existsSync(join(root, '收件箱')) && existsSync(join(root, 'Inbox')) ? 'Inbox' : '收件箱'
    return `${inbox}/${LATER_NOTE}`
  }

  private async read(root: string, rel: string): Promise<string | null> {
    try {
      return await readFile(join(root, rel), 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw e
    }
  }

  private run<T>(f: () => Promise<T>): Promise<T> {
    const p = this.queue.then(f, f)
    this.queue = p.catch(() => undefined)
    return p
  }

  /** 加上（on）或读完勾上（off）；改了返回库内路径，没改（没有库、本来就是这样）返回 null */
  set(id: string, on: boolean, title: string): Promise<string | null> {
    return this.run(async () => {
      const root = this.vault()
      if (!root) return null
      const rel = this.pathIn(root)
      // 画布今日也改这一篇（勾掉）：带上读时的样子写，盘上变了重读再来，不盖掉它刚勾的（task-d0gjb）
      for (let tries = 0; ; tries++) {
        const got = await readStamped(join(root, rel))
        const cur = got ? got.bytes.toString('utf8') : null
        if (cur === null && !on) return null
        const next = on ? addLater(cur, id, title, todayOf()) : doneLater(cur!, id, todayOf())
        if (next === cur) return null
        try {
          await atomicWrite(join(root, rel), next, { expect: got ? got.stamp : null, mkdir: true })
          break
        } catch (e) {
          if (!isWriteClash(e) || tries >= 4) throw e
          await new Promise((r) => setTimeout(r, Math.random() * 10 * (tries + 1)))
        }
      }
      // 不翻：提交说明（写进 Git）
      await git.commitPaths(root, [rel], `${on ? '稍后读' : '读完了'}：${title.replace(/\s+/g, ' ').trim().slice(0, 60)}`)
      return rel
    })
  }

  /** 这一篇里勾上了的（画布今日里勾的、或者这边读完的）文章编号 */
  async done(): Promise<string[]> {
    const root = this.vault()
    if (!root) return []
    const cur = await this.read(root, this.pathIn(root))
    return cur ? laterTasks(cur).flatMap((x) => (x.done ? [x.id] : [])) : []
  }
}
