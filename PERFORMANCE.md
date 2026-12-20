# Performance

Kensa must feel instant. A reviewer opens it dozens of times a day, so every wait is a cost they pay again and again.
This document says what "fast" means here, how the app gets there, and which rules every change must follow.
It is a companion to `AGENTS.md`. When the two disagree, fix the disagreement in the same change.

## What we learn from Linear

Linear feels fast because of a small set of decisions, not one trick. The decisions that matter for us:

1. **The UI never waits on the network.** Linear keeps its database on the user's machine and treats the server as a sync target. Kensa has the same shape: the UI reads from the Rust core and its SQLite cache, and GitLab, GitHub and `git` are the sync target.
2. **Writes apply first and confirm later.** The screen updates at once. A background step makes the change real, and rolls back only on failure.
3. **Ship little, split a lot, preload the rest.** The first paint needs a small amount of code. Everything else loads in parallel in the background.
4. **Render first, verify second.** Show what we already have. Let the next request be the one that finds a problem.
5. **Updates are granular.** A change to one row must not render the list.
6. **The keyboard is the fast path.** ⌘K searches local data, so it needs no request.
7. **Animate only what the GPU animates.** `transform` and `opacity`. Never layout. Keep durations short.

Our twist: Kensa is a desktop app, so we also own the process, the disk and the threads. The core can do work in parallel, keep long-lived processes, watch the file system and cache on disk. A web app cannot. We must use that.

## Budgets

These are limits, not goals. A change that breaks one needs a reason in its description.

| Area                                   | Budget                                                                |
| -------------------------------------- | --------------------------------------------------------------------- |
| Frame rate while scrolling or moving   | 120 fps on a 120 Hz display. Never below 60 fps.                      |
| Click to visible response              | Under 100 ms. Local data shows in one frame.                          |
| Open a screen whose data is cached     | First paint with data in under 50 ms. No spinner.                     |
| Open a screen whose data is not cached | First paint of the shell in under 50 ms. Data fills in as it arrives. |
| App start to usable window             | Under 400 ms on a warm start.                                         |
| Commands that read the cache           | Under 5 ms in the core.                                               |
| Commands that run `git`                | Never more than one process per user action where git allows it.      |
| Memory, idle                           | Under 250 MB. Diffs outside the viewport are not in memory as DOM.    |
| Main-thread task                       | No task longer than 50 ms.                                            |
| JavaScript for the first screen        | Under 300 KB gzip. Route and diff code load later.                    |

## How data flows (the "local database")

Kensa has three cache layers. Data moves down only when the layer above misses.

| Layer | Where                          | Holds                                              | Lives for                                         | Invalidated by                             |
| ----- | ------------------------------ | -------------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| L0    | TanStack Query, in the webview | Anything the UI showed                             | `gcTime` 24 h; `staleTime` 30 s by default        | Query keys after a user action or an event |
| L1    | SQLite `blob_cache` and tables | Commit patches, file versions at a commit, MR data | Until the size cap (512 MB); oldest rows go first | Never for immutable data; events for MRs   |
| L2    | `git`, the provider API        | The truth                                          | n/a                                               | n/a                                        |

Rules:

- **Immutable data is cached forever.** A commit, a file at a full commit hash and a pushed MR version never change. Key them by hash. Do not give them a TTL.
- **Volatile data gets a short `staleTime` and a trigger.** `git status` and the working-tree patches go stale after 3 s and refetch on window focus. Better: a file watcher on `.git` emits an event and the UI invalidates by key.
- **Stale data shows at once, then updates.** Never blank a screen to refetch. Stale-while-revalidate is the default.
- **Invalidate by key, never the whole repo.** After a stage, refresh `status` and the two patches. Do not refresh commits or branches. See `useRepoActions`.
- **Cold start reads the cache.** The sync steps run after the first paint. They never block it.
- **Persist what is expensive to compute and cheap to store.** Parsed diffs, flag results and avatar bytes belong on disk. Respect the size cap and show it in Settings.
- **One query, one key, many readers.** A component asks for data with a shared `queryOptions` object. TanStack Query merges the requests. Do not fetch in an effect.

## UI rules

### Rendering

- **Never mount what the user cannot see.** Long lists and long diffs render only near the viewport. Use `@tanstack/react-virtual` for rows. For a diff file, mount the renderer when the section is within about 1200 px of the scroll area, and reserve its height first so the scrollbar does not jump (see `PatchView`).
- **Cap before you render.** A file over 800 lines starts collapsed. A diff over 3,000 lines shows a notice. Show counts from the data, not from the DOM.
- **Keep work off the main thread.** Highlighting runs in WebAssembly. Parsing a very large patch moves to a worker when it takes over 16 ms.
- **Do not put fast-changing state in a wide context.** A context value that changes on every pointer move re-renders every consumer. Hold drag state in a ref and write CSS variables, or use a store with selectors. `ShellContext` is a known offender (see Debt).
- **Subscribe narrowly.** A component reads the one field it needs. Use `select` in `useQuery` to cut re-renders.
- **Memoise stable objects that cross a component boundary.** Options objects, loaders and callbacks passed to heavy children (for example `FileDiff`) must keep their identity.
- **Do not animate layout. Do not blur.** `backdrop-filter` on a sticky header repaints the area behind it on every scroll frame. Use a solid colour.
- **Avoid `will-change` and `contain` by habit.** Add them only after a trace shows a gain.

### Navigation

- **Loaders start work and return.** A route loader calls `prefetchQuery` without `await` and returns. The page paints at once and fills in. Await only data without which the page makes no sense (settings).
- **Preload on intent.** The router preloads a route's loader on hover and focus (`defaultPreload: 'intent'`).
- **Split by route and by weight.** Heavy modules (the diff renderer, the highlighter, charts) load with `lazy()` after the shell paints.
- **No spinner under 200 ms.** Show nothing, then a skeleton that matches the final layout. Avoid layout shift.

### Animation

Follow Linear: motion explains where a thing came from, and it is short.

- Animate `transform`, `opacity`, and sometimes `background-color`. Nothing else.
- Durations: hover 0–120 ms, popovers 100–150 ms, panels at most 250 ms.
- Be asymmetric. Show a popover instantly. Fade it out in 150 ms.
- Respect `prefers-reduced-motion`.
- No transitions on list rows. They make a fast list feel slow.

### CSS and assets

- One variable font per family. Preload it with `crossorigin`. Use `font-display: swap`.
- Inline the critical shell CSS and the saved theme tokens in `index.html`, so the first frame already has the right size and colours (see Startup).
- Use SVG icons from one set. Do not ship an icon font.

## Core rules (Rust)

### Processes and threads

- **One process per action, not per item.** Starting `git` costs 20 to 80 ms on Windows. A loop that starts one process per file is a bug. We built the untracked-file patches in memory for this reason. Use one `git` call that returns many results (`for-each-ref`, `diff --numstat`, `ls-files -z`, `cat-file --batch`).
- **Run independent reads in parallel.** `tokio::join!` the calls that do not depend on each other.
- **Prefer `gix` for reads.** It runs in-process, with no spawn. Use it for commits, refs, trees and status when its output is correct for the case. Use the `git` binary for writes and for output we parse (diffs), as `AGENTS.md` says.
- **Keep a long-lived `git cat-file --batch` per active repo** when we read many blobs (expanding context in a large diff). One process serves thousands of reads.
- **Never block the async runtime.** CPU work and blocking file reads go to `spawn_blocking`. Never hold a `std::sync::Mutex` across `.await`.
- **Time-box everything.** Every command has a timeout and a kill-on-drop. A slow repo must not freeze a screen.
- **Cancel work the user left behind.** When a screen changes, drop its in-flight requests. Long reads check a cancel flag.
- **Reads take no locks.** We set `GIT_OPTIONAL_LOCKS=0` so a background `status` never blocks the user's own git.

### Git specifics

- Use `status --porcelain=v2 --branch -z`. It is one process and cheap to parse.
- Turn on `core.untrackedCache` and `core.fsmonitor` suggestions in Settings for large repos. Do not change user config silently.
- Limit every walk (`--max-count`, `take(n)`). Report `truncated` instead of loading 50,000 commits.
- Avoid whole-history commands in hot paths (`shortlog`, `log --all`). Load them on demand and cache the result.
- Use `--first-parent` for merge commits. Use `-M` only when needed, because rename detection costs time on large diffs.
- Watch `.git/index`, `.git/HEAD` and `.git/refs` with the `notify` crate. Debounce at 100 ms. Emit `repo:changed` with the repo id. For the working tree, refetch on window focus; do not watch the whole tree.

### SQLite

- Open with `journal_mode=WAL`, `synchronous=NORMAL`, `temp_store=MEMORY` and a `mmap_size` of 128 MB. (Add these pragmas to `store::db::open`.)
- Keep one writer. Read from a pool. Batch writes in one transaction.
- Store immutable blobs in `blob_cache`. Store structured data in real columns, not JSON, when the UI filters on it.
- Index every column a `WHERE` or `ORDER BY` touches. Check with `EXPLAIN QUERY PLAN`.
- Prune by size in the same step as the insert, in small batches, so no write stalls.

### The bridge (IPC)

- **Send less.** A command returns what the screen shows, not the whole record. Page lists. Send counts and ids first, details on demand.
- **Do not send the same bytes twice.** Cache on the JS side by key. The core does not re-send an unchanged payload.
- **Large payloads go as bytes.** A JSON string that holds a 5 MB patch is escaped, copied and parsed. Return `tauri::ipc::Response` with raw bytes, or stream through a `Channel`, for anything over about 256 KB.
- **Do heavy parsing once, in Rust.** Parse a patch in the core and send hunks and ranges, so the webview does not parse the same text again. (Today the webview parses with `processPatch`; see Debt.)
- **Events carry ids, not data.** `mr:updated` tells the UI what to invalidate. The UI then reads the cache.
- **Batch commands that fire together.** If a screen always needs `status`, `branches` and `unpushed`, add one `get_repo_overview` command. One round trip beats three.

### Build

- Release profile stays `opt-level = 3`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = true`.
- Keep dependency features minimal. A feature we do not use is compile time and binary size.
- Remove unused dependencies. They slow every build and grow the app.

## Startup

1. **Hide the window until the shell can paint.** Create the window with `visible: false`, set the background colour, then show it on the first `requestAnimationFrame` after React mounts. No white flash, no half-drawn frame.
2. **Paint the shell from saved tokens.** An inline script in `index.html` reads the saved theme, sidebar width and collapsed state from `localStorage` and sets CSS variables before any bundle loads. The first frame has the right layout. Store a copy of these three values whenever they change.
3. **Open the database in parallel with window creation.** The `setup` hook currently opens SQLite on the main thread. Move it to a task and manage the state when ready. Commands that need it await a `OnceCell`.
4. **Initialise nothing the first screen does not need.** The highlighter, the keychain and the pollers start after first paint.
5. **Preload the likely next screens.** After first paint, idle-load the inbox, the repo route and the diff chunk, as Linear does with its service worker. In a desktop app, a plain `import()` in `requestIdleCallback` is enough: the assets are local.
6. **Split vendors by package** when a library is large and changes rarely (`@pierre/diffs`, the highlighter, `motion`). Cache invalidation then follows the dependency, not the app. Target modern WebView2 and WKWebView only: `build.target: 'esnext'`, no polyfills.

## Measure first

- **Dev toolbar.** It shows a live FPS meter. Watch it while you scroll, resize and switch screens. Under 60 fps is a bug.
- **Frame traces.** WebView2: open DevTools, Performance, record a navigation. WKWebView: Safari Web Inspector, Timelines. Look for long tasks, forced layouts and large paints.
- **React.** Use the Profiler to count renders. A navigation should render each visible component once.
- **Rust.** Wrap each command in a `tracing` span. In debug builds the dev toolbar Logs tab shows every `git` call with its duration. Use `cargo flamegraph` for CPU and `tokio-console` for stalled tasks.
- **Marks.** Add `performance.mark` at app start, first paint, first data and first diff. Print the deltas in the dev toolbar.
- **Fixtures.** Test against a large repo (for example the Linux kernel or `next.js`), a 2,000-file diff and a file with a 20,000-character line. Fast on a small repo proves nothing.
- **Budgets in CI.** Fail the build when the first-screen JavaScript grows past its budget. Track it per pull request.

## Known debt in the current code

Ordered by effect on what users feel. Items 1 to 9 are done; the rest stay open.

Done:

- The sidebar drag writes `--sidebar-width` to the page and renders React once, on release.
- The sidebar slides with `transform`. The page gap and the main panel change width at once, so no layout animation runs behind a heavy page.
- One `get_repo_overview` command reads status, unpushed commits and branches in parallel. Three views select from one query.
- The database opens on first use, warmed in the background. It no longer blocks start-up.
- Dev log lines arrive as events (`dev:log`), throttled to four refreshes a second. There is no polling.
- The FPS number lives in its own component, so it renders only that chip.
- A watcher on each open repo's `.git` folder emits `repo:changed`. The UI invalidates by key.
- SQLite opens with WAL, `synchronous=NORMAL`, `temp_store=memory` and a 128 MB `mmap_size`.
- The Changes list is virtualised with `@tanstack/react-virtual`.
- Unused Rust dependencies are removed (`globset`, `serde_yaml`, notifications, shell, `tracing-subscriber`). Add them back when a milestone needs them.

Open:

1. **The webview parses patches.** `processPatch` runs on the main thread for every file. Parse in Rust, send hunks, and let the renderer take ready data.
2. **The patch text goes over IPC as a JSON string.** Large patches are slow to escape and copy. Use raw bytes (`tauri::ipc::Response`) for anything over about 256 KB. `tauri-specta` bindings assume JSON, so this needs a hand-written typed wrapper.
3. **Diff hydration reads whole files.** A diff near the viewport asks for both versions of its file so it can expand unchanged lines. This is cheap for source files and costly for a 5 MB generated file. Skip hydration over a size limit, and expand on click instead.
4. **The unpushed commit walk runs on every overview refresh.** Cache it by HEAD and upstream hash.
5. **No `cat-file --batch` process.** Reading many blobs spawns one `git show` each. Keep one long-lived process per open repo.
6. **The working tree is not watched.** Edits to files appear on window focus or after a Kensa action. A watcher on the whole tree needs ignore rules first.
7. **The shell context is still wide.** `useShell` returns one object, so any change re-renders every consumer. Split it by concern or use a store with selectors.
8. **The first screen waits for settings.** The root loader awaits `get_settings`. Paint the shell from `localStorage` tokens first (see Startup).

## Review checklist

Paste this into every pull request that touches the UI or the core.

- [ ] I checked the dev toolbar FPS while using the feature. It stayed at or above 60 fps.
- [ ] No screen waits on a command before it paints. Loaders start work and return.
- [ ] Every new query has a `staleTime` that fits its data, and a key an action can invalidate.
- [ ] Immutable data is cached by hash with no TTL.
- [ ] No loop starts a process or runs a query per item.
- [ ] Long lists and long diffs render only near the viewport.
- [ ] Animations use `transform` or `opacity` only, and run in 250 ms or less.
- [ ] No `backdrop-filter`, no layout animation, no `transition: all`.
- [ ] Large payloads do not travel as one JSON string.
- [ ] I tested with a large repo, not only a small one.
