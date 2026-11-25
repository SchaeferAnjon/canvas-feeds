/**
 * 发版要的几样对得上（照画布今日 test/release.test.ts）：名字、Bundle ID、仓库只在 release/brand.json 的 feeds 一处，package.json、打包配置、
 * 软件里的 BRAND 都和它一样；检查更新的文案（中英文）把 electron-updater / Squirrel 的原话换成看得懂的话。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND } from '../src/shared/brand'
import { normalizeFeedsSettings } from '../src/shared/settings'
import { barKind, releaseUrl, type UpdateState, updateError, updateLine } from '../src/shared/update'

const APP = join(__dirname, '..')
const brand = JSON.parse(readFileSync(join(APP, '../../release/brand.json'), 'utf8')).feeds
const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'))
const req = createRequire(import.meta.url)

function builderConfig(env: Record<string, string>) {
  const keep = { ...process.env }
  Object.assign(process.env, env)
  try {
    const p = req.resolve(join(APP, 'electron-builder.cjs'))
    delete req.cache[p]
    return req(p)
  } finally {
    for (const k of Object.keys(env)) delete process.env[k]
    Object.assign(process.env, keep)
  }
}

describe('名字和标识只写在 release/brand.json 的 feeds', () => {
  it('package.json、软件里的 BRAND 和它一样', () => {
    expect(pkg.productName).toBe(brand.name)
    expect(BRAND).toMatchObject(brand)
    expect(brand.repo).toMatch(/^[\w-]+\/[\w-]+$/)
    expect(releaseUrl('0.1.0')).toBe(`https://github.com/${brand.repo}/releases/tag/v0.1.0`)
  })

  it('本机包：本地签名、不写 publish（装上后不查更新）；发布包：Developer ID、hardened runtime、dmg + zip、查 brand.json 的仓库', () => {
    const local = builderConfig({})
    expect(local).toMatchObject({ appId: brand.appId, productName: brand.name, publish: null, mac: { identity: '-', hardenedRuntime: false, target: 'dir' } })
    expect(local.protocols[0].schemes).toEqual([brand.scheme])
    expect(() => builderConfig({ FE_RELEASE: '1' })).toThrow(/FE_SIGN_IDENTITY/)
    const rel = builderConfig({ FE_RELEASE: '1', FE_SIGN_IDENTITY: 'Some Name (ABCDE12345)' })
    expect(rel.mac).toMatchObject({ identity: 'Some Name (ABCDE12345)', hardenedRuntime: true, target: ['dmg', 'zip'], entitlements: 'build/entitlements.mac.plist', notarize: false })
    const [owner, repo] = brand.repo.split('/')
    expect(rel.publish).toEqual({ provider: 'github', owner, repo, releaseType: 'release' })
    expect(rel.artifactName).toBe(`${brand.artifact}-\${version}-\${os}-\${arch}.\${ext}`)
  })

  it('运行时要 require 的（electron-updater、核心解析网页的 jsdom）在 dependencies 里（打进包），别的都在 devDependencies（构建时打进 out/）', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['electron-updater', 'jsdom'])
  })

  it('设置里自动检查更新默认开、上次查的时间认数字', () => {
    expect(normalizeFeedsSettings({})).toMatchObject({ autoUpdate: true, updateCheckedAt: null })
    expect(normalizeFeedsSettings({ autoUpdate: false, updateCheckedAt: 1700000000000 })).toMatchObject({ autoUpdate: false, updateCheckedAt: 1700000000000 })
    expect(normalizeFeedsSettings({ autoUpdate: 'x', updateCheckedAt: -1 })).toMatchObject({ autoUpdate: true, updateCheckedAt: null })
  })
})

const st = (p: Partial<UpdateState>): UpdateState => ({ phase: 'idle', current: '0.1.0', version: '', percent: 0, error: '', checkedAt: 0, inApps: true, ...p })
const NOW = new Date('2026-11-25T10:20:00').getTime()

describe('检查更新的文案', () => {
  it('各个阶段的状态行，中文和英文', () => {
    expect(updateLine(st({ phase: 'off' }), true, 'zh')).toBe('开发版，不自动更新')
    expect(updateLine(st({ phase: 'off' }), true, 'en')).toBe('Development build, no automatic updates')
    expect(updateLine(st({}), true, 'zh')).toBe('还没查过；打开 30 秒后会自动查一次')
    expect(updateLine(st({}), false, 'zh')).toBe('自动检查已关')
    expect(updateLine(st({ checkedAt: new Date('2026-11-24T21:05:00').getTime() }), true, 'zh', NOW)).toBe('上次昨天 21:05 查过，是最新的')
    expect(updateLine(st({ phase: 'latest', checkedAt: new Date('2026-11-25T09:00:00').getTime() }), true, 'en', NOW)).toBe('Up to date · checked today 09:00')
    expect(updateLine(st({ phase: 'latest', checkedAt: new Date('2026-11-12T09:30:00').getTime() }), true, 'zh', NOW)).toBe('已是最新 · 11月12日 09:30 查过')
    expect(updateLine(st({ phase: 'downloading', version: '0.1.1', percent: 42 }), true, 'zh')).toBe('正在下载新版本 0.1.1 · 42%')
    expect(updateLine(st({ phase: 'ready', version: '0.1.1' }), true, 'en')).toBe('Version 0.1.1 is ready')
  })

  it('原话换成看得懂的话：签名对不上、只读位置、下载不到是「没装上」（底栏出一项）；没网、还没有能更新的版本是「没查成」', () => {
    const sign = st({ phase: 'error', version: '0.1.1', error: 'Error: code failed to satisfy specified code requirement(s)' })
    expect(updateLine(sign, true, 'zh')).toBe('没装上：新版本的签名和装着的这一版对不上，没有装；去 GitHub 发布页重新下载安装一次就好')
    expect(barKind(sign, 'zh')).toBe('failed')
    expect(updateError('EROFS: read-only file system', '0.1.1', 'en').blocking).toBe(true)
    expect(updateError('Cannot download "https://x/CanvasFeeds-0.1.1-mac-arm64.zip", status 404:', '0.1.1', 'zh').text).toBe('新版本 0.1.1 的安装包下载不到（404），过一会儿再试')
    const net = st({ phase: 'error', error: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(updateLine(net, true, 'en')).toBe('Check failed: Cannot reach GitHub; check your network. It will check again later')
    expect(barKind(net, 'en')).toBe(null)
    expect(updateError('Cannot find channel "latest-mac.yml" update info', '', 'zh')).toMatchObject({ blocking: false, soft: true })
    expect(barKind(st({ phase: 'ready', version: '0.1.1' }), 'zh')).toBe('ready')
    expect(barKind(null, 'zh')).toBe(null)
  })
})
