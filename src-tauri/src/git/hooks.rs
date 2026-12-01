//! Finding the hooks and checks a repo will run, so the UI can say what a commit or push is
//! about to do before it does it.

use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::error::AppResult;
use crate::git::exec::run as git;

/// The hook names git knows. Anything else in a hooks folder is not a hook.
const HOOK_NAMES: [&str; 18] = [
    "applypatch-msg",
    "pre-applypatch",
    "post-applypatch",
    "pre-commit",
    "pre-merge-commit",
    "prepare-commit-msg",
    "commit-msg",
    "post-commit",
    "pre-rebase",
    "post-checkout",
    "post-merge",
    "pre-push",
    "pre-auto-gc",
    "post-rewrite",
    "pre-receive",
    "update",
    "post-update",
    "push-to-checkout",
];

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HookInfo {
    /// The git hook name, such as `pre-commit`.
    pub name: String,
    /// What runs it: `husky`, `pre-commit`, `.git/hooks` or a custom `core.hooksPath` folder.
    pub source: String,
    /// Path relative to the repo when inside it, otherwise absolute.
    pub path: String,
    /// The commands the script runs, comment lines and boilerplate left out. At most six.
    pub commands: Vec<String>,
    /// `false` when git would skip it on this system because it is not executable.
    pub executable: bool,
}

#[derive(Debug, Clone, Default, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoHooks {
    pub hooks: Vec<HookInfo>,
    pub hooks_path: Option<String>,
    pub husky: bool,
    pub lint_staged: bool,
    /// The ids in `.pre-commit-config.yaml`, when the repo uses the pre-commit framework.
    pub pre_commit_hooks: Vec<String>,
    pub has_pre_commit_config: bool,
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata().is_ok_and(|meta| meta.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(_path: &Path) -> bool {
    true
}

/// The lines of a hook script that do something.
fn script_commands(path: &Path) -> Vec<String> {
    let Ok(bytes) = std::fs::read(path) else { return Vec::new() };
    let text = String::from_utf8_lossy(&bytes[..bytes.len().min(4096)]).into_owned();
    text.lines()
        .map(str::trim)
        .filter(|line| {
            !line.is_empty()
                && !line.starts_with('#')
                && !line.contains("husky.sh")
                && !line.starts_with("set -")
                && !line.starts_with("export HUSKY")
                && *line != "fi"
                && *line != "then"
                && !line.starts_with("INSTALL_PYTHON")
                && !line.starts_with("ARGS=")
        })
        .take(6)
        .map(|line| line.chars().take(160).collect())
        .collect()
}

fn list_hooks(dir: &Path, repo: &Path, source: &str, skip_stubs: bool) -> Vec<HookInfo> {
    let mut found = Vec::new();
    for name in HOOK_NAMES {
        let path = dir.join(name);
        if !path.is_file() {
            continue;
        }
        let commands = script_commands(&path);
        // husky 9 writes a stub for each hook into `.husky/_`. The user's own script is the real one.
        if skip_stubs && commands.iter().any(|line| line.contains("husky.sh") || line.contains("h=\"")) {
            continue;
        }
        let relative = path.strip_prefix(repo).unwrap_or(&path);
        found.push(HookInfo {
            name: name.to_owned(),
            source: source.to_owned(),
            path: relative.display().to_string().replace('\\', "/"),
            commands,
            executable: is_executable(&path),
        });
    }
    found
}

fn config_has(repo: &Path, names: &[&str]) -> bool {
    names.iter().any(|name| repo.join(name).is_file())
}

fn package_has_lint_staged(repo: &Path) -> bool {
    std::fs::read_to_string(repo.join("package.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .is_some_and(|json| json.get("lint-staged").is_some())
}

/// Ids from a `.pre-commit-config.yaml`, without a YAML reader: the lines `- id: name`.
fn pre_commit_ids(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| line.trim_start().strip_prefix("- id:"))
        .map(|id| id.trim().trim_matches(['"', '\'']).to_owned())
        .filter(|id| !id.is_empty())
        .collect()
}

fn detect_in(repo: &Path, hooks_dir: &Path, hooks_path: Option<String>) -> RepoHooks {
    let mut hooks: Vec<HookInfo> = Vec::new();
    let husky_dir = repo.join(".husky");
    let husky = husky_dir.is_dir();
    if husky {
        hooks.extend(list_hooks(&husky_dir, repo, "husky", false));
    }
    let pre_commit_config = repo.join(".pre-commit-config.yaml");
    let has_pre_commit_config = pre_commit_config.is_file();
    let source = if hooks_path.is_some() { "core.hooksPath" } else { ".git/hooks" };
    for mut hook in list_hooks(hooks_dir, repo, source, true) {
        // A hook the user already has under `.husky` is the same hook seen through `.husky/_`.
        if hooks.iter().any(|known| known.name == hook.name) {
            continue;
        }
        if has_pre_commit_config && hook.commands.iter().any(|line| line.contains("pre-commit")) {
            hook.source = "pre-commit".to_owned();
        }
        hooks.push(hook);
    }
    let pre_commit_hooks = std::fs::read_to_string(&pre_commit_config)
        .map(|text| pre_commit_ids(&text))
        .unwrap_or_default();
    let lint_staged = package_has_lint_staged(repo)
        || config_has(
            repo,
            &[
                ".lintstagedrc",
                ".lintstagedrc.json",
                ".lintstagedrc.js",
                ".lintstagedrc.cjs",
                ".lintstagedrc.mjs",
                ".lintstagedrc.yaml",
                ".lintstagedrc.yml",
                "lint-staged.config.js",
                "lint-staged.config.cjs",
                "lint-staged.config.mjs",
            ],
        );
    RepoHooks { hooks, hooks_path, husky, lint_staged, pre_commit_hooks, has_pre_commit_config }
}

/// Find the hooks and checks of a repo.
pub async fn detect(repo: &Path) -> AppResult<RepoHooks> {
    let configured = git(repo, &["config", "--get", "core.hooksPath"], &[1])
        .await
        .ok()
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty());
    let default_dir = git(repo, &["rev-parse", "--git-path", "hooks"], &[])
        .await?
        .trim()
        .to_owned();
    let resolve = |text: &str| -> PathBuf {
        let path = PathBuf::from(text);
        if path.is_absolute() { path } else { repo.join(path) }
    };
    let dir = resolve(configured.as_deref().unwrap_or(&default_dir));
    let repo = repo.to_owned();
    tokio::task::spawn_blocking(move || detect_in(&repo, &dir, configured))
        .await
        .map_err(|error| crate::error::AppError::Git(error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kensa-hooks-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_husky_scripts_and_skips_stubs() {
        let repo = scratch("husky");
        std::fs::create_dir_all(repo.join(".husky/_")).unwrap();
        std::fs::write(repo.join(".husky/pre-commit"), "npx lint-staged\n# note\n").unwrap();
        std::fs::write(repo.join(".husky/_/pre-commit"), "#!/usr/bin/env sh\n. \"$(dirname \"$0\")/h\"\n").unwrap();
        std::fs::write(repo.join("package.json"), r#"{"lint-staged":{"*.ts":"eslint --fix"}}"#).unwrap();
        let found = detect_in(&repo, &repo.join(".husky/_"), Some(".husky/_".to_owned()));
        assert!(found.husky && found.lint_staged);
        assert_eq!(found.hooks.len(), 1);
        assert_eq!(found.hooks[0].name, "pre-commit");
        assert_eq!(found.hooks[0].source, "husky");
        assert_eq!(found.hooks[0].commands, ["npx lint-staged"]);
        let _ = std::fs::remove_dir_all(&repo);
    }

    #[test]
    fn finds_plain_hooks_and_the_framework() {
        let repo = scratch("plain");
        let dir = repo.join(".git/hooks");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("pre-push"), "#!/bin/sh\ncargo test\n").unwrap();
        std::fs::write(dir.join("pre-commit.sample"), "#!/bin/sh\n").unwrap();
        std::fs::write(dir.join("pre-commit"), "#!/bin/sh\nINSTALL_PYTHON=python\nexec pre-commit hook-impl\n").unwrap();
        std::fs::write(repo.join(".pre-commit-config.yaml"), "repos:\n- repo: x\n  hooks:\n  - id: ruff\n  - id: \"black\"\n").unwrap();
        let found = detect_in(&repo, &dir, None);
        let names: Vec<_> = found.hooks.iter().map(|hook| (hook.name.as_str(), hook.source.as_str())).collect();
        assert_eq!(names, [("pre-commit", "pre-commit"), ("pre-push", ".git/hooks")]);
        assert_eq!(found.pre_commit_hooks, ["ruff", "black"]);
        let _ = std::fs::remove_dir_all(&repo);
    }
}
