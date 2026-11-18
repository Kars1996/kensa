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

## Releasing

Installed copies update themselves from GitHub Releases. To ship a version:

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Commit, then tag and push: `git tag v0.2.1 && git push origin v0.2.1`.
3. The `release` workflow builds the installers, signs them and attaches `latest.json`.

The signing key lives outside the repo (`~/.tauri/kensa.key`). Add its contents as the
`TAURI_SIGNING_PRIVATE_KEY` repository secret. The matching public key is in
`src-tauri/tauri.conf.json`. Lose the key and installed copies can no longer be updated.

Releases must be public for the updater to read `latest.json` without a token.
