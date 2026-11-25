// electron-builder 配置（照画布今日 apps/today/electron-builder.cjs）。名字、Bundle ID、仓库读 release/brand.json 的 feeds（只写那一处）。
// 两种用法：
//   pnpm --filter @cn/feeds-app dist:mac   本机自己用：本地签名（不用开发者证书）、不公证，只出 release/mac-arm64/Canvas Feeds.app
//   FE_RELEASE=1（scripts/release.mjs 设的）  发布：钥匙串里的 Developer ID 签名（FE_SIGN_IDENTITY，发版脚本从钥匙串找）、
//                                           hardened runtime、dmg + zip，不公证；包里带 app-update.yml，装上后会检查更新
// 依赖只有运行时要 require 的写在 dependencies（jsdom 给核心解析网页，electron-updater 检查更新时才加载），别的都写在 devDependencies，构建时已经打进 out/。
const brand = require('../../release/brand.json')
const feeds = brand.feeds

const release = process.env.FE_RELEASE === '1'
if (release && !process.env.FE_SIGN_IDENTITY) throw new Error('发布包要 FE_SIGN_IDENTITY（scripts/release.mjs 从钥匙串里找 Developer ID Application 后设好）')

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: feeds.appId,
  productName: feeds.name,
  artifactName: `${feeds.artifact}-\${version}-\${os}-\${arch}.\${ext}`,
  copyright: `Copyright © ${brand.year} ${brand.author}`,
  directories: { output: process.env.FE_RELEASE_OUT || 'release', buildResources: 'build' },
  files: ['out/**', 'package.json', '!**/*.map'],
  // canvas-feeds://item/<编号>：画布今日里稍后读那一行、画布笔记文件夹首页的组件点一篇回到这里
  protocols: [{ name: feeds.name, schemes: [feeds.scheme] }],
  // 检查更新（src/main/index.ts 的 setupUpdater）查这个仓库 Release 里的 latest-mac.yml。只有发布包写 publish：
  // 打包时会把 app-update.yml 放进包里，软件看到它才查更新；本机自己打的包没有它，不查。Release 由 scripts/release.mjs --publish 用 gh 建
  publish: release ? { provider: 'github', owner: feeds.repo.split('/')[0], repo: feeds.repo.split('/')[1], releaseType: 'release' } : null,
  mac: {
    category: 'public.app-category.news',
    icon: 'build/icon.icns',
    target: release ? ['dmg', 'zip'] : 'dir',
    identity: release ? process.env.FE_SIGN_IDENTITY : '-',
    hardenedRuntime: release,
    gatekeeperAssess: false,
    entitlements: release ? 'build/entitlements.mac.plist' : undefined,
    entitlementsInherit: release ? 'build/entitlements.mac.plist' : undefined,
    notarize: false,
    minimumSystemVersion: '12.0',
    extendInfo: { CFBundleDisplayName: feeds.name },
  },
  dmg: { title: `${feeds.name} \${version}` },
}
