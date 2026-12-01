//! The git side of restacking: fetch, rebase in a throwaway folder, and push. Git signs in with the
//! token Kensa keeps, passed in the environment so it never appears on a command line.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::stack::only_version_files;

pub struct Git {
    pub dir: PathBuf,
    auth: Option<String>,
}

impl Git {
    pub fn new(dir: impl Into<PathBuf>, auth: Option<String>) -> Self {
        Self { dir: dir.into(), auth }
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new("git");
        command
            .current_dir(&self.dir)
            // Line endings are left as they are, so a rebase on Windows does not rewrite files.
            .args(["-c", "core.autocrlf=false", "-c", "core.safecrlf=false"])
            .args(args)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_EDITOR", "true");
        if let Some(header) = &self.auth {
            command
                .env("GIT_CONFIG_COUNT", "2")
                .env("GIT_CONFIG_KEY_0", "http.https://github.com/.extraheader")
                .env("GIT_CONFIG_VALUE_0", header)
                // Git's own credential helpers are skipped, so only Kensa's token is used.
                .env("GIT_CONFIG_KEY_1", "credential.helper")
                .env("GIT_CONFIG_VALUE_1", "");
        }
        command
    }

    /// Run git. The answer is the output, or the error text.
    pub fn run(&self, args: &[&str]) -> Result<String, String> {
        let (ok, out, err) = self.exec(args);
        if ok { Ok(out) } else { Err(format!("git {}: {}", args.join(" "), err.trim())) }
    }

    pub fn exec(&self, args: &[&str]) -> (bool, String, String) {
        match self.command(args).output() {
            Ok(output) => (
                output.status.success(),
                String::from_utf8_lossy(&output.stdout).trim().to_owned(),
                String::from_utf8_lossy(&output.stderr).trim().to_owned(),
            ),
            Err(error) => (false, String::new(), error.to_string()),
        }
    }

    pub fn unmerged(&self) -> Vec<String> {
        let (_, out, _) = self.exec(&["diff", "--name-only", "--diff-filter=U"]);
        out.lines().map(str::to_owned).filter(|line| !line.is_empty()).collect()
    }
}

/// The top folder of the repository the command runs in.
pub fn repo_root(from: &Path) -> Result<PathBuf, String> {
    let git = Git::new(from, None);
    git.run(&["rev-parse", "--show-toplevel"]).map(PathBuf::from)
}

pub fn origin_url(root: &Path) -> Result<String, String> {
    Git::new(root, None).run(&["remote", "get-url", "origin"])
}

/// Bring the remote branches up to date, over https with Kensa's token.
pub fn fetch(git: &Git, https_url: &str) -> Result<(), String> {
    git.run(&["fetch", "--quiet", https_url, "+refs/heads/*:refs/remotes/origin/*"]).map(|_| ())
}

/// Move `branch` onto `onto`, replaying only the commits after `old_base`, then push it. Runs in a
/// throwaway checkout, so the folder the user works in is never touched. Conflicts that are only
/// version bumps are settled by taking the new base's copy. Any other conflict stops with the
/// files named and nothing pushed.
pub fn restack(
    git: &Git,
    https_url: &str,
    branch: &str,
    old_head: &str,
    old_base: &str,
    onto: &str,
) -> Result<String, String> {
    let folder = std::env::temp_dir().join(format!("kensa-stack-{}-{}", std::process::id(), branch.replace('/', "-")));
    let folder_text = folder.to_string_lossy().into_owned();
    git.run(&["worktree", "add", "--quiet", "--detach", &folder_text, &format!("origin/{branch}")])?;
    let work = Git::new(&folder, git.auth.clone());
    let outcome = rebase_there(&work, https_url, branch, old_head, old_base, onto);
    // The throwaway checkout goes away whether or not it worked.
    if !git.exec(&["worktree", "remove", "--force", &folder_text]).0 {
        let _ = std::fs::remove_dir_all(&folder);
        let _ = git.exec(&["worktree", "prune"]);
    }
    outcome
}

fn rebase_there(work: &Git, https_url: &str, branch: &str, old_head: &str, old_base: &str, onto: &str) -> Result<String, String> {
    let (mut ok, _, _) = work.exec(&["rebase", "--onto", onto, old_base]);
    while !ok {
        let files = work.unmerged();
        if !only_version_files(&files) {
            let _ = work.exec(&["rebase", "--abort"]);
            return Err(if files.is_empty() {
                format!("The rebase of {branch} stopped for a reason other than conflicts.")
            } else {
                format!("{branch} has conflicts in {}. Nothing was pushed. Resolve them by hand.", files.join(", "))
            });
        }
        for file in &files {
            // Only the conflicting lines take the new base's side. The rest of the file keeps what
            // the branch changed, such as a dependency it added. In a rebase, "ours" is the new base.
            let path = work.dir.join(file);
            let text = std::fs::read_to_string(&path).map_err(|error| format!("{file}: {error}"))?;
            std::fs::write(&path, keep_ours(&text)).map_err(|error| format!("{file}: {error}"))?;
            work.run(&["add", "--", file])?;
        }
        ok = work.exec(&["rebase", "--continue"]).0;
    }
    let new_head = work.run(&["rev-parse", "HEAD"])?;
    let lease = format!("--force-with-lease=refs/heads/{branch}:{old_head}");
    work.run(&["push", "--quiet", &lease, https_url, &format!("HEAD:refs/heads/{branch}")])?;
    Ok(new_head)
}

/// A file with conflict markers, resolved by taking the first side of every conflict.
pub fn keep_ours(text: &str) -> String {
    let mut out = String::new();
    let mut state = 0; // 0 outside, 1 in ours, 2 in theirs
    for line in text.split_inclusive('\n') {
        if line.starts_with("<<<<<<<") {
            state = 1;
        } else if line.starts_with("=======") && state == 1 {
            state = 2;
        } else if line.starts_with(">>>>>>>") && state == 2 {
            state = 0;
        } else if state != 2 {
            out.push_str(line);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::keep_ours;

    #[test]
    fn keeps_the_new_base_side_and_the_rest() {
        let text = "a\n<<<<<<< HEAD\nversion = 2\n=======\nversion = 3\n>>>>>>> x\ndep = 1\n";
        assert_eq!(keep_ours(text), "a\nversion = 2\ndep = 1\n");
    }
}
