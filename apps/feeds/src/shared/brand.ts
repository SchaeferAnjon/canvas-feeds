/** 由 scripts/brand.mjs 从 release/brand.json 的 feeds 生成，别手改：改 brand.json 再跑 node scripts/brand.mjs */
export const BRAND = {
  name: "Canvas Feeds",
  nameZh: "画布订阅",
  artifact: "CanvasFeeds",
  appId: "com.jiazonghan.canvasfeeds",
  scheme: "canvas-feeds",
  userDataDir: "canvas-feeds",
  repo: "SchaeferAnjon/canvas-feeds",
  site: "https://canvas-note.us-cloud.uk/#feeds",
  license: "GPL-3.0-or-later",
  author: "Jia Zonghan",
  year: 2026,
  notesScheme: "canvas-notes"
} as const
