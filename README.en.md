<p align="center"><img src="apps/feeds/build/icon.png" width="96" height="96" alt="Canvas Feeds"></p>

<h1 align="center">Canvas Feeds</h1>

<p align="center"><b>An RSS reader that fetches on your own Mac: feeds, article list and reading view in three columns, AI summaries and questions about the article, and one click to save it into your Canvas Notes vault.</b></p>

<p align="center">
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-arm64.dmg"><b>Download for Mac (Apple silicon)</b></a> ·
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-x64.dmg">Mac (Intel)</a> ·
<a href="https://canvas-note.us-cloud.uk/#feeds">Website</a>
</p>

<p align="center">
<a href="https://github.com/SchaeferAnjon/canvas-feeds/releases/latest"><img src="https://img.shields.io/github/v/release/SchaeferAnjon/canvas-feeds?label=latest&color=1d1d1f" alt="Latest release"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/SchaeferAnjon/canvas-feeds?color=1d1d1f" alt="License"></a>
<img src="https://img.shields.io/badge/macOS-12%2B-1d1d1f" alt="macOS 12+">
</p>

<p align="center"><sub><a href="README.md">简体中文</a> · <b>English</b></sub></p>

<p align="center"><img src="docs/shots/reading-en.jpg" width="840" alt="Canvas Feeds in three columns, English interface: feeds by folder on the left, the article list in the middle, the reading view with an AI summary card on the right"></p>

## What it is

Canvas Feeds is the RSS reader in the [Canvas Notes](https://github.com/SchaeferAnjon/canvas-notes) family. Your Mac fetches the feeds itself (no one else's server in between). When something is worth keeping, one click saves it into your Canvas Notes vault, written exactly the way Canvas Notes clips a web page, with the AI summary, your highlights and what you asked the AI. It is one commit, and you can undo it.

What version 0.1.0 does:

- **Subscribe**: paste a web address and it finds the RSS, Atom or JSON Feed; sites without feeds (Bilibili, Weibo, Zhihu, Jike, Xiaoyuzhou, X) go through the RSSHub address you set; import and export OPML
- **Read in three columns**: views on the left (All, Articles, Social, Pictures, Videos, Audio, Read later, Starred, Highlights) and feeds by folder, the list in the middle, the reading view on the right (paragraphs laid out cleanly, the full text fetched when the feed only has a teaser); J / K for next and previous, S to star, L for Read later, O for the original page
- **Today's edition**: AI reads the headlines since the last edition and lays out a front page (lead story, sections, one line on why each matters); how many editions a day, how many stories and which sections are in Settings; “Not interested” goes into your taste
- **Sorting desk**: ⌘E deals ten unread cards from the current view; E seen, L read later, Space read now, S save to notes, M less from this feed
- **AI summary and Ask this article**: the summary card generates when you click it (or on open, if you choose); “paragraph N” in an answer jumps to that paragraph; side-by-side translation puts a line of translation under each paragraph
- **Highlights**: highlight a passage and add a thought; new highlights on an article you already saved are added to its note
- **Save to Canvas Notes**: ⌘S, pick a folder (the last one used for that feed comes first), with or without full text, summary and highlights
- **Read later into Canvas Today**: Read later writes a `- [ ]` line into “收件箱/稍后读.md” in the vault; tick it in [Canvas Today](https://github.com/SchaeferAnjon/canvas-today) and it leaves Read later here too
- **Picture wall and videos**: pictures fill the middle column and open large; videos get a cover column, a player and chapters from the timestamps in the description
- **Digest and mute**: right-click a noisy feed to “Digest every N” or mute it
- **Sync across Macs**: read, starred, read later, highlights and subscriptions are written under `.canvas-feeds/` in the vault and travel with its Git
- **Look follows Canvas Notes**: theme, layout style (VS Code-like or floating desk) and window background; or pick your own
- **Chinese and English interface**
- **Updates**: updates itself from the releases on GitHub

## Screenshots

The feeds are all faked on this Mac (made-up blogs, podcasts and video channels), not anyone's real subscriptions.

<table>
<tr>
<td width="50%" align="center"><img src="docs/shots/today-light.jpg" alt="Today's edition: a lead story, sections, one line on why each matters"><br><sub>Today's edition</sub></td>
<td width="50%" align="center"><img src="docs/shots/reading-dark.jpg" alt="The reading view in a dark theme: the AI summary card, a highlighted sentence, and the article’s highlights on the right"><br><sub>Dark, AI summary and highlights</sub></td>
</tr>
</table>

## Download

| | Download | Requires |
|---|---|---|
| **Mac with Apple silicon** (M1 and later) | [`CanvasFeeds-mac-arm64.dmg`](https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-arm64.dmg) | macOS 12 or later |
| **Mac with an Intel chip** | [`CanvasFeeds-mac-x64.dmg`](https://github.com/SchaeferAnjon/canvas-feeds/releases/latest/download/CanvasFeeds-mac-x64.dmg) | macOS 12 or later |

Not sure which chip you have: choose About This Mac from the Apple menu; if “Chip” says Apple M, take the first one, if it says Intel, the second. Older versions and what changed in each are on the [releases page](https://github.com/SchaeferAnjon/canvas-feeds/releases); every release has a `SHA256SUMS.txt`.

### Install

Open the dmg and drag Canvas Feeds into Applications.

### Opening it the first time

This version is signed with an Apple Developer ID but not notarized by Apple (none of the author's apps are), so macOS says it cannot verify it the first time:

- **macOS 15 (Sequoia) and later**: double-click Canvas Feeds in Applications and click Done; then open System Settings › Privacy & Security, scroll to Security, click Open Anyway next to Canvas Feeds, click Open Anyway again and enter your login password. After that it opens normally. Right-click › Open no longer gets past this prompt on these versions.
- **macOS 14 (Sonoma) and earlier**: in Finder, right-click Canvas Feeds, choose Open, and click Open in the prompt. Only this once.

### Do I need Canvas Notes first?

No. Canvas Feeds subscribes, reads, highlights and asks AI on its own. Saving needs a vault: with Canvas Notes installed it uses the vault Canvas Notes opened last; otherwise choose a folder in Settings › Vault (a Git repository is best, so a save can be undone as a commit; if it isn't one, undo moves the note into `.canvas-notes/回收` in the vault).

AI uses a command-line tool already installed and signed in on this Mac (such as Claude Code or Codex), by default the one in the “AI chat” row of Canvas Notes Settings › AI. Without one, the AI parts are hidden and everything else works.

### Updates

It checks GitHub for a new version 30 seconds after opening and every 6 hours after that. When a new version has downloaded in the background, “Restart to update to x” appears at the right end of the status bar; click it, or let it install itself the next time you quit. Settings › General › About checks by hand and turns automatic checks off.

## Privacy

- No account, no server, no analytics. Feeds are fetched on this Mac: it connects to the sites you subscribe to, the RSSHub address you set, and GitHub when checking for updates.
- Articles, read state and highlights are stored on this Mac in `~/Library/Application Support/canvas-feeds/`; the copy used for sync is `.canvas-feeds/<device>.jsonl` in the vault, and each Mac only appends to its own.
- For summaries, questions and today's edition, the AI command-line tool on this Mac gets the article text (or the list of headlines) and your question, nothing else. Summaries and chats stay on this Mac and only go into the vault when you save the article.

## Development

```bash
pnpm install
pnpm dev                 # opens a window; the vault is the one Canvas Notes opened last
pnpm test                # unit tests
pnpm typecheck
pnpm test:e2e            # builds, then drives the real Electron app with Playwright (test mode: no window on screen, feeds from a fake server on a random local port)
pnpm build               # build only, into apps/feeds/out/
pnpm dist:mac            # a local .app (ad hoc signed): apps/feeds/release/mac-arm64/
```

Layout: `apps/feeds` is the app (Electron + React + TypeScript, built with electron-vite); `packages/feeds` is the core (fetching, parsing, the local node:sqlite store, `.canvas-feeds/` sync, saving into Canvas Notes) and does not depend on Electron; `packages/ai-chat` and `packages/ai-engines` are the AI chat panel and the command-line launcher shared with Canvas Notes; `packages/design` holds the shared colours, themes, settings frame and icons; `packages/format` is the Canvas Notes Markdown format; `packages/git` calls the system git; `packages/atomic` writes files atomically; `packages/tasks` writes the Read later line; `packages/family` is the list on the “App family” settings page. `apps/notes/` only holds the Canvas Notes files that Canvas Feeds borrows (look and themes, app family, the updater, two window background photos); see the README there.

This repository is exported from the author's private workspace, one commit per release. To release: `pnpm release` (Developer ID signed, not notarized; see the notes at the top of `apps/feeds/scripts/release.mjs`).

## License

[GPL-3.0-or-later](LICENSE). Copyright © 2026 Jia Zonghan.

Bundled libraries, window background photos (CC0) and icons (CC BY 4.0) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
