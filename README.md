<div align="center">

<img src="assets/banner.png" alt="Kensa" width="100%">

**Review requests from GitLab and GitHub in one list, the risky files first, and your own unpushed commits next to them. It runs on your machine and talks to nothing but your hosts.**

[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/core-Rust-DEA584?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React](https://img.shields.io/badge/ui-React%2019-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS-informational)](#install)
[![Version](https://img.shields.io/github/package-json/v/Kars1996/kensa?label=version&color=blue)](#status)
[![Status](https://img.shields.io/badge/status-early-orange)](#status)

[Fit](#is-it-for-you) · [Features](#what-you-get) · [Install](#install) · [Connect a host](#connect-a-host) · [Develop](#develop) · [Where to edit](#where-to-edit-things) · [Releasing](#releasing) · [Status](#status)

</div>

---

## Kensa, a review desk that stays on your machine

Kensa is a **desktop app for reviewing code** on GitLab, GitHub and Azure DevOps. It pulls every merge request and pull request that involves you into one list, says why each one is there, and opens it in a review view built around what changed since you last looked. Your local repositories sit in the same sidebar, so you can read your own commits before they leave your machine. On Azure DevOps it also reads your work items, and links them to the pull requests and commits that deal with them.

There is no Kensa server, no account and no telemetry. Tokens live in the system keychain, and the only traffic is between the app and the hosts you connect.

It is built with **Tauri 2**: a Rust core does the network, git, disk and secrets, and a React 19 UI draws the result.

## Is it for you

- **Pick it if** you review on GitLab, GitHub or Azure DevOps, you are tired of working out which request is waiting on you, and you want risky files read first.
- **Skip it if** you need conflict resolution in the app, a hosted team dashboard, or CI management. None of that is here.
- **It also helps if** you want to check your own commits before pushing without opening another tool.

## What you get

- **One inbox**: review requests, assigned, yours and mentions across every host, with tabs for needs you, waiting on others and snoozed. Each row names the reason it is listed
- **Changes since your review**: only the pushes after your last comment. Viewed marks follow the file, so they reset when that file changes, not when anything does
- **Flags**: rules by path or change size put the files that matter first, and every flag names the rule that matched
- **Full review view**: unified or split diffs, commit by commit, compare any two versions, inline threads, drafts, and a single review submitted as Comment, Approve or Request changes
- **Pictures and video**: images and SVG compared with a slider, side by side or as a fade, plus a built-in video player
- **Work items (Azure DevOps)**: an Issues area for Azure Boards, grouped by status with priority, assignee, labels and sprint. Keyboard first, with pickers for every field, a detail page with comments and history, and saved views. Pull requests list the work items they are linked to, and a pull request or commit can be linked from either side
- **Local repositories**: staging, commit, push, pull, branches, a history graph, and undo or reword of an unpushed commit. When the repo's `origin` is a connected Azure DevOps organisation, the commit box offers a work item picker (the branch name's number is suggested) and writes `Related work items: #1234` into the message, which Azure reads to link the commit
- **Quiet notifications**: new review requests, mentions and new comments. Your own comments never notify you
- **Privacy mode**: blur names, titles, branches and other details until you point at them, or hide them, for screen sharing and shared desks. One shortcut turns it on and off, and notifications stay generic while it is on
- **Self-updating**: signed updates from GitHub Releases, with a prompt before anything installs
- **Dev toolbar** in debug builds: network log with bodies, git log, cache, performance, and switches to test notifications and the update prompt

## Install

Download the installer from the [releases page](https://github.com/Kars1996/kensa/releases).

- **Windows**: `Kensa_<version>_x64-setup.exe`. It installs per user, needs no admin rights, checks for Git, and offers to start Kensa at sign-in. Windows may warn about an unknown publisher, as the installer has no code-signing certificate yet
- **macOS**: the `.dmg`. It is not notarised yet, so the first launch needs right-click, Open

Kensa needs `git` on your `PATH` for local repositories.

## Connect a host

Kensa signs in with a personal access token. Paste it in the first-run setup, or later under Settings, Connections.

- **GitLab** (self-managed or GitLab.com): `api` scope, and Developer role or higher on what you review. Internal certificates work by adding your CA file. Certificate checks are never turned off
- **GitHub.com**: read access to pull requests and contents, plus write access to comment, review or merge. Fine-grained or classic tokens both work
- **Azure DevOps Services** (`dev.azure.com`): enter the organisation name or paste any address inside it. The token needs Code (read and write), Pull Request Threads (read and write) and Work Items (read and write). Azure DevOps Server, the self-hosted edition, is not supported

Tokens go to the Windows Credential Manager or the macOS Keychain, never the app database. Settings, local repository paths and cached diffs live in the app data folder (`%APPDATA%\com.kensa.app` on Windows). The cache is capped at 512 MB and can be cleared in Settings.

## Develop

You need Node 22+, Rust stable, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and `git`.

```bash
npm install
npm run tauri dev
```

```bash
npm run tauri build     # build the installer
npm run typecheck       # tsc
npm run lint            # eslint
npm run format:check    # oxfmt
cargo clippy            # in src-tauri/
cargo test              # in src-tauri/
KENSA_EXPORT_BINDINGS=1 cargo run   # in src-tauri/, regenerates src/lib/bindings.gen.ts
python scripts/generate-brand.py    # mark, tray icons, installer image
```

CI runs the checks on every push (`.github/workflows/ci.yml`).

## Where to edit things

- **Commands the UI can call**: `src-tauri/src/commands/`
- **GitLab and GitHub clients**: `src-tauri/src/providers/`
- **Git work** (status, diffs, history, clone, commit edits): `src-tauri/src/git/`
- **Storage** (SQLite: settings, repos, inbox rows, cached diffs): `src-tauri/src/store/`
- **Pages**: `src/routes/` (inbox, merge request, local repo, settings, onboarding)
- **Shell, diff views and brand shaders**: `src/components/`
- **Every user-facing string**: `src/constants/copy.ts`
- **Generated types**: `src/lib/bindings.gen.ts`, never edited by hand

Git is your own `git`, so your config, credentials, hooks and signing apply. Diffs are drawn by [@pierre/diffs](https://diffs.com) and cached by commit, since a commit never changes. GitHub answers are cached with ETags, and the inbox costs a handful of requests per sync.

[`AGENTS.md`](AGENTS.md) holds the spec and code conventions, [`PERFORMANCE.md`](PERFORMANCE.md) the rules that keep the UI at 60 fps, and [`UTILS_REGISTRY.md`](UTILS_REGISTRY.md) the shared helpers.

## Releasing

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Merge to `main`. The `release` workflow sees a version with no tag, builds the installers, signs them and attaches `latest.json`. A push without a version bump builds nothing.
3. To rebuild or publish by hand, run the `release` workflow from the Actions tab, or push a tag such as `v0.2.1`.

Updates are signed with a key that is not in the repository. Generate one with `npx tauri signer generate -w ~/.tauri/kensa.key`, put the public half in `src-tauri/tauri.conf.json`, and add the private half as the `TAURI_SIGNING_PRIVATE_KEY` repository secret. Lose it and installed copies can no longer update. To build signed locally, set `TAURI_SIGNING_PRIVATE_KEY` to the key path (and an empty `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) before `npm run tauri build`.

Releases must be public, as the updater reads `latest.json` without a token. This signs the update, not the installer.

## Status

Early, and in daily use on GitLab. GitHub covers the inbox, review pages, comments, reviews and merging, and is thinner elsewhere. Azure DevOps support is new: it was written against the REST 7.1 documentation and its own tests, and has not yet been run against a live organisation, so expect rough edges and please report them. Known gaps:

- GitHub has no draft comments, thread resolving or CI status, and reviewers, assignees and labels cannot be changed
- Azure DevOps has no draft comments or suggestions, comments go out as soon as you post them, and the rebase button is missing because Azure only rebases while it completes a pull request (pick a rebase merge instead). Comments on Azure pull requests are counted for a few pull requests per sync, so a new comment can take a few syncs to notify on a busy inbox
- Replies and approvals do not notify yet
- No conflict resolution in the app. Kensa can rebase and links to GitLab's editor
- GitHub sign-in is a pasted token, with no device flow
- No `.kensa.yml` for team rules
- Starting at sign-in is Windows only
- Light mode is less tested than dark
- No license file yet, so nobody else may use or change this code until one is added
