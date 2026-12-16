//! Helpers for tests that run a real git in a scratch folder.

use std::path::{Path, PathBuf};

/// Run git in `dir` as a fixed author, with `config` as extra `-c` settings. Returns stdout as is.
pub fn run_with(dir: &Path, config: &[&str], args: &[&str]) -> String {
    let mut command = std::process::Command::new("git");
    command.arg("-C").arg(dir).args([
        "-c",
        "user.name=Ada",
        "-c",
        "user.email=ada@t",
        "-c",
        "commit.gpgsign=false",
    ]);
    for setting in config {
        command.args(["-c", setting]);
    }
    let out = command.args(args).output().unwrap();
    assert!(
        out.status.success(),
        "{args:?}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).into_owned()
}

/// Run git in `dir` and return its trimmed stdout.
pub fn run(dir: &Path, args: &[&str]) -> String {
    run_with(dir, &[], args).trim().to_owned()
}

/// Write a file, commit it, and return the new commit.
pub fn commit_file(dir: &Path, name: &str, text: &str) -> String {
    std::fs::write(dir.join(name), text).unwrap();
    run(dir, &["add", "."]);
    run(dir, &["commit", "-q", "-m", &format!("change {name}")]);
    run(dir, &["rev-parse", "HEAD"])
}

/// A new empty repo on `main` in the temp folder. `name` must differ between tests, since tests of
/// one run share the process id.
pub fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("kensa-test-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    run(&dir, &["init", "-q", "-b", "main"]);
    dir
}
