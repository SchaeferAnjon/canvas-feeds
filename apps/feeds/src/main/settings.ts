/**
 * 画布订阅的设置文件（userData/settings.json）和画布笔记那边的（只读）：上次打开的库、外观、AI 对话那一行。
 * 画布笔记的设置目录默认 ~/Library/Application Support/canvas-notes；FE_NOTES_DATA 换（测试一律换成临时目录，
 * 测试模式没给就当没装画布笔记，不读用户真的设置、不碰用户真的库）。
 */
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { atomicWriteSync } from '@cn/atomic'
import { notesSettingsDir } from '@cn/ai-engines'
import type { SkinInfo } from '../../../notes/src/shared/appearance'
import { lookFromNotes, normalizeFeedsSettings } from '../shared/settings'
import type { Appearance, FeedsSettings, VaultInfo } from '../shared/types'
import { E2E } from './test-mode'

export class SettingsFile {
  constructor(
    private path: string,
    private userSkins: () => readonly SkinInfo[] = () => [],
  ) {}

  read(): FeedsSettings {
    try {
      return normalizeFeedsSettings(JSON.parse(readFileSync(this.path, 'utf8')), this.userSkins())
    } catch (e) {
      // 没有、手改坏了：用默认的，不挡着打开
      if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return normalizeFeedsSettings({}, this.userSkins())
      throw e
    }
  }

  set(p: Partial<FeedsSettings>): FeedsSettings {
    const cur = this.read()
    const next = normalizeFeedsSettings({ ...cur, ...p, appearance: { ...cur.appearance, ...(p.appearance ?? {}) } }, this.userSkins())
    mkdirSync(dirname(this.path), { recursive: true })
    atomicWriteSync(this.path, JSON.stringify(next, null, 2))
    return next
  }
}

/** 画布笔记的设置目录；测试模式没指定就是 null */
export function notesDataDir(): string | null {
  if (process.env.FE_NOTES_DATA) return process.env.FE_NOTES_DATA
  if (E2E) return null
  return notesSettingsDir()
}

export function readNotesSettings(dir: string | null): Record<string, unknown> | null {
  if (!dir) return null
  try {
    return JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as Record<string, unknown>
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return null
    throw e
  }
}

/** 画布笔记上次打开的库（还在的） */
export function notesVault(dir: string | null): string | null {
  const s = readNotesSettings(dir)
  const v = s && typeof s.lastVault === 'string' ? s.lastVault : null
  return v && isDir(v) ? v : null
}

const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** 现在存进哪个库：自己选过的（还在）> 画布笔记上次打开的 > 没有 */
export function vaultInfo(s: FeedsSettings, notesDir: string | null): VaultInfo {
  const nv = notesVault(notesDir)
  const path = s.vault && isDir(s.vault) ? s.vault : nv
  const from = s.vault && isDir(s.vault) ? 'chosen' : nv ? 'notes' : 'none'
  return { path, from, git: !!path && existsSync(join(path, '.git')), notesVault: nv }
}

/** 现在该用的外观：跟画布笔记就读它的（没装画布笔记用自己的） */
export function effectiveLook(s: FeedsSettings, notesDir: string | null, user: readonly SkinInfo[] = []): Appearance {
  if (!s.followNotes) return s.appearance
  const n = readNotesSettings(notesDir)
  return n ? lookFromNotes(n, user) : s.appearance
}
