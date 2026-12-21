//! Branch clean-up: delete a branch from the remote, and delete local branches whose upstream is
//! gone. Both run the user's own `git`, so their config and credentials apply.

use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;
use crate::git::stream::describe;
use crate::git::work_branch::default_branch;

/// What a delete from the remote will run. The confirm dialog shows `command` as it is.
#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDeletePlan {
    pub remote: String,
    pub branch: String,
    pub command: String,
}

/// A local branch whose upstream branch is gone from the remote.
#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GoneBranch {
    pub name: String,
    pub upstream: String,
    pub current: bool,
}

/// The result of one local delete. `needs_force` is set when git refused an unmerged branch.
#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchDeleteResult {
    pub name: String,
    pub deleted: bool,
    pub needs_force: bool,
    pub error: Option<String>,
}

/// Split `origin/feat/x` into the remote and the branch. The longest matching remote name wins.
pub(crate) fn split_remote_branch<'a>(
    name: &'a str,
    remotes: &[String],
) -> Option<(&'a str, &'a str)> {
    remotes
        .iter()
        .filter_map(|remote| {
            name.strip_prefix(remote.as_str())?
                .strip_prefix('/')
                .map(|rest| (remote, rest))
        })
        .max_by_key(|(remote, _)| remote.len())
        .filter(|(_, branch)| !branch.is_empty())
        .map(|(remote, branch)| (&name[..remote.len()], branch))
}

/// The arguments that delete `branch` from `remote`.
pub(crate) fn remote_delete_args(remote: &str, branch: &str) -> Vec<String> {
    ["push", remote, "--delete", branch]
        .map(str::to_owned)
        .to_vec()
}

/// The current and the default branch stay on the remote.
pub(crate) fn ensure_deletable(
    branch: &str,
    current: Option<&str>,
    default: Option<&str>,
) -> AppResult<()> {
    if branch == "HEAD" || current == Some(branch) || default == Some(branch) {
        return Err(AppError::InvalidInput(format!(
            "Kensa does not delete {branch} from the remote. It is the current or the default branch."
        )));
    }
    Ok(())
}

/// Lines of `for-each-ref` with the format `name<TAB>upstream<TAB>track<TAB>head`. A branch is gone
/// when git marks its upstream track as `[gone]`.
pub(crate) fn parse_gone(text: &str) -> Vec<GoneBranch> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.split('\t');
            let (name, upstream, track, head) =
                (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
            (track == "[gone]" && !name.is_empty()).then(|| GoneBranch {
                name: name.to_owned(),
                upstream: upstream.to_owned(),
                current: head == "*",
            })
        })
        .collect()
}

/// Git says this when `branch -d` refuses a branch that is not merged.
pub(crate) fn needs_force(message: &str) -> bool {
    message.contains("not fully merged")
}

async fn remotes(repo: &Path) -> AppResult<Vec<String>> {
    Ok(git(repo, &["remote"], &[])
        .await?
        .lines()
        .map(|line| line.trim().to_owned())
        .collect())
}

async fn current(repo: &Path) -> Option<String> {
    let text = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"], &[1, 128])
        .await
        .ok()?;
    let name = text.trim();
    (!name.is_empty()).then(|| name.to_owned())
}

/// Check that a remote branch can go and give the exact command that deletes it.
pub async fn plan_remote_delete(repo: &Path, name: &str) -> AppResult<RemoteDeletePlan> {
    let remotes = remotes(repo).await?;
    let (remote, branch) = split_remote_branch(name, &remotes)
        .ok_or_else(|| AppError::InvalidInput(format!("{name} is not a branch on a remote.")))?;
    ensure_deletable(
        branch,
        current(repo).await.as_deref(),
        default_branch(repo).await.as_deref(),
    )?;
    let command = describe(&remote_delete_args(remote, branch));
    Ok(RemoteDeletePlan {
        remote: remote.to_owned(),
        branch: branch.to_owned(),
        command,
    })
}

/// Delete a branch from its remote with `git push <remote> --delete <branch>`.
pub async fn delete_remote(repo: &Path, name: &str) -> AppResult<()> {
    let plan = plan_remote_delete(repo, name).await?;
    git(repo, &remote_delete_args(&plan.remote, &plan.branch), &[]).await?;
    Ok(())
}

/// Local branches whose upstream is gone. Run a fetch with prune first for a fresh answer.
pub async fn list_gone(repo: &Path) -> AppResult<Vec<GoneBranch>> {
    let format = "--format=%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(HEAD)";
    Ok(parse_gone(
        &git(repo, &["for-each-ref", format, "refs/heads"], &[]).await?,
    ))
}

/// Delete local branches one by one with `git branch -d`, or `-D` when `force` is set. One that git
/// refuses does not stop the others. The current branch is never deleted.
pub async fn delete_local(repo: &Path, names: &[String], force: bool) -> Vec<BranchDeleteResult> {
    let current = current(repo).await;
    let flag = if force { "-D" } else { "-d" };
    let mut results = Vec::new();
    for name in names {
        let outcome = if current.as_deref() == Some(name.as_str()) {
            Err(AppError::InvalidInput(format!(
                "{name} is checked out. Switch to another branch first."
            )))
        } else {
            git(repo, &["branch", flag, name], &[]).await.map(|_| ())
        };
        results.push(match outcome {
            Ok(()) => BranchDeleteResult {
                name: name.clone(),
                deleted: true,
                needs_force: false,
                error: None,
            },
            Err(error) => {
                let message = error.to_string();
                BranchDeleteResult {
                    name: name.clone(),
                    deleted: false,
                    needs_force: !force && needs_force(&message),
                    error: Some(message),
                }
            }
        });
    }
    results
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{commit_file, run, temp};

    fn remotes(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_owned()).collect()
    }

    #[test]
    fn splits_the_remote_off_a_branch() {
        let list = remotes(&["origin", "origin/fork"]);
        assert_eq!(
            split_remote_branch("origin/feat/x", &list),
            Some(("origin", "feat/x"))
        );
        assert_eq!(
            split_remote_branch("origin/fork/x", &list),
            Some(("origin/fork", "x"))
        );
        assert_eq!(split_remote_branch("upstream/x", &list), None);
        assert_eq!(split_remote_branch("origin/", &list), None);
    }

    #[test]
    fn builds_the_delete_command() {
        let args = remote_delete_args("origin", "feat/x");
        assert_eq!(args, ["push", "origin", "--delete", "feat/x"]);
        assert_eq!(describe(&args), "git push origin --delete feat/x");
    }

    #[test]
    fn keeps_the_current_and_default_branch() {
        assert!(ensure_deletable("main", Some("feat"), Some("main")).is_err());
        assert!(ensure_deletable("feat", Some("feat"), Some("main")).is_err());
        assert!(ensure_deletable("HEAD", None, None).is_err());
        assert!(ensure_deletable("old", Some("feat"), Some("main")).is_ok());
    }

    #[test]
    fn finds_branches_with_a_gone_upstream() {
        let text = "main\torigin/main\t\t*\nold\torigin/old\t[gone]\t\nlocal\t\t\t\nahead\torigin/ahead\t[ahead 1]\t\ncur\torigin/cur\t[gone]\t*\n";
        let gone = parse_gone(text);
        assert_eq!(
            gone,
            vec![
                GoneBranch {
                    name: "old".to_owned(),
                    upstream: "origin/old".to_owned(),
                    current: false
                },
                GoneBranch {
                    name: "cur".to_owned(),
                    upstream: "origin/cur".to_owned(),
                    current: true
                },
            ]
        );
    }

    #[test]
    fn spots_the_unmerged_refusal() {
        assert!(needs_force("error: the branch 'x' is not fully merged."));
        assert!(!needs_force("error: branch 'x' not found."));
    }

    #[tokio::test]
    async fn lists_and_deletes_gone_branches_in_a_real_repo() {
        let root = temp("cleanup");
        let remote = root.join("remote.git");
        let work = root.join("work");
        std::fs::create_dir_all(&work).unwrap();
        run(&root, &["init", "-q", "--bare", "remote.git"]);
        run(&work, &["init", "-q", "-b", "main"]);
        commit_file(&work, "a.txt", "a");
        run(
            &work,
            &["remote", "add", "origin", remote.to_str().unwrap()],
        );
        run(&work, &["push", "-q", "-u", "origin", "main"]);
        run(&work, &["switch", "-q", "-c", "merged"]);
        run(&work, &["push", "-q", "-u", "origin", "merged"]);
        run(&work, &["switch", "-q", "-c", "unmerged"]);
        commit_file(&work, "b.txt", "b");
        run(&work, &["push", "-q", "-u", "origin", "unmerged"]);
        run(&work, &["switch", "-q", "main"]);
        run(
            &root,
            &["-C", "remote.git", "branch", "-D", "merged", "unmerged"],
        );
        run(&work, &["fetch", "-q", "--prune"]);

        let gone = list_gone(&work).await.unwrap();
        let names: Vec<&str> = gone.iter().map(|branch| branch.name.as_str()).collect();
        assert_eq!(names, ["merged", "unmerged"]);

        let first = delete_local(
            &work,
            &[
                "merged".to_owned(),
                "unmerged".to_owned(),
                "main".to_owned(),
            ],
            false,
        )
        .await;
        assert!(first[0].deleted);
        assert!(!first[1].deleted && first[1].needs_force);
        assert!(!first[2].deleted && !first[2].needs_force);

        let forced = delete_local(&work, &["unmerged".to_owned()], true).await;
        assert!(forced[0].deleted);
        assert!(list_gone(&work).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn deletes_a_branch_from_the_remote() {
        let root = temp("remote-delete");
        let work = root.join("work");
        std::fs::create_dir_all(&work).unwrap();
        run(&root, &["init", "-q", "--bare", "remote.git"]);
        run(&work, &["init", "-q", "-b", "main"]);
        commit_file(&work, "a.txt", "a");
        run(
            &work,
            &[
                "remote",
                "add",
                "origin",
                root.join("remote.git").to_str().unwrap(),
            ],
        );
        run(&work, &["push", "-q", "-u", "origin", "main"]);
        run(&work, &["switch", "-q", "-c", "topic"]);
        run(&work, &["push", "-q", "-u", "origin", "topic"]);
        run(&work, &["switch", "-q", "main"]);

        assert!(plan_remote_delete(&work, "origin/main").await.is_err());
        let plan = plan_remote_delete(&work, "origin/topic").await.unwrap();
        assert_eq!(plan.command, "git push origin --delete topic");
        delete_remote(&work, "origin/topic").await.unwrap();
        let heads = run(&root, &["-C", "remote.git", "branch", "--list", "topic"]);
        assert!(heads.is_empty());
    }
}
