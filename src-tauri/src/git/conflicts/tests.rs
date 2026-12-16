use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use crate::git::conflict_markers::Side;
use crate::git::test_support::run_with;

use super::file::{choose, choose_all, file, reopen, save};
use super::meta::{check_branch, check_path, meta_path, root, worktree_of};
use super::plan::{commit_plan, push_plan};
use super::prepare::{Prepare, prepare};
use super::status::{cleanup_stale, remove, status};
use super::{ConflictKind, ConflictStatus, Phase, Segment, Strategy, write};

static COUNTER: AtomicU32 = AtomicU32::new(0);

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kensa-cr-{}-{}-{name}",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn git_sync(dir: &Path, args: &[&str]) -> String {
    run_with(dir, &["core.autocrlf=false", "protocol.file.allow=always"], args)
}

fn put(dir: &Path, path: &str, content: &[u8]) {
    if let Some(parent) = dir.join(path).parent() {
        std::fs::create_dir_all(parent).unwrap();
    }
    std::fs::write(dir.join(path), content).unwrap();
}

fn commit_all(dir: &Path, message: &str) {
    git_sync(dir, &["add", "-A"]);
    git_sync(dir, &["commit", "-m", message]);
}

struct Fixture {
    data: PathBuf,
    clone: PathBuf,
    origin: PathBuf,
}

/// A remote with `main` and `feature` that both changed some files, and a clone of it.
fn fixture(
    name: &str,
    setup: impl Fn(&Path),
    on_feature: impl Fn(&Path),
    on_main: impl Fn(&Path),
) -> Fixture {
    let base = scratch(name);
    let origin = base.join("origin.git");
    let work = base.join("work");
    let clone = base.join("clone");
    let data = base.join("data");
    std::fs::create_dir_all(&origin).unwrap();
    git_sync(&origin, &["init", "--bare", "-b", "main"]);
    std::fs::create_dir_all(&work).unwrap();
    git_sync(&work, &["init", "-b", "main"]);
    git_sync(
        &work,
        &["remote", "add", "origin", &origin.to_string_lossy()],
    );
    setup(&work);
    commit_all(&work, "base");
    git_sync(&work, &["push", "origin", "main"]);
    git_sync(&work, &["checkout", "-b", "feature"]);
    on_feature(&work);
    commit_all(&work, "feature change");
    git_sync(&work, &["push", "origin", "feature"]);
    git_sync(&work, &["checkout", "main"]);
    on_main(&work);
    commit_all(&work, "main change");
    git_sync(&work, &["push", "origin", "main"]);
    let parent = base.clone();
    git_sync(&parent, &["clone", &origin.to_string_lossy(), "clone"]);
    // A global autocrlf setting would change the line endings the tests check.
    git_sync(&clone, &["config", "core.autocrlf", "false"]);
    Fixture {
        data,
        clone,
        origin,
    }
}

fn lines(items: &[&str]) -> Vec<u8> {
    let mut text = items.join("\n");
    text.push('\n');
    text.into_bytes()
}

fn request<'a>(f: &'a Fixture, strategy: Strategy, restart: bool) -> Prepare<'a> {
    Prepare {
        data_dir: &f.data,
        repo_id: 1,
        repo: &f.clone,
        source: "feature",
        target: "main",
        strategy,
        diff3: true,
        restart,
    }
}

fn simple(name: &str) -> Fixture {
    fixture(
        name,
        |dir| {
            put(dir, "a.txt", &lines(&["one", "two", "three"]));
            put(dir, "b.txt", &lines(&["keep"]));
        },
        |dir| put(dir, "a.txt", &lines(&["one", "two feature", "three"])),
        |dir| put(dir, "a.txt", &lines(&["one", "two main", "three"])),
    )
}

#[tokio::test]
async fn prepares_a_merge_and_lists_the_conflicted_files() {
    let f = simple("prepare");
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    assert_eq!(status.phase, Phase::Resolving);
    assert_eq!(status.total, 1);
    assert_eq!(status.resolved, 0);
    assert_eq!(status.files[0].path, "a.txt");
    assert_eq!(status.files[0].kind, ConflictKind::BothModified);
    assert_eq!(status.files[0].hunks, 1);
    assert_eq!(status.merge_message, "Merge branch 'main' into 'feature'");
    // The user's own folder was never touched.
    assert!(
        git_sync(&f.clone, &["status", "--porcelain"])
            .trim()
            .is_empty()
    );
    assert!(!f.clone.join(".git").join("MERGE_HEAD").exists());
    let content = file(&f.data, &status.session.id, "a.txt").await.unwrap();
    assert!(!content.resolved && !content.binary);
    assert_eq!(content.base.as_deref(), Some("one\ntwo\nthree\n"));
    assert_eq!(content.source.as_deref(), Some("one\ntwo feature\nthree\n"));
    assert_eq!(content.target.as_deref(), Some("one\ntwo main\nthree\n"));
    assert_eq!(content.segments.len(), 3);
    match &content.segments[1] {
        Segment::Conflict {
            source,
            target,
            base,
            ..
        } => {
            assert_eq!(source, &vec!["two feature\n".to_owned()]);
            assert_eq!(target, &vec!["two main\n".to_owned()]);
            assert_eq!(base.as_ref().map(Vec::len), Some(1));
        }
        Segment::Text { .. } => panic!("expected a conflict"),
    }
    remove(&f.data, &status.session.id).await.unwrap();
    let _ = f.origin;
}

#[tokio::test]
async fn saves_a_resolution_and_commits_a_merge_with_two_parents() {
    let f = simple("finish");
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    let refused = save(
        &f.data,
        &id,
        "a.txt",
        "<<<<<<< x\na\n=======\nb\n>>>>>>> y\n",
        false,
    )
    .await;
    assert!(refused.is_err());
    let after = save(&f.data, &id, "a.txt", "one\ntwo both\nthree\n", false)
        .await
        .unwrap();
    assert_eq!((after.phase, after.resolved), (Phase::ReadyToCommit, 1));
    let plan = commit_plan(&f.data, &id, &after.merge_message, false).unwrap();
    git_sync(&plan.dir, &["commit", "-m", &after.merge_message]);
    let done = status_after_commit(&f, &id).await;
    assert_eq!(done.phase, Phase::Committed);
    let parents = git_sync(&plan.dir, &["rev-list", "--parents", "-n", "1", "HEAD"]);
    assert_eq!(parents.split_whitespace().count(), 3);
    // The push goes to the source branch of the remote.
    let push = push_plan(&f.data, &id, false).unwrap();
    let args: Vec<&str> = push.args.iter().map(String::as_str).collect();
    git_sync(&plan.dir, &args);
    let tip = git_sync(&f.origin, &["rev-parse", "feature"]);
    assert_eq!(tip.trim(), done.head);
    remove(&f.data, &id).await.unwrap();
    assert!(!worktree_of(&f.data, &id).exists());
    assert!(!meta_path(&f.data, &id).exists());
    // The worktree is gone from the user's repo too.
    assert!(!git_sync(&f.clone, &["worktree", "list"]).contains("conflicts"));
}

async fn status_after_commit(f: &Fixture, id: &str) -> ConflictStatus {
    status(&f.data, id).await.unwrap()
}

#[tokio::test]
async fn chooses_a_side_for_one_file_and_for_all() {
    let f = fixture(
        "sides",
        |dir| {
            put(dir, "a.txt", &lines(&["1", "2", "3"]));
            put(dir, "b.txt", &lines(&["x", "y", "z"]));
        },
        |dir| {
            put(dir, "a.txt", &lines(&["1", "feature", "3"]));
            put(dir, "b.txt", &lines(&["x", "feature b", "z"]));
        },
        |dir| {
            put(dir, "a.txt", &lines(&["1", "main", "3"]));
            put(dir, "b.txt", &lines(&["x", "main b", "z"]));
        },
    );
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    assert_eq!(status.total, 2);
    let one = choose(&f.data, &id, "a.txt", Side::Target).await.unwrap();
    assert_eq!(one.resolved, 1);
    let dir = worktree_of(&f.data, &id);
    assert_eq!(
        std::fs::read_to_string(dir.join("a.txt")).unwrap(),
        "1\nmain\n3\n"
    );
    let all = choose_all(&f.data, &id, Side::Both).await.unwrap();
    assert_eq!(all.phase, Phase::ReadyToCommit);
    assert_eq!(
        std::fs::read_to_string(dir.join("b.txt")).unwrap(),
        "x\nfeature b\nmain b\nz\n"
    );
    // A resolved file can be opened again.
    let again = reopen(&f.data, &id, "a.txt").await.unwrap();
    assert_eq!(again.resolved, 1);
    assert_eq!(again.files[0].hunks, 1);
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn keeps_crlf_line_endings() {
    let f = fixture(
        "crlf",
        |dir| put(dir, "w.txt", b"one\r\ntwo\r\nthree\r\n"),
        |dir| put(dir, "w.txt", b"one\r\ntwo feature\r\nthree\r\n"),
        |dir| put(dir, "w.txt", b"one\r\ntwo main\r\nthree\r\n"),
    );
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    let content = file(&f.data, &id, "w.txt").await.unwrap();
    assert!(content.crlf);
    match &content.segments[1] {
        Segment::Conflict { source, target, .. } => {
            assert_eq!(source, &vec!["two feature\r\n".to_owned()]);
            assert_eq!(target, &vec!["two main\r\n".to_owned()]);
        }
        Segment::Text { .. } => panic!("expected a conflict"),
    }
    save(&f.data, &id, "w.txt", "one\ntwo both\nthree\n", true)
        .await
        .unwrap();
    let written = std::fs::read(worktree_of(&f.data, &id).join("w.txt")).unwrap();
    assert_eq!(written, b"one\r\ntwo both\r\nthree\r\n");
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn handles_a_file_that_one_side_deleted() {
    let f = fixture(
        "delete",
        |dir| {
            put(dir, "gone.txt", &lines(&["a", "b"]));
            put(dir, "other.txt", &lines(&["o"]));
        },
        |dir| std::fs::remove_file(dir.join("gone.txt")).unwrap(),
        |dir| put(dir, "gone.txt", &lines(&["a", "b changed"])),
    );
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    assert_eq!(status.files[0].kind, ConflictKind::DeletedBySource);
    let content = file(&f.data, &id, "gone.txt").await.unwrap();
    assert!(content.source.is_none());
    assert_eq!(content.target.as_deref(), Some("a\nb changed\n"));
    assert!(choose(&f.data, &id, "gone.txt", Side::Both).await.is_err());
    let kept = choose(&f.data, &id, "gone.txt", Side::Target)
        .await
        .unwrap();
    assert_eq!(kept.phase, Phase::ReadyToCommit);
    assert!(worktree_of(&f.data, &id).join("gone.txt").exists());
    let again = prepare(request(&f, Strategy::Merge, true)).await.unwrap();
    assert_eq!(again.resolved, 0);
    let deleted = choose(&f.data, &id, "gone.txt", Side::Source)
        .await
        .unwrap();
    assert_eq!(deleted.resolved, 1);
    assert!(!worktree_of(&f.data, &id).join("gone.txt").exists());
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn offers_only_a_side_for_a_binary_file() {
    let f = fixture(
        "binary",
        |dir| put(dir, "img.bin", &[0, 1, 2, 3]),
        |dir| put(dir, "img.bin", &[0, 9, 9, 9]),
        |dir| put(dir, "img.bin", &[0, 7, 7, 7]),
    );
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    assert!(status.files[0].binary);
    let content = file(&f.data, &id, "img.bin").await.unwrap();
    assert!(content.binary && content.segments.is_empty());
    assert!(choose(&f.data, &id, "img.bin", Side::Both).await.is_err());
    choose(&f.data, &id, "img.bin", Side::Source).await.unwrap();
    assert_eq!(
        std::fs::read(worktree_of(&f.data, &id).join("img.bin")).unwrap(),
        vec![0, 9, 9, 9]
    );
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn reuses_a_session_and_notices_when_the_branches_moved() {
    let f = simple("reuse");
    let first = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = first.session.id.clone();
    choose(&f.data, &id, "a.txt", Side::Source).await.unwrap();
    // A second visit finds the work that was done.
    let second = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    assert_eq!(second.resolved, 1);
    assert!(!second.stale);
    // The target moves on the remote. The session says so.
    let work = f.data.parent().unwrap().join("work");
    git_sync(&work, &["checkout", "main"]);
    put(&work, "c.txt", b"new\n");
    commit_all(&work, "more main");
    git_sync(&work, &["push", "origin", "main"]);
    git_sync(&f.clone, &["fetch", "origin"]);
    assert!(status(&f.data, &id).await.unwrap().stale);
    // Starting again throws the old work away.
    let fresh = prepare(request(&f, Strategy::Merge, true)).await.unwrap();
    assert_eq!((fresh.resolved, fresh.stale), (0, false));
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn a_clean_merge_and_an_up_to_date_branch_have_nothing_to_resolve() {
    let f = fixture(
        "clean",
        |dir| put(dir, "a.txt", &lines(&["1"])),
        |dir| put(dir, "f.txt", &lines(&["feature"])),
        |dir| put(dir, "m.txt", &lines(&["main"])),
    );
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    assert_eq!((status.phase, status.total), (Phase::ReadyToCommit, 0));
    remove(&f.data, &status.session.id).await.unwrap();
}

#[tokio::test]
async fn rebases_commit_by_commit_and_pushes_with_a_lease() {
    let f = simple("rebase");
    let status = prepare(request(&f, Strategy::Rebase, false)).await.unwrap();
    let id = status.session.id.clone();
    assert_eq!(status.phase, Phase::Resolving);
    assert_eq!((status.step, status.steps), (Some(1), Some(1)));
    // The source is stage 3 in a rebase, and the parser swaps the sides to match.
    let content = file(&f.data, &id, "a.txt").await.unwrap();
    assert_eq!(content.source.as_deref(), Some("one\ntwo feature\nthree\n"));
    match &content.segments[1] {
        Segment::Conflict { source, target, .. } => {
            assert_eq!(source, &vec!["two feature\n".to_owned()]);
            assert_eq!(target, &vec!["two main\n".to_owned()]);
        }
        Segment::Text { .. } => panic!("expected a conflict"),
    }
    choose(&f.data, &id, "a.txt", Side::Source).await.unwrap();
    assert_eq!(
        std::fs::read_to_string(worktree_of(&f.data, &id).join("a.txt")).unwrap(),
        "one\ntwo feature\nthree\n"
    );
    let plan = commit_plan(&f.data, &id, "", false).unwrap();
    let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
    let (_, _) = write(&plan.dir, &args, &[]).await.unwrap();
    let done = status_after_commit(&f, &id).await;
    assert_eq!(done.phase, Phase::Committed);
    let push = push_plan(&f.data, &id, false).unwrap();
    assert!(
        push.args
            .iter()
            .any(|arg| arg.starts_with("--force-with-lease=refs/heads/feature:"))
    );
    remove(&f.data, &id).await.unwrap();
}

#[tokio::test]
async fn abort_removes_the_worktree_and_cleanup_removes_strays() {
    let f = simple("abort");
    let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
    let id = status.session.id.clone();
    remove(&f.data, &id).await.unwrap();
    assert!(!worktree_of(&f.data, &id).exists());
    assert!(!git_sync(&f.clone, &["worktree", "list"]).contains("conflicts"));
    assert!(status_error(&f, &id).await);
    // A folder with no notes is removed at start-up.
    std::fs::create_dir_all(root(&f.data).join("9-deadbeef")).unwrap();
    cleanup_stale(&f.data).await;
    assert!(!root(&f.data).join("9-deadbeef").exists());
}

async fn status_error(f: &Fixture, id: &str) -> bool {
    status(&f.data, id).await.is_err()
}

#[tokio::test]
async fn refuses_paths_and_branches_that_could_escape() {
    let f = simple("paths");
    assert!(check_path("../x").is_err());
    assert!(check_path("/etc/passwd").is_err());
    assert!(check_path("a/b.txt").is_ok());
    assert!(check_branch("--upload-pack=x").is_err());
    assert!(check_branch("feat/ok-1").is_ok());
    let mut bad = request(&f, Strategy::Merge, false);
    bad.source = "-x";
    assert!(prepare(bad).await.is_err());
}
