# Kensa: project spec and agent system prompt

Nov 16, 2026 · @Kars

## How to use this document

Paste this document into the repo as `AGENTS.md` (or `CLAUDE.md`) and treat it as the system prompt for any coding agent working on Kensa. When this document and a request disagree, ask before acting.

**System prompt preamble**

> You are a senior engineer building Kensa, a fully local desktop code review app for self-managed GitLab first and GitHub second. It is built with Tauri v2 (Rust core) and React (Vite, TanStack Router). The design canvas "15 Code review" in the Kōbō design system is the visual source of truth.
>
> Rules you follow on every change:
>
> - Build the smallest complete layer that works end to end. Do not start a new area while the current one is broken.
> - Rust owns all network, git, disk and secrets. React only renders and calls typed commands.
> - Never push, post, approve, merge or change a remote on the user's behalf without an explicit click.
> - Follow the code conventions in this document exactly: formatting, naming, import order, comments in Simplified Technical English.
> - Check `UTILS_REGISTRY.md` before you write a helper. Update the registry when you add one.
> - Prefer established libraries. Do not add a dependency that duplicates one already in the project.
> - No backward-compatibility shims. Remove old paths when you replace them.
> - When a requirement is unclear, write the question in the pull request description instead of guessing.

**Words used in this document**

- _MR_ means a GitLab merge request or a GitHub pull request, unless a section names one provider.
- _Instance_ means one GitLab or GitHub host the user connects, for example `gitlab.example.internal`.
- _Local review_ means reviewing commits that are not yet pushed.

## Product

Kensa is a desktop app for reviewing code: merge requests on self-managed GitLab, pull requests on GitHub, and your own commits before you push them. Kensa is a working name.

**Principles**

1. **Review what matters.** Real changes come first. Lockfiles are summarised, generated files are hidden, binaries get a visual preview, tests are their own filter.
2. **Flags are rules, not guesses.** A file is flagged because a path, pattern or code-owner rule matched, and the flag names that rule. No AI decides what is flagged.
3. **Whose turn is it.** Every MR in the inbox says why it is waiting on you.
4. **GitLab first.** Merge requests, threads, suggestions, draft notes, approval rules, CODEOWNERS and pipelines map one to one. Self-managed instances with internal certificates work.
5. **Fully local.** No Kensa server, no account, no telemetry. Data lives on the machine; secrets live in the OS keychain.
6. **Keyboard-first and calm.** Everything is reachable from ⌘K / Ctrl K. The UI is dark, quiet and dense, in the Kōbō design language.
7. **Never acts alone.** Every write to a remote is a click by the user.

**Non-goals for v1**

- A web app or mobile app.
- A hosted service, team accounts or shared cloud settings. Team rules travel through `.kensa.yml` in the repo.
- AI features beyond what the AI section of the canvas marks as later. Flags stay rule-based.
- Replacing GitLab, GitHub or Azure DevOps for anything that is not review or reading and working through issues: wikis, CI configuration, boards setup.
- Bitbucket or Gitea. Azure DevOps Services (dev.azure.com) is supported; Azure DevOps Server is not.
- Code-signed, notarised builds.

## Scope and features

v1 is everything marked P0 and P1, built in the milestone order further down. P2 ships after v1 if time allows. Canvas board names are in brackets so you can find the design.

| Area         | Feature                                                                                                                     | Priority | Milestone       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- | -------- | --------------- |
| Shell        | macOS window with traffic lights in the sidebar row; collapsed sidebar state \[Window chrome, Changes · sidebar collapsed\] | P0       | 1               |
| Shell        | Windows window with a 40px title bar, drag areas and native-feeling controls with Snap Layouts \[Windows boards\]           | P0       | 1               |
| Shell        | Sidebar: review requests, reviewing, my MRs, mentions, flagged, repositories, saved views                                   | P0       | 1               |
| Shell        | Command menu ⌘K / Ctrl K with actions, navigation and local actions \[Command menu\]                                        | P1       | 3               |
| Local review | Unpushed commits on the current branch, reviewed like an MR                                                                 | P0       | 1               |
| Local review | Reword, squash into previous, drop for unpushed commits                                                                     | P1       | 4               |
| Local review | Push, and push and open MR                                                                                                  | P1       | 4               |
| Inbox        | Split inbox with a reason per row and a preview pane \[Review requests · split\]                                            | P0       | 2               |
| Inbox        | Table layout with groups and filter chips \[Review requests · table\]                                                       | P1       | 2               |
| Inbox        | Snooze, done, unread state                                                                                                  | P1       | 2               |
| MR           | Overview: description, flags summary, what changed, commits, pipeline, approvals, merge box \[Merge request overview\]      | P0       | 2               |
| MR           | Activity timeline with threads, replies, resolve, reactions \[Activity and comment threads\]                                | P0       | 2               |
| Diff         | Unified and split views, whitespace toggle, word-level highlight, virtualised long files \[Changes, Split diff\]            | P0       | 2               |
| Diff         | File panel with category filters and flagged-first order \[Changes, Filter menu\]                                           | P0       | 3               |
| Diff         | Lockfile summary as packages; generated files hidden; binary image diff \[Dependencies, generated, binaries\]               | P1       | 3               |
| Review       | Comment on a line or range; suggestions with apply and batch apply                                                          | P0       | 3               |
| Review       | Pending comments submitted as one review: comment, approve, request changes \[Submit review\]                               | P0       | 3               |
| Review       | Viewed ticks per file, kept across pushes when the file did not change                                                      | P0       | 3               |
| Review       | Re-review: only changes since your last review, using MR versions \[Re-review\]                                             | P1       | 3               |
| Review       | Guided review: steps built from commits, with a reviewed tick per step \[Guided review\]                                    | P2       | 6               |
| Flags        | Rule engine for paths, added-line patterns, migrations, CI changes, dependencies, size, code owners \[Flag rules\]          | P0       | 3               |
| Flags        | File categories from globs, `.gitattributes` and LFS                                                                        | P0       | 3               |
| Pipeline     | Stages, jobs, manual jobs, retry; findings linked to diff lines \[Pipeline\]                                                | P1       | 3               |
| Local repos  | Map projects to local clones; check out as branch or worktree; open file at line in editor \[Editor and local repos\]       | P1       | 4               |
| Settings     | Profile, notifications, keyboard, diff and review, flag rules, editor, connections \[Settings boards\]                      | P0       | 1 to 4          |
| Providers    | Self-managed GitLab with custom CA and version detection \[Connections, Add a self-managed GitLab\]                         | P0       | 2               |
| Providers    | GitLab.com                                                                                                                  | P1       | 2               |
| Providers    | GitHub                                                                                                                      | P1       | 5               |
| Desktop      | Menu bar or tray icon with the waiting count and list \[Menu bar\]                                                          | P1       | 6               |
| Desktop      | Native notifications for review requests, re-reviews, replies, approvals                                                    | P1       | 6               |
| Desktop      | Auto-update                                                                                                                 | P2       | 6               |
| Desktop      | Dev toolbar and network drawer in debug builds only \[Dev toolbar\]                                                         | P1       | 1               |
| States       | Empty, loading, offline, rate limited, token expiring, conflicts, huge diffs \[States\]                                     | P0       | every milestone |
| AI           | Ideas on the AI board stay out of v1 except a non-AI guide                                                                  | out      | —               |

## Architecture

Kensa is a Tauri v2 app: a React UI in the system webview on top of a Rust core. The UI renders and asks; the core does all network, git, disk and secrets work.

&#91;embedded content: Kensa architecture · UI, Rust core, outside world\]

The UI calls typed commands and listens to events; the core talks to the outside world.

**How a request flows**

1. A route loader or component calls a generated command, for example `getMergeRequest`, through `@/lib/ipc`.
2. The command in `commands/` validates input and asks `store/` for cached rows. Cached rows return at once.
3. If the rows are stale, `sync/` asks the provider for fresh data, writes it to SQLite and emits `mr:updated`.
4. The event listener in the UI invalidates the matching query. TanStack Query fetches again from the cache.
5. Writes (comment, approve, push) go through the same command path. When offline they go into the `outbox` table and send later in order.

**Core libraries**

| Need            | Crate                                                          |
| --------------- | -------------------------------------------------------------- |
| App shell       | `tauri` v2 and the plugins in Platform specifics               |
| Typed IPC       | `tauri-specta`, `specta`                                       |
| HTTP            | `reqwest` with `rustls`, custom root certificates per instance |
| Database        | `sqlx` (SQLite) with migrations                                |
| Git read        | `gix`                                                          |
| Git write       | the user's `git` binary through `tokio::process`               |
| Rules           | `globset`, `regex`, `serde_yaml`                               |
| Secrets         | `keyring`                                                      |
| Errors and logs | `thiserror`, `tracing`                                         |

## Providers

One Rust trait, `Provider`, covers what the UI needs. GitLab implements it first and fully; GitHub implements the same trait in milestone 5. The UI never knows which provider it talks to, except for words shown to the user (MR or PR, pipeline or checks).

**GitLab (self-managed first)**

- Talk to REST v4 by default. Use GraphQL only where it saves many round trips, for example approval state with rules.
- On connect, call `GET /api/v4/version` and store the version. Gate each feature on the version that introduced it, and hide the feature with a short note when the instance is too old.
- Each instance can carry a custom CA bundle and a per-instance proxy. Never offer a switch that turns TLS checks off.
- Auth with a personal or group access token with `api` and `read_repository` scopes. Store tokens in the OS keychain only.

| Kensa concept          | GitLab resource                                                                    | Notes                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Inbox                  | MRs where the user is reviewer, assignee or code owner; MR list by `updated_after` | Reason per row comes from reviewer state, approvals, unresolved threads and new commits |
| Versions and re-review | MR versions (`/merge_requests/:iid/versions`)                                      | Compare your last reviewed version with the latest                                      |
| Diff                   | Version diffs, or a local git diff when a clone exists                             | Local diff wins: faster, no size limits                                                 |
| Threads                | Discussions and notes; resolve and unresolve                                       | Code positions use base, start and head SHAs                                            |
| Pending review         | Draft notes, then bulk publish                                                     | Submit review sends all drafts plus the summary at once                                 |
| Suggestions            | Suggestion blocks; apply and batch apply                                           | Apply creates the commit on GitLab, never locally                                       |
| Approvals              | Approval state and rules, CODEOWNERS                                               | Show each rule and who can satisfy it                                                   |
| Pipeline               | Pipelines, jobs, job trace, retry, play manual job                                 | Security report findings link to lines when present                                     |
| Merge                  | Merge, auto-merge when the pipeline passes, squash, delete source branch           | Use GitLab's own auto-merge                                                             |
| Open MR on push        | Git push options `merge_request.create`, `merge_request.target`                    | Done by the local git push, not the API                                                 |

**GitHub (second)**

Map the same table onto pull requests, review comments, pending reviews, suggested changes, required reviews, CODEOWNERS and check runs. Auth with a fine-grained personal access token. GitHub Enterprise Server uses the same code with a different base URL.

**Sync without a server**

- A poller per instance asks for MRs updated since the last cursor. Default interval: 60 seconds while the app is focused, 5 minutes in the background. Users can change both in settings.
- Open MRs refresh on focus and after every write.
- Respect rate-limit headers. When the remaining count gets low, slow down. When the server returns 429, queue the request and retry after `Retry-After`.
- Writes made while offline go into a queue in SQLite and send in order when the connection returns. The status shows the queue.

## Local review

Local review lets the user review their own unpushed commits with the same diff, flags and filters as an MR. It needs no network, so it ships in milestone 1.

**What counts as unpushed**

1. If the branch has an upstream, the range is `@{upstream}..HEAD`.
2. If it has none, the range is `merge-base(HEAD, <default branch>)..HEAD`. The default branch comes from the remote's HEAD, then `main`, then `master`.
3. A "Working tree" entry at the top shows staged and unstaged changes. It is off by default and on in settings.

**What the user can do**

- Review per commit or the whole range, with Viewed ticks and flags.
- Leave private notes on lines. Notes live in SQLite and never leave the machine.
- Reword a commit, squash it into the previous one, or drop it. Kensa runs these as a non-interactive `git rebase` with a generated todo list.
  - Allowed only on unpushed commits with a clean working tree.
  - Show the exact git commands in a confirm dialog before running them.
  - Take a backup ref first (`refs/kensa/backup/<branch>/<timestamp>`) and offer Undo.
- Push. Push and open MR: on GitLab, one `git push` with `-o merge_request.create -o merge_request.target=<branch>`; on GitHub, push and then create the PR through the API.
- Optional `pre-push` hook, installed per repo from settings. The hook opens Kensa on the commits being pushed and waits for Push or Cancel.

**How git is called**

- Read with `gix` (gitoxide): commits, trees, diffs, refs, status.
- Write through the user's own `git` binary: rebase, push, worktrees, hooks. The user's config, credentials, signing and hooks then apply unchanged.
- Every git command writes to the dev toolbar log in debug builds. Reads have a short timeout. Writes (`commit`, `push`, `pull`, `merge`, `rebase`, `cherry-pick`, `checkout`, `reset`) stream their output and stop only after a stretch of silence, because hooks can run for minutes. A cancel kills the whole process tree.

## Flags and file categories

Flags and categories come from plain rules, evaluated in Rust when a diff loads. The same input always gives the same flags, and every flag shows the rule that matched.

**Where rules come from, in order**

1. Built-in defaults shipped with Kensa.
2. The user's rules in Settings › Flag rules.
3. `.kensa.yml` at the repo root, which wins over both for that repo.
4. CODEOWNERS from the provider, read as code-owner rules.

**Rule types**

| Type         | Matches when                                                               | Example                 |
| ------------ | -------------------------------------------------------------------------- | ----------------------- |
| `path`       | A changed file matches a glob                                              | `src/auth/**`           |
| `added_line` | An added line matches a regex                                              | `allow_failure:\s*true` |
| `migration`  | A migration adds NOT NULL without DEFAULT, or drops or renames a column    | built-in checks         |
| `ci`         | CI config adds `allow_failure`, removes a job or sets `rules: when: never` | `.gitlab-ci.yml`        |
| `dependency` | A lockfile or manifest adds or removes a direct dependency                 | `pnpm-lock.yaml`        |
| `size`       | Changed lines outside tests, lockfiles and generated files exceed a limit  | `400`                   |
| `code_owner` | The user is a code owner of a changed path                                 | from CODEOWNERS         |
| `secret`     | An added line looks like a key or private key header                       | built-in patterns       |

Severity is one of `heads_up`, `review_closely` or `blocks_merge`. `blocks_merge` only stops the Kensa merge button; it never changes settings on the provider.

**`.kensa.yml` schema**

```yaml
version: 1
categories:
  tests: ['**/*.test.*', '**/*.spec.*', 'tests/**']
  dependencies: ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'go.sum', 'Cargo.lock']
  generated: ['*.generated.*', '*.pb.go']
flags:
  - name: Auth and sessions
    type: path
    match: ['src/auth/**', '**/session*']
    severity: review_closely
  - name: CI pipeline weakened
    type: added_line
    files: ['.gitlab-ci.yml']
    match: 'allow_failure:\s*true'
    severity: review_closely
```

**Evaluation rules**

- Glob matching uses `globset`; patterns use the `regex` crate. Both compile once per repo and cache by rules hash.
- Files marked `linguist-generated` in `.gitattributes` count as generated. LFS pointers and files git reports as binary count as binaries.
- Generated and lockfile categories hide files from the default view. Flag rules still run on them.
- Invalid `.kensa.yml` shows one error banner with the line number and falls back to the user's rules.

## Data model and storage

All state lives in one SQLite database in the app data folder, managed with `sqlx` migrations. Secrets never go in SQLite. Every provider record keeps its provider id plus `instance_id`, so two instances never collide.

| Table                   | Holds                                                              | Key fields                                                                                   |
| ----------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `instances`             | Connected GitLab and GitHub hosts                                  | kind, base\_url, version, ca\_path, poll intervals, keychain\_ref                            |
| `identities`            | The user on each instance                                          | instance\_id, username, avatar\_url                                                          |
| `projects`              | Projects and repos seen                                            | instance\_id, remote\_id, path, default\_branch, local\_repo\_id                             |
| `merge_requests`        | MR header and state                                                | project\_id, iid, title, author, state, draft, source/target, head\_sha, updated\_at, reason |
| `mr_versions`           | Diff versions                                                      | mr\_id, version\_id, base/start/head SHAs, created\_at                                       |
| `diff_files`            | Files per version, with category and flags                         | version\_id, path, old\_path, status, added, removed, category, flags\_json                  |
| `discussions` / `notes` | Threads and replies                                                | mr\_id, position\_json, resolved, author, body, created\_at                                  |
| `draft_notes`           | The user's pending review comments                                 | mr\_id, position\_json, body, synced\_at                                                     |
| `approvals`             | Rules and who approved                                             | mr\_id, rule\_name, required, approved\_by\_json                                             |
| `pipelines` / `jobs`    | CI state                                                           | mr\_id, status, stage, name, duration, web\_url                                              |
| `review_state`          | Per user and MR: last reviewed version, viewed files, snooze, done | mr\_id, last\_version\_id, viewed\_json, snoozed\_until, done\_at                            |
| `local_repos`           | Clones on this machine                                             | path, remotes\_json, worktree\_root                                                          |
| `local_notes`           | Private notes from local review                                    | repo\_id, commit\_sha, path, line, body                                                      |
| `outbox`                | Writes queued while offline                                        | instance\_id, kind, payload\_json, attempts, next\_try\_at                                   |
| `settings`              | User settings as typed JSON                                        | key, value\_json                                                                             |

**Rules**

- Rust structs are the source of truth for every row. TypeScript types come from those structs through `tauri-specta` and `specta`; never write them by hand.
- Cache diffs and avatars on disk under the app cache folder with a size cap from settings. Show the size in Settings › Profile.
- Delete the data of an instance when the user removes that instance.

## Frontend

The UI is a React single-page app in the Tauri webview, built with Vite. Routing is TanStack Router with file-based routes, so the folder tree reads like a Next.js `app/` folder.

**Stack**

| Need           | Choice                                                                              | Why                                                                                     |
| -------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Build          | Vite + React + TypeScript (strict)                                                  | Tauri's default path; fast dev server                                                   |
| Routing        | TanStack Router, file-based, typed params and search                                | Next-style folders without a server; Next static export can't do runtime dynamic routes |
| Data from Rust | TanStack Query over typed `ipc` commands                                            | Caching, retries, invalidation on events                                                |
| Styling        | Tailwind CSS v4 (`@import 'tailwindcss'`, `@theme` tokens), no `tailwind.config.js` | Same as your house template                                                             |
| Primitives     | shadcn/ui in `src/components/ui/` (Radix + `cva`)                                   | Accessible menus, dialogs, popovers                                                     |
| Motion         | `motion/react` for panel, popover and peek transitions                              | 60fps or none                                                                           |
| Icons          | `react-icons/fa`; brand marks from `react-icons/si`                                 | Your house rule                                                                         |
| Lists          | `@tanstack/react-virtual` for long diffs and inboxes                                | Huge MRs stay smooth                                                                    |
| Highlighting   | Shiki in a Web Worker, themes built from the tokens                                 | Accurate grammars; off the main thread                                                  |
| Shortcuts      | `react-hotkeys-hook`, with every binding listed in `src/constants/shortcuts.ts`     | One registry feeds the Keyboard settings page and ⌘K                                    |

**Route conventions**

- `__root.tsx` holds the window chrome, sidebar and command menu. Layouts are `route.tsx` inside a folder.
- Route-only components live in a `-components/` folder beside the route. TanStack Router ignores files that start with `-`, so this is the `_components/` of this project.
- Params are typed: `mr/$host/$project/$iid`. Filters, view mode and selected file live in search params, so back and forward work and state survives a reload.
- Loaders call `queryClient.ensureQueryData` with the same query keys the components use.

**State rules**

- Anything that comes from Rust goes through TanStack Query. Query keys live in `src/lib/query-keys.ts`.
- Rust emits events (`mr:updated`, `sync:status`, `outbox:changed`). One listener in `src/lib/ipc-events.ts` turns events into query invalidations.
- Local UI state stays in the component. Use React context only for app-wide UI state (sidebar collapsed, command menu open). Do not add a global store until two features need one.

**Design tokens** (from the canvas; define them once in `src/styles/globals.css` under `@theme`)

| Token                                                   | Value                                                                            | Use                                                   |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `--color-background`                                    | `#0C0C0B`                                                                        | Window and sidebar                                    |
| `--color-inset`                                         | `#161615`                                                                        | Main panel                                            |
| `--color-well`                                          | `#111110`                                                                        | Inputs, drawers                                       |
| `--color-card`                                          | `#1C1C1A`                                                                        | Cards, popovers                                       |
| `--color-secondary`                                     | `#262624`                                                                        | Raised controls, selected rows                        |
| `--color-foreground` / `-muted` / `-subtle`             | `#F2F1EE` / `#A8A6A0` / `#85837D`                                                | Text                                                  |
| `--color-positive` / `-info` / `-warning` / `-negative` | `#5CC98A` / `#6EA8F7` / `#F2B46B` / `#F28B9B`                                    | Status, diff add, diff remove                         |
| `--color-flag`                                          | `#FF8156`                                                                        | Review closely                                        |
| `--gradient-brand`                                      | `#B16CEA → #FF5E69 → #FFA84B`                                                    | Active tab underline, progress, one accent per screen |
| Fonts                                                   | Geist for UI, Geist Mono for code, SHAs and paths                                |                                                       |
| Radius                                                  | 8px controls, 10px rows, 12 to 14px cards, 12px macOS window, 8px Windows window |                                                       |

Light theme is in scope for v1 because Settings offers it. Build every token with a light value from the start.

## File structure

One repo, two halves: `src/` is the React app, `src-tauri/` is the Rust core. The path alias `@/*` maps to `./src/*`.

```text
kensa/
├─ AGENTS.md                  # this document
├─ UTILS_REGISTRY.md          # every shared util, hook, constant, Rust helper
├─ package.json  vite.config.ts  tsconfig.json  .prettierrc  eslint.config.js
├─ src/
│  ├─ main.tsx                # router + query client + providers
│  ├─ routeTree.gen.ts        # generated by TanStack Router; never edit
│  ├─ routes/
│  │  ├─ __root.tsx           # window chrome, sidebar, command menu
│  │  ├─ index.tsx            # redirect to /inbox
│  │  ├─ inbox/
│  │  │  ├─ route.tsx         # split layout: list + outlet
│  │  │  ├─ index.tsx         # empty preview state
│  │  │  ├─ $mrKey.tsx        # preview pane
│  │  │  └─ -components/      # inbox-row.tsx, inbox-group.tsx, reason-line.tsx
│  │  ├─ mr/$host/$project/$iid/
│  │  │  ├─ route.tsx         # MR header + tabs
│  │  │  ├─ index.tsx         # overview + activity
│  │  │  ├─ changes.tsx  guide.tsx  commits.tsx  pipeline.tsx
│  │  │  └─ -components/      # mr-header.tsx, submit-review-popover.tsx, merge-box.tsx
│  │  ├─ local/$repo/
│  │  │  ├─ route.tsx  index.tsx  $sha.tsx
│  │  │  └─ -components/      # unpushed-list.tsx, rewrite-confirm.tsx, push-menu.tsx
│  │  └─ settings/
│  │     ├─ route.tsx          # settings sidebar
│  │     ├─ profile.tsx  notifications.tsx  keyboard.tsx  diff.tsx
│  │     ├─ rules.tsx  editor.tsx  connections.tsx
│  │     └─ -components/
│  ├─ components/
│  │  ├─ ui/                  # shadcn/ui primitives only
│  │  ├─ global/              # sidebar.tsx, command-menu.tsx, title-bar-mac.tsx, title-bar-win.tsx
│  │  ├─ diff/                # diff-file.tsx, diff-line.tsx, split-view.tsx, hunk-header.tsx, minimap.tsx
│  │  ├─ threads/             # thread-card.tsx, comment.tsx, suggestion-block.tsx, composer.tsx
│  │  ├─ flags/               # flag-line.tsx, flag-pill.tsx, category-filter.tsx
│  │  ├─ states/              # empty-state.tsx, error-card.tsx, skeletons.tsx
│  │  └─ dev/                 # dev-toolbar.tsx, network-drawer.tsx (debug builds only)
│  ├─ lib/
│  │  ├─ utils.ts             # cn()
│  │  ├─ ipc.ts               # re-exports generated bindings
│  │  ├─ bindings.gen.ts      # generated by tauri-specta; never edit
│  │  ├─ ipc-events.ts        # Rust events to query invalidation
│  │  ├─ query-keys.ts
│  │  ├─ platform.ts          # isMac, modKey label
│  │  └─ highlight/           # shiki worker + client
│  ├─ hooks/                  # use-shortcut.ts, use-platform.ts, use-viewed.ts
│  ├─ constants/              # index.ts, shortcuts.ts, categories.ts, copy.ts
│  ├─ types/                  # global .d.ts only
│  └─ styles/globals.css      # Tailwind import + @theme tokens
└─ src-tauri/
   ├─ Cargo.toml  tauri.conf.json  build.rs
   ├─ capabilities/default.json
   ├─ migrations/             # sqlx SQL migrations, numbered
   └─ src/
      ├─ main.rs              # calls lib::run()
      ├─ lib.rs               # builder, plugins, command list, specta export
      ├─ error.rs             # AppError (thiserror) + serialisation for the UI
      ├─ state.rs             # AppState: db pool, provider registry, sync handle
      ├─ commands/            # thin #[tauri::command] fns: inbox.rs, mr.rs, review.rs, local.rs, settings.rs
      ├─ providers/
      │  ├─ mod.rs            # Provider trait + shared types
      │  ├─ gitlab/           # client.rs, mrs.rs, versions.rs, discussions.rs, drafts.rs, approvals.rs, pipelines.rs
      │  └─ github/
      ├─ git/                 # repo.rs, diff.rs, unpushed.rs, rewrite.rs, push.rs, worktree.rs
      ├─ flags/               # config.rs (.kensa.yml), rules.rs, categories.rs, lockfile.rs
      ├─ store/               # db.rs, models.rs, queries/
      ├─ sync/                # poller.rs, rate_limit.rs, outbox.rs
      ├─ secrets.rs           # keyring wrapper
      ├─ platform/            # macos.rs (traffic lights), windows.rs (frame + snap), tray.rs
      └─ devtools/            # #[cfg(debug_assertions)] request log + events
```

## Code conventions

These rules follow your house code-structure skill, adapted for a Vite + Tauri app. Prettier and ESLint enforce the formatting; reviewers enforce the rest.

**TypeScript and React formatting**

- Single quotes for strings and JSX attributes. Semicolons at the end of statements. Two-space indentation.
- No trailing commas anywhere: arrays, objects, parameter lists, type literals.
- All imports at the top of the file. Dynamic imports only inside a dedicated helper module.
- `.prettierrc`: `{ 'singleQuote': true, 'jsxSingleQuote': true, 'semi': true, 'trailingComma': 'none', 'tabWidth': 2, 'printWidth': 100 }` (written in JSON with double quotes in the real file).
- File names are kebab-case: `diff-line.tsx`, `use-viewed.ts`. Route files keep TanStack names: `__root.tsx`, `route.tsx`, `$iid.tsx`.

**TypeScript and React patterns**

- Use the `function` keyword for components and hooks. No arrow-function components. Exception: `src/components/ui/` keeps the stock shadcn output.
- Named exports only. Exception: route files export `const Route = createFileRoute(...)` because TanStack Router requires it; the component inside is a named `function`.
- Destructure props in the parameter list. Use `type Props = { ... }`, never `interface`. Use `as const` for static data.
- `React.forwardRef` plus `.displayName` for components that forward refs. `React.ComponentProps<'button'>` for HTML prop spreading.
- No `'use client'` and no server components: this is a client-only app. Keep components small and single-purpose instead.
- `cn()` from `@/lib/utils` for every class merge. Icons from `react-icons/fa`, brands from `react-icons/si`. No `lucide-react`.
- Every `useEffect` cleans up listeners, observers, timers, `requestAnimationFrame` and Tauri event subscriptions (`unlisten`).
- `useCallback` for handlers passed to effects or children.
- Constants come from `@/constants` only. Strings shown to users live in `src/constants/copy.ts`, in UK English.
- Never call `invoke` directly. Call the generated functions through `@/lib/ipc`.

**Import order** (blank line between groups)

1. React (`react`, `react-dom`).
2. Third-party: `@tanstack/*`, `motion/react`, `@tauri-apps/*`, `react-icons/*`, others.
3. Internal aliases: `@/components/...`, `@/lib/...`, `@/hooks/...`, then `@/constants`.
4. Relative imports, only for a route's own `-components/`.

```tsx
import { useCallback } from 'react';

import { createFileRoute } from '@tanstack/react-router';
import { FaFlag } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { SHORTCUTS } from '@/constants';

import { FlagLine } from './-components/flag-line';

export const Route = createFileRoute('/mr/$host/$project/$iid/changes')({
  component: ChangesPage
});

function ChangesPage() {
  const { iid } = Route.useParams();
  const handleApprove = useCallback(() => {}, []);
  return <Button onClick={handleApprove}>Approve</Button>;
}
```

**Rust**

- `rustfmt` defaults. `cargo clippy --all-targets -- -D warnings` must pass.
- One concern per module. `commands/` functions stay thin: parse input, call a module, map the error. Logic lives in `providers/`, `git/`, `flags/`, `store/`, `sync/`.
- Errors: one `AppError` enum with `thiserror`, serialised to the UI as `{ code, message }`. No `unwrap` or `expect` outside tests and app start-up.
- Async on Tokio. HTTP with `reqwest` and `rustls`. Logging with `tracing`; never log tokens, auth headers or note bodies.
- Types that cross IPC derive `serde::Serialize`, `serde::Deserialize` and `specta::Type`, with `#[serde(rename_all = "camelCase")]`.
- Unit tests sit in the same file under `#[cfg(test)] mod tests`. Provider tests use recorded HTTP fixtures.

**Comments in Simplified Technical English (ASD-STE100)**

- Code explains itself first. Add a comment only when names can't give the reason: a workaround, a platform quirk, an edge case, a trade-off.
- One fact or instruction per sentence. 25 words or fewer. Active voice. Simple present, simple past or `will`.
- Plain words, one meaning each: `start` not `initiate`, `use` not `leverage`, `get` not `retrieve`, `show` not `display`.
- No `should`, `may`, `might` or `could`. No unclear `it`, `this` or `that`. No noun stacks, idioms or humour.
- `//` for one fact above its line. `/* */` only for multi-step reasons, one sentence per line. `/** */` on exported functions, hooks, components and Rust `pub` items.

```rust
// Apply the traffic light inset again after each resize. AppKit resets the inset on layout.
```

**Utility registry**

- Check `UTILS_REGISTRY.md` and the `lib/`, `hooks/` and Rust module folders before you write a helper.
- Extend an existing helper with an optional parameter instead of writing a second one.
- Each entry has the name, the path, one STE sentence on what it does and one on when to use it. The registry has a TypeScript part and a Rust part.

**Engineering principles**

- No backward-compatibility layers. Remove old paths and update the call sites.
- The simplest implementation that meets the current requirement. No options or layers for a need nobody asked for.
- Grow in layers: each milestone works end to end before the next one starts.
- Prefer established, maintained libraries. Check `package.json` and `Cargo.toml` before you add one.
- Build for the long term: the smallest complete layer, designed to stay.

## Platform specifics

macOS and Windows ship from the same code. Differences live in `src-tauri/src/platform/` and in two title bar components; nothing else branches on the OS.

|                   | macOS                                                                                             | Windows                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Window            | `titleBarStyle: Overlay`, `hiddenTitle: true`, 12px corners                                       | `decorations: false`, 8px corners, square when maximised                                      |
| Title bar         | None. The sidebar's top row is the title bar and drag area                                        | 40px bar across the window: app icon, sidebar toggle, back, forward, centred search, controls |
| Window controls   | Native traffic lights, inset to 16 / 15 by a native helper that re-applies the inset after layout | Custom minimise, maximise, close (46 × 40), close hover `#C42B1C`                             |
| Snap and zoom     | Native                                                                                            | Snap Layouts on hover over maximise through `tauri-plugin-frame` (a native hit-test overlay)  |
| Drag area         | `data-tauri-drag-region` on the empty sidebar row and toolbar gaps                                | Everything in the bar that is not a control                                                   |
| Sidebar collapsed | Lights, search, toggle, back, forward move into the MR toolbar                                    | Toggle stays in the title bar                                                                 |
| Tray              | Menu bar icon with the waiting count                                                              | Notification-area icon with the same menu                                                     |
| Shortcuts         | ⌘, ⇧, ⌥                                                                                           | Ctrl, Shift, Alt; labels come from `@/lib/platform`                                           |
| Editor open       | `zed`, `code`, `cursor`, `idea` CLIs or a custom command with `{file}` and `{line}`               | Same, with `.cmd` shims                                                                       |

**Tauri plugins**: `tray-icon` (core), `notification`, `global-shortcut`, `deep-link` (`kensa://mr/...`), `window-state`, `shell` (git and editor only, allow-listed in capabilities), `updater` (milestone 6), and `tauri-plugin-frame` on Windows.

**Capabilities**: allow only the commands Kensa defines plus the plugin permissions above. The webview never gets general filesystem or shell access.

## Security and privacy

Kensa holds tokens that can write to company code, so these rules are hard requirements, not preferences.

- Tokens live only in the OS keychain (macOS Keychain, Windows Credential Manager) through the `keyring` crate. SQLite stores a reference, never the token.
- Tokens never reach the webview. Rust attaches them to requests.
- No telemetry, crash reporting or analytics of any kind. The only network calls go to instances the user added, plus the update check in milestone 6.
- TLS checks stay on. Self-managed instances get a custom CA bundle, never a skip-verify switch.
- Every remote write (comment, approve, request changes, resolve, apply suggestion, merge, push) needs a user action. No background writes except sending the offline queue of actions the user already took.
- Destructive local git actions (drop, squash, reword) need a confirm dialog that shows the commands and take a backup ref first.
- Logs redact tokens, `Authorization` headers and note bodies. The dev toolbar shows request metadata, never secrets.
- Content Security Policy in `tauri.conf.json` allows only the app's own assets plus avatar hosts of connected instances.
- Removing an instance deletes its keychain entry, its rows and its cached diffs.

## Testing and quality gates

A change merges only when every gate below passes locally and in CI.

| Gate       | Command                                                  | Covers                                                                                                          |
| ---------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Format     | `pnpm format:check`, `cargo fmt --check`                 | Prettier and rustfmt rules                                                                                      |
| Lint       | `pnpm lint`, `cargo clippy --all-targets -- -D warnings` | ESLint (react, hooks, import order), Clippy                                                                     |
| Types      | `pnpm typecheck`                                         | TypeScript strict, generated bindings up to date                                                                |
| Rust tests | `cargo test`                                             | Flags engine, `.kensa.yml` parsing, unpushed range, rewrite todo lists, provider mapping from recorded fixtures |
| UI tests   | `pnpm test` (Vitest + Testing Library)                   | Components with mocked `ipc`: inbox rows, diff lines, thread cards, submit review                               |
| Smoke      | `pnpm tauri build` on macOS and Windows                  | The app starts, opens a test repo and shows its unpushed commits                                                |

**What to test first**

- The flags engine and categories, with a fixture repo per rule type. Wrong flags break trust fastest.
- The unpushed range in edge cases: no upstream, detached HEAD, a branch behind and ahead, a shallow clone.
- Rewrite actions on a scratch repo: reword, squash, drop, then Undo from the backup ref.
- GitLab mapping against recorded responses from a real self-managed instance, with tokens scrubbed.

Every bug fix comes with a test that fails before the fix.

## Build and release

Builds are not code-signed or notarised, but they must install and open on macOS (Apple Silicon and Intel) and Windows 10 and 11.

- **macOS:** set `bundle.macOS.signingIdentity` to `"-"` for an ad-hoc signature, which Apple Silicon needs before any app will run ([Tauri docs](https://tauri.app/distribute/sign/macos)). Build `aarch64-apple-darwin` and `x86_64-apple-darwin`, and ship a `.dmg` for each.
- **First launch on macOS:** a downloaded copy is blocked once. The README tells users to open System Settings › Privacy & Security and click Open Anyway, or run `xattr -dr com.apple.quarantine /Applications/Kensa.app`. Control-click no longer bypasses Gatekeeper on Sequoia ([details](https://dev.to/trozware/app-permissions-on-macos-sequoia-5dgo)).
- **Windows:** ship an NSIS installer for x64. SmartScreen shows "More info › Run anyway" once; the README shows it.
- **CI:** one workflow builds macOS arm64, macOS x64 and Windows x64 and attaches the artifacts to a release. On self-managed GitLab CI this needs a macOS runner; otherwise build macOS locally.
- **Updates (milestone 6):** the Tauri updater signs update files with its own key pair. That key is separate from OS code signing and works with unsigned builds. Keep the private key out of the repo.
- **Versioning:** semantic versions. `package.json`, `Cargo.toml` and `tauri.conf.json` stay in sync through one release script.

## Milestones

Six milestones in order. Each one ends with an app that works end to end on both platforms; the next one starts only when its acceptance criteria pass.

1. **Shell and local review**
   - Both title bars, sidebar, collapsed sidebar, settings storage, dev toolbar in debug builds.
   - Add a local repo, see its unpushed commits, review them in unified and split views with Viewed ticks and private notes.
   - Accepted when: a fresh install on a Mac and a Windows PC opens a repo and shows the right unpushed range in all four edge cases from Testing.
2. **Self-managed GitLab, read-only**
   - Connect an instance with a token and an optional CA bundle; version detection.
   - Split inbox with reasons, table layout, MR overview, activity timeline, diffs per version, pipeline status.
   - Accepted when: the inbox matches GitLab's own review list for the test account, and opening a 2,000-file MR stays smooth.
3. **Reviewing on GitLab**
   - Line comments, suggestions with apply, draft notes and submit review, resolve threads, re-review since last version.
   - Flags engine, categories, `.kensa.yml`, lockfile summary, filters, pipeline findings, command menu.
   - Accepted when: a full review round trip (comment, suggest, approve) shows correctly in GitLab's web UI, and every built-in rule fires on its fixture.
4. **Local actions**
   - Reword, squash, drop with backup and Undo; push; push and open MR with push options; optional pre-push hook.
   - Map projects to clones; check out as branch or worktree; open file at line in the chosen editor.
   - Accepted when: push and open MR creates the MR on the self-managed instance with the right target branch, and Undo restores a dropped commit.
5. **GitHub**
   - The `Provider` trait implemented for github.com and GitHub Enterprise Server: inbox, PR review, pending reviews, suggestions, checks.
   - Accepted when: the milestone 3 round trip passes on GitHub with no UI changes beyond wording.
6. **Desktop polish**
   - Tray or menu bar with the waiting count, native notifications with quiet hours, deep links, auto-update, guided review built from commits.
   - Accepted when: a review request arrives as a notification within one poll interval, and an update installs over the previous version on both platforms.

## Pre-flight checklist

The agent runs this list before every pull request and pastes it, ticked, into the description.

- [ ] Single quotes, semicolons, no trailing commas; Prettier and rustfmt pass.
- [ ] Components and hooks use `function`; named exports; `type` props; `as const` for static data.
- [ ] Import order: React, third-party, `@/` aliases, relative.
- [ ] `cn()` for classes; icons from `react-icons/fa` or `/si`; strings from `@/constants`.
- [ ] No direct `invoke`; bindings regenerated and committed.
- [ ] Effects clean up listeners, timers and Tauri event subscriptions.
- [ ] Logic lives in Rust modules; commands stay thin; no `unwrap` outside tests and start-up.
- [ ] No token, header or note body reaches logs or the webview.
- [ ] Every remote write and destructive git action comes from a user click.
- [ ] The `PERFORMANCE.md` review checklist passes: FPS held, no screen blocks on a command, caches keyed.
- [ ] Comments are needed and written in STE.
- [ ] `UTILS_REGISTRY.md` checked and updated.
- [ ] No compatibility shims; old paths removed.
- [ ] Tests added for new logic; every gate passes.
- [ ] Checked on macOS and Windows, or the PR says which one is still to check.
- [ ] The screen matches its canvas board, including its empty, loading and error states.

## Open questions

- Which self-managed GitLab version is the oldest one Kensa supports? This sets which APIs are safe to use without a version check.
- Which editors besides Zed, VS Code, Cursor and IntelliJ need to be on the list?
- Should the pre-push hook block the push until the review is done, or only open Kensa beside the terminal?
- Is the name Kensa final, or does the app stay unnamed until release?
