<div align="center">

<img src="assets/banner.svg" alt="Kensa" width="100%">

**Review requests from GitLab and GitHub in one list, the risky files first, and your own unpushed commits next to them. It runs on your machine and talks to nothing but your hosts.**

[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/core-Rust-DEA584?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React](https://img.shields.io/badge/ui-React%2019-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS-informational)](#install)
[![Version](https://img.shields.io/badge/version-0.2.0-blue)](#status)
[![Status](https://img.shields.io/badge/status-early-orange)](#status)

[Why](#why-kensa) · [Features](#features) · [Install](#install) · [Connect a host](#connect-a-host) · [Develop](#develop) · [Releasing](#releasing) · [Architecture](#architecture) · [Status](#status)

</div>

---

Kensa is a desktop app for reviewing code. It reads the merge requests and pull requests that involve you, tells you why each one is waiting, and opens them in a review view built around what changed since you last looked. The same app shows your local repositories, so you can read your own commits before they leave your machine.

There is no Kensa server, no account and no telemetry. Tokens are kept in your system keychain. The only network traffic is between the app and the GitLab or GitHub hosts you connect.

## Why Kensa

Reviewing in the browser works, until there are a few of you and a lot of requests. These are the things that kept costing time:

| What kept happening | What it cost | What Kensa does |
| --- | --- | --- |
| Review requests arrive as emails, to-dos and tabs, and nothing says which one is actually waiting on you | Requests sat for days, and others were opened only to find out they were not mine | One list. Every row says why it is there: you were asked to review, you are assigned, it is yours, or you were mentioned. Snooze what can wait |
| A new push means reading the whole diff again | Reviewing the same lines twice | "Changed since your review" shows only the pushes after your last comment. Files you marked as viewed stay viewed until that file changes, not until anything changes |
| The files that matter are buried between lockfiles and generated code | A migration or an auth change read last, or skimmed | Flag rules mark files by path or by size and put them first. A flag always names the rule that matched. Nothing is guessed |
| Reading a commit is a different tool from reviewing a request | Switching to an editor to check one thing | Step through a request one commit at a time, or compare any two versions, in the same view |
| Reviewing your own work before you push means a second app | Pushing a commit and then fixing its message | Your local repositories are in the sidebar, with staging, commit, history and undo for the last unpushed commit |
| Review tools that poll constantly | Rate limits, and an app that is slow to open | Requests are kept to what a screen needs. Unchanged answers are not fetched again |

## Features

**Inbox**

- Review requests, requests assigned to you, your own, and mentions, from every host you connect
- Tabs for what needs you, what is waiting on others, and what you snoozed
- Merged and closed requests behind a status filter
- Table or split layout, filters by repository, author and conflicts
- A red dot and a system notification for new review requests, mentions and new comments on requests you wrote or are reviewing. Your own comments do not notify you

**Review**

- Overview with description, labels, milestone, reviewers, approvals and merge state, all editable on GitLab
- Changes view with a file list, flagged files first, unified or split diffs, syntax highlighting, and expandable unchanged lines
- Commit by commit, compare two versions, and "since your review"
- Inline comments and threads, drafts, and one review submitted as Comment, Approve or Request changes
- Reactions with the full emoji set on GitLab and the eight GitHub has, edit and delete your own comments, and the author's role on each comment
- Pictures and SVG compared with a swipe slider, side by side or as a fade. Videos play in a built-in player
- A markdown editor that uploads pasted or dropped files, several at once
- Commits and Pipeline tabs

**Flags**

- Rules by path pattern or by size of change, with three severities
- File categories for tests, dependencies, generated files and binaries, so large-change rules skip what is not code
- A Flagged for me page and a count in the sidebar

**Local repositories**

- Add a folder or clone from a host, search your repositories on GitLab or GitHub
- Staged and unstaged changes, commit, push, pull, fetch, branches and stash
- A history graph of every branch with search and older commits on demand
- Undo or reword your last commit while it is unpushed
- Open a repository or a file in VS Code, Cursor, Zed or any command you set
- Right-click for ignore rules, copy path, show in folder

**The app**

- Dark, light or follow the system
- A customizable sidebar: order, visibility and badge style
- A first-run setup that finds your clones and connects your hosts
- Updates itself from GitHub Releases, with a prompt before it installs
- A dev toolbar in debug builds: network log with request and response bodies, git log, sync, cache, performance, and switches to test notifications and the update prompt

## Install

Download the installer from the [releases page](https://github.com/Kars1996/kensa/releases).

- **Windows:** `Kensa_<version>_x64-setup.exe`. It installs for your user, needs no administrator rights, and offers to start Kensa when you sign in. It checks for Git and tells you if it is missing. Windows may show an "unknown publisher" warning, because the installer is not signed with a code-signing certificate yet
- **macOS:** the `.dmg` from the same page. It is not notarised yet, so the first launch needs right-click, Open

Kensa needs `git` on your `PATH` for local repositories.

## Connect a host

Kensa signs in with a personal access token. Create one on the host and paste it in the first-run setup, or later under Settings, Connections.

| Host | Token needs | Notes |
| --- | --- | --- |
| GitLab, self-managed or GitLab.com | `api` scope. A role of Developer or higher on the projects you review | Internal certificates work: add your CA file when you connect. Kensa never turns certificate checks off |
| GitHub.com | Read access to pull requests and repository contents. Write access if you want to comment, review or merge | Fine-grained or classic tokens both work |

Tokens go to the Windows Credential Manager or the macOS Keychain. They are never written to the app's database or sent to the page.

Your settings, the list of local repositories and cached diffs live in the app data folder (`%APPDATA%\com.kensa.app` on Windows). The cache is capped at 512 MB and Settings has a button to clear it.

## Develop

You need Node 22 or newer, Rust stable, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system, and `git`.

```bash
npm install
npm run tauri dev
```

| Command | What it does |
| --- | --- |
| `npm run tauri dev` | Run the app with hot reload |
| `npm run tauri build` | Build the installer |
| `npm run typecheck`, `lint`, `format:check` | The frontend checks |
| `cargo clippy` and `cargo test`, in `src-tauri/` | The Rust checks |
| `KENSA_EXPORT_BINDINGS=1 cargo run`, in `src-tauri/` | Regenerate `src/lib/bindings.gen.ts` after changing a command |
| `python scripts/generate-brand.py` | Redraw the logo, app icons and installer image |

The checks above run on every push through `.github/workflows/ci.yml`.

[`AGENTS.md`](AGENTS.md) is the project spec and the code conventions. [`PERFORMANCE.md`](PERFORMANCE.md) lists the rules the UI follows to stay at 60 fps, and [`UTILS_REGISTRY.md`](UTILS_REGISTRY.md) is the list of shared helpers.

## Releasing

Installed copies update themselves from GitHub Releases. To ship a version:

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Commit, then tag and push: `git tag v0.2.1 && git push origin v0.2.1`.
3. The `release` workflow builds the installers, signs them and attaches `latest.json`.

Updates are signed with a key that is not in this repository. Generate one with `npx tauri signer generate -w ~/.tauri/kensa.key`, put the public half in `src-tauri/tauri.conf.json`, and add the private half as the `TAURI_SIGNING_PRIVATE_KEY` repository secret. Lose the key and installed copies can no longer update.

To build a signed installer on your own machine, set the key before you build:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "C:\Users\you\.tauri\kensa.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
npm run tauri build
```

Releases need to be public, because the updater reads `latest.json` without a token. This signs the update, not the installer. Windows still shows its "unknown publisher" warning until the installer has a code-signing certificate.

## Architecture

The UI draws and asks. The Rust core does all the network, git, disk and secret work, and the two talk through typed commands.

```
src-tauri/src
  commands/      what the UI can call: inbox, merge requests, local repos, settings, dev tools
  providers/     GitLab and GitHub clients, and the remote repo lists
  git/           the user's own git for status, diffs, history, clone and editing commits
  store/         SQLite: settings, local repos, cached inbox rows, immutable diffs
  devtools/      the request and command log behind the dev toolbar

src
  routes/        inbox, merge request pages, local repo pages, settings, onboarding
  components/    the shell, diff views, brand shaders, shared pieces
  hooks/ lib/    state, queries, and the few helpers that are not components
  constants/     every user-facing string lives in copy.ts
```

- **Git** is the `git` on your machine, so your config, credentials, hooks and signing apply. Commit graphs and revision lookups use [gitoxide](https://github.com/GitoxideLabs/gitoxide)
- **Diffs** are drawn by [@pierre/diffs](https://diffs.com). A patch is fetched once per commit and cached by that commit, because a commit never changes
- **Requests** are the part to watch. The inbox costs a handful of calls per sync, GitHub answers are cached with ETags, and anything a screen does not need yet loads when it scrolls into view
- **Types** cross the boundary through [tauri-specta](https://github.com/specta-rs/tauri-specta), so a changed command is a compile error in the UI, not a runtime surprise

## Status

Kensa is early. It is in daily use on GitLab. GitHub works for the inbox, the review pages, comments, reviews and merging, and is thinner elsewhere.

Known gaps, so you do not find them the hard way:

- On GitHub there are no draft comments, no resolving threads, no CI status, and reviewers, assignees and labels cannot be changed
- Notifications cover new requests, mentions and new comments. Replies and approvals do not notify yet
- Conflict resolution is not in the app. Kensa can rebase and links to GitLab's editor
- GitHub sign-in is a pasted token. The device flow is not built
- No `.kensa.yml` for team rules, and no settings import
- Starting at sign-in is Windows only for now
- Light mode has had less testing than dark
- There is no license file yet, so nobody else has the right to use or change this code until one is added
