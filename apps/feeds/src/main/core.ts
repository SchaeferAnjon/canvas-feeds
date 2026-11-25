/**
 * 打开核心包 @cn/feeds：平时是真的（@cn/feeds/node 的 openFeeds：本机抓、node:sqlite 存在 userData/、库里 .canvas-feeds/ 同步）；
 * FE_FAKE_CORE=1 是全在内存里的假核心（带演示数据、不联网，界面测试和截图用）。软件只经这里拿核心，换核心的写法只改这一处。
 */
import { execFileSync } from 'node:child_process'
import { hostname } from 'node:os'
import type { FeedsCore } from '@cn/feeds'

/** 设备名（同步记录按设备分文件）：电脑名，测试用 FE_DEVICE */
function deviceName(): string {
  if (process.env.FE_DEVICE) return process.env.FE_DEVICE
  try {
    return execFileSync('scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 2000 }).trim() || hostname()
  } catch {
    return hostname().replace(/\.local$/, '')
  }
}

export async function openCore(userData: string, vault: string | null): Promise<FeedsCore> {
  if (process.env.FE_FAKE_CORE === '1') {
    const { createFakeFeeds } = await import('@cn/feeds')
    return createFakeFeeds({ vault, ...(process.env.FE_FAKE_EMPTY === '1' ? { demo: false } : {}) })
  }
  const { openFeeds } = await import('@cn/feeds/node')
  return openFeeds({ dataDir: userData, deviceName: deviceName(), vaultDir: vault })
}
