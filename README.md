# Kensa

A fully local desktop app for reviewing code: merge requests on self-managed GitLab, pull requests on GitHub, and your own commits before you push them. No server, no account, no telemetry. Secrets stay in the OS keychain.

Built with Tauri v2 (Rust core) and React (Vite, TanStack Router, Tailwind v4). Status: early scaffold. Read [AGENTS.md](AGENTS.md) for the full spec and conventions.

## Requirements

- Node.js 22 or newer and npm
- Rust (stable) through [rustup](https://rustup.rs)
- Tauri system dependencies: [prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 on Windows, Xcode command line tools on macOS)
- `git` on your `PATH`

## Develop

```bash
npm install
npm run tauri dev
```

| Command                                         | What it does                                      |
| ----------------------------------------------- | ------------------------------------------------- |
| `npm run tauri dev`                             | Run the app with hot reload                       |
| `npm run tauri build`                           | Build an installer                                |
| `npm run typecheck` / `lint` / `format:check`   | Frontend gates                                    |
| `cargo clippy` / `cargo test` (in `src-tauri/`) | Rust gates                                        |
| `npm run design:extract`                        | Re-extract design boards from `design/plan3.html` |

## Layout

- `src/` React app. Routes in `src/routes/`, alias `@/*` maps to `src/*`.
- `src-tauri/` Rust core: network, git, disk, secrets.
- `design/` Design canvas. `plan3.html` is the bundled source; `boards/` holds one readable HTML file per screen. See [design/README.md](design/README.md).
- `AGENTS.md` project spec and agent rules. `UTILS_REGISTRY.md` shared helpers.

## Install an unsigned build

Builds are not code-signed.

- **macOS:** open System Settings › Privacy & Security and click Open Anyway, or run `xattr -dr com.apple.quarantine /Applications/Kensa.app`.
- **Windows:** at the SmartScreen prompt choose More info › Run anyway.
