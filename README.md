<p align="center"><img src="apps/feeds/build/icon.png" width="96" height="96" alt="Canvas Feeds"></p>

<h1 align="center">Canvas Feeds · 画布订阅</h1>

<p align="center"><b>本机抓取的 RSS 阅读器：订阅源、文章列表、阅读三栏，AI 摘要和问这篇，一键存进 Canvas Notes 的库。</b></p>

<p align="center">
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-arm64.dmg"><b>下载 Mac 版（Apple 芯片）</b></a> ·
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-x64.dmg">Mac 版（Intel）</a> ·
<a href="https://canvas-note.us-cloud.uk/#feeds">官网</a>
</p>

<p align="center">
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest"><img src="https://img.shields.io/github/v/release/SchaeferAnjon/canvas-feeds?label=latest&color=1d1d1f" alt="最新版本"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/SchaeferAnjon/canvas-feeds?color=1d1d1f" alt="许可证"></a>
<img src="https://img.shields.io/badge/macOS-12%2B-1d1d1f" alt="macOS 12+">
</p>

<p align="center"><sub><b>简体中文</b> · <a href="README.en.md">English</a></sub></p>

<p align="center"><img src="docs/shots/reading-light.jpg" width="840" alt="画布订阅的三栏：左边按文件夹排的订阅源，中间文章列表，右边阅读视图和 AI 摘要卡"></p>

## 是什么

画布订阅是 [Canvas Notes（画布笔记）](https://github.com/SchaeferAnjon/canvas-notes) 一家的 RSS 阅读器。源在这台 Mac 上自己抓（不经过别人的服务器），读到值得留的，一键存进画布笔记的库：写法和画布笔记剪藏网页一字不差，AI 摘要、划线、问过 AI 的都跟着进那一篇，一次提交，能撤回。

这一版（0.1.0）能做的：

- **订阅**：贴网址自己找 RSS / Atom / JSON Feed；B 站、微博、知乎、即刻、小宇宙、X 这类没有 RSS 的，走你在设置里填的 RSSHub 地址；从 OPML 导入、导出
- **三栏阅读**：左边视图（全部、文章、社交、图片、视频、音频，稍后读、星标、划线）和按文件夹排的源，中间列表，右边阅读视图（正文一段一段排好，看不全时抓全文）；J / K 上下篇、S 星标、L 稍后读、O 原网页
- **今日一版**：AI 读上一版以后进来的标题编一版报纸（头条、版面、每条一句为什么），一天几版、每版几条、版面在设置里改；「不想看这类」记进口味
- **分拣台**：⌘E 一轮十张这个视图里没读的，E 看过了、L 稍后读、空格现在读、S 存进笔记、M 这个源少给我
- **AI 摘要和问这篇**：摘要卡点了才生成（设置里能改成打开就生成），问的回答里「第 N 段」点了跳到那一段；对照翻译，每段下面一行译文
- **划线**：选一段划线、写一句想法；存过的那篇再划的线自己补进笔记
- **存进画布笔记**：⌘S，选放哪个文件夹（同一个源下次先选上次的），带不带全文、摘要、划线
- **稍后读进画布今日**：加稍后读时在库里「收件箱/稍后读.md」写一行 `- [ ]`，在 [画布今日](https://github.com/SchaeferAnjon/canvas-today) 里勾掉，这边也拿掉
- **图片墙、视频**：图片视图铺满中间一栏，点开看大图；视频视图有封面列、播放器和按简介里时间点分好的段
- **汇总、静音**：吵的源右键「每 N 篇汇总成一条」或者静音
- **多台 Mac 同步**：已读、星标、稍后读、划线、订阅写在库里的 `.canvas-feeds/` 下，跟着库的 Git 走
- **外观跟着画布笔记**：主题、界面风格（照 VS Code / 浮岛书桌）、窗口背景；也能自己选
- **中英文界面**
- **检查更新**：从 GitHub 上的正式版自动更新

## 截图

源都是本机假装的（编的博客、播客和视频频道），不是谁的真实订阅。

<table>
<tr>
<td width="50%" align="center"><img src="docs/shots/today-light.jpg" alt="今日一版：头条一篇、几个版面、每条一句为什么"><br><sub>今日一版</sub></td>
<td width="50%" align="center"><img src="docs/shots/reading-dark.jpg" alt="深色主题的阅读视图：AI 摘要卡、划了一句，右栏是这篇的划线"><br><sub>深色，AI 摘要和划线</sub></td>
</tr>
</table>

## 下载

| | 下载 | 要求 |
|---|---|---|
| **Apple 芯片的 Mac**（M1 及以后） | [`CanvasFeeds-mac-arm64.dmg`](https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-arm64.dmg) | macOS 12 或更新 |
| **Intel 芯片的 Mac** | [`CanvasFeeds-mac-x64.dmg`](https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-x64.dmg) | macOS 12 或更新 |

不知道是哪种芯片：点屏幕左上角的苹果菜单，选「关于本机」，「芯片」那一行写 Apple M 就选上面那个，写 Intel 就选下面。以前的版本和每一版改了什么在[发布页](https://github.com/SchaeferAnjon/canvas-feeds/releases)，每一版都附了 `SHA256SUMS.txt`。

### 装

打开下载的 dmg，把 Canvas Feeds 拖进「应用程序」。

### 第一次打开怎么放行

这一版用 Apple 开发者证书（Developer ID）签了名，但没有经过 Apple 公证（作者的其他软件也没有），所以第一次打开时 macOS 会说无法验证它：

- **macOS 15（Sequoia）及以后**：先在「应用程序」里双击 Canvas Feeds，提示框里点「完成」；再打开 系统设置 › 隐私与安全性，翻到「安全性」那一段，点 Canvas Feeds 旁边的「仍要打开」，在弹出的框里再点一次「仍要打开」并输入登录密码。之后就能正常打开。右键「打开」在这些版本上已经绕不过这个提示。
- **macOS 14（Sonoma）及更早**：在访达里右键点 Canvas Feeds，选「打开」，提示框里再点「打开」。只要这一次。

### 要不要先装画布笔记

不用。画布订阅自己就能订阅、读、划线、问 AI。存进笔记要一个库：装了画布笔记就用它上次打开的那个，没装就在 设置 › 库 里选一个文件夹（最好是 Git 仓库，存进去的那次提交能撤回；不是也行，撤回时挪进库里的 `.canvas-notes/回收`）。

AI 用的是这台 Mac 上装好、登录过的命令行（比如 Claude Code、Codex），默认跟画布笔记 设置 › AI 里「AI 对话」那一行；没装就不出 AI 的那几样，别的照常。

### 更新

打开 30 秒后查一次 GitHub 上有没有新版本，之后每 6 小时一次；新版在后台下好后，窗口底栏最右端出「重启更新到 x」，点一下就换上，不点也行，下次退出时自动装上。设置 › 一般 › 关于 里能手动查、关掉自动检查。

## 隐私

- 没有账号，没有服务器，没有使用统计。源在这台 Mac 上抓：连的是你订阅的那些网站、你填的 RSSHub 地址，检查更新时连 GitHub。
- 文章、已读、划线存在本机 `~/Library/Application Support/canvas-feeds/`；同步用的那份写在库里的 `.canvas-feeds/<设备名>.jsonl`，每台电脑只往自己那份后面加。
- AI 摘要、问这篇、编今日一版时，交给这台 Mac 上那一家 AI 命令行的是这一篇的正文（或标题列表）和你问的话，不发别的。摘要和对话存在本机，不进库；存进笔记时才写进那一篇。

## 开发

```bash
pnpm install
pnpm dev                 # 打开窗口；库跟画布笔记设置里上次打开的那个
pnpm test                # 单元测试
pnpm typecheck
pnpm test:e2e            # 构建后用 Playwright 驱动真的 Electron（测试模式，窗口不上屏，源是本机随机端口上的假服务器）
pnpm build               # 只构建到 apps/feeds/out/
pnpm dist:mac            # 本机用的 .app（本地签名）：apps/feeds/release/mac-arm64/
```

结构：`apps/feeds` 是软件（Electron + React + TypeScript，electron-vite 构建）；`packages/feeds` 是核心（抓源、解析、本机 node:sqlite 库、`.canvas-feeds/` 同步、存进画布笔记），不依赖 Electron；`packages/ai-chat`、`packages/ai-engines` 是和画布笔记共用的 AI 对话框和起各家命令行；`packages/design` 是共用的颜色、主题、设置框架和图标；`packages/format` 是画布笔记的 Markdown 写法；`packages/git` 调系统 git；`packages/atomic` 是存文件的原子写；`packages/tasks` 写稍后读那一行；`packages/family` 是设置里「软件家族」那一页的名单。`apps/notes/` 里只有画布订阅借用的画布笔记文件（外观和主题、软件家族、检查更新、两张窗口背景照片），见那里的 README。

这个仓库是从作者的私有工作区导出的，每一版一个提交。发版：`pnpm release`（Developer ID 签名、不公证，见 `apps/feeds/scripts/release.mjs` 开头的说明）。

## 许可证

[GPL-3.0-or-later](LICENSE)。Copyright © 2026 Jia Zonghan。

随包分发的库、窗口背景照片（CC0）、图标（CC BY 4.0）见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
