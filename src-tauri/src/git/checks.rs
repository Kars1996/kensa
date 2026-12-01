//! Reading what a git write printed: which kind of failure it was, which hook failed, the steps
//! a hook went through and the file locations its tools reported. These are pure functions on
//! text, so fixtures can test them.

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Why a commit, push or pull did not finish. The UI turns each into words and next steps.
#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum FailureKind {
    /// A local hook (`pre-commit`, `commit-msg`, `pre-push`) exited with an error.
    Hook,
    /// The remote has commits this branch does not.
    Rejected,
    /// The branch has no upstream to push to.
    NoUpstream,
    Auth,
    /// The remote refuses pushes to this branch, for example a protected branch.
    Protected,
    Conflict,
    /// A pull that cannot fast-forward, because both sides have new commits.
    Diverged,
    NothingToCommit,
    /// Git does not know the name and email to put on the commit.
    Identity,
    /// Another git is running, or crashed and left `index.lock` behind.
    Lock,
    Network,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Classified {
    pub kind: FailureKind,
    /// The hook that failed, when it is known: `pre-commit`, `pre-push`, `commit-msg`.
    pub hook: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RunState {
    Running,
    Passed,
    Failed,
}

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StepStatus {
    Running,
    Passed,
    Failed,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckStep {
    pub name: String,
    pub status: StepStatus,
    /// Where the step came from: `husky`, `lint-staged`, `pre-commit` or `script`.
    pub source: String,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckLocation {
    pub path: String,
    pub line: Option<u32>,
    pub column: Option<u32>,
    /// `error` or `warning`.
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Clone, Default, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ParsedChecks {
    pub steps: Vec<CheckStep>,
    pub locations: Vec<CheckLocation>,
    /// A program the hook could not find. This is nearly always a PATH problem.
    pub missing_command: Option<String>,
    pub errors: u32,
    pub warnings: u32,
}

fn re(pattern: &str) -> Regex {
    Regex::new(pattern).expect("a fixed pattern is valid")
}

static ANSI: LazyLock<Regex> = LazyLock::new(|| re(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07"));
static HUSKY: LazyLock<Regex> = LazyLock::new(|| {
    re(r"(?i)husky\s*-\s*([a-z-]+)\s+(?:hook exited|script failed|hook failed|\(|failed)")
});
static PRE_COMMIT_LINE: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(?P<name>.+?)\.{3,}(?P<detail>\(no files to check\))?(?P<status>Passed|Failed|Skipped)$")
});
static PRE_COMMIT_ID: LazyLock<Regex> = LazyLock::new(|| re(r"^- hook id: (\S+)"));
static LINT_STAGED: LazyLock<Regex> =
    LazyLock::new(|| re(r"^\[(STARTED|COMPLETED|FAILED|SKIPPED|TITLE)\]\s*(.*)$"));
static MISSING: LazyLock<Regex> = LazyLock::new(|| {
    re(r"(?:: |^)([\w.@/-]+): (?:command )?not found|'([^']+)' is not recognized as an internal or external command")
});
static NPM_HEADER: LazyLock<Regex> = LazyLock::new(|| re(r"^\S+@\S+\s+\S+"));
static ESLINT_ROW: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^\s+(\d+):(\d+)\s+(error|warning)\s+(.*?)(?:\s{2,}(\S+))?\s*$")
});
static PATH_ONLY: LazyLock<Regex> = LazyLock::new(|| re(r"^(?:[A-Za-z]:)?[^\s:()\[\]]*[\\/]?[^\s:()\[\]]+\.[A-Za-z0-9]+$"));
static TSC: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(?P<path>.+?)\((?P<l>\d+),(?P<c>\d+)\): (?P<sev>error|warning) (?P<msg>.*)$")
});
static TSC_PRETTY: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(?P<path>(?:[A-Za-z]:)?[^\s:]+):(?P<l>\d+):(?P<c>\d+) - (?P<sev>error|warning) (?P<msg>.*)$")
});
static BRACKET: LazyLock<Regex> = LazyLock::new(|| {
    re(r"[\[,]-?\[?(?P<path>(?:[A-Za-z]:)?[^\]\s\[]+\.[A-Za-z0-9]+):(?P<l>\d+):(?P<c>\d+)\]")
});
static CARGO_ARROW: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^\s*--> (?P<path>.+?):(?P<l>\d+):(?P<c>\d+)\s*$")
});
static CARGO_HEADER: LazyLock<Regex> =
    LazyLock::new(|| re(r"^(?P<sev>error|warning)(?:\[[A-Z0-9]+\])?: (?P<msg>.+)$"));
static GENERIC: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(?P<path>(?:[A-Za-z]:)?[^\s:()\[\]]+\.[A-Za-z0-9]+):(?P<l>\d+)(?::(?P<c>\d+))?:?\s+(?P<msg>\S.*)$")
});
static PYTEST_FAILED: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^FAILED (?P<path>[^\s:]+\.py)::(?P<test>\S+)(?: - (?P<msg>.*))?$")
});
static PRETTIER_WARN: LazyLock<Regex> =
    LazyLock::new(|| re(r"^\[(?:warn|error)\] (?P<path>\S+\.[A-Za-z0-9]+)$"));
static COMMIT_SUMMARY: LazyLock<Regex> =
    LazyLock::new(|| re(r"^\[[^\]]+ [0-9a-f]{7,40}\] "));
static COMMIT_STAT: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^ \d+ files? changed|^ (?:create|delete) mode |^ (?:rename|copy) |^ mode change |^ \S.* \| +\d+")
});

pub fn strip_ansi(text: &str) -> String {
    ANSI.replace_all(text, "").into_owned()
}

/// Work out why a git write failed. `hooks` names the hooks the repo has for this operation, so a
/// failure with no clear message can still be put on the hook that was most likely to cause it.
pub fn classify(op: &str, output: &str, hooks: &[String]) -> Classified {
    let clean = strip_ansi(output);
    let low = clean.to_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|needle| low.contains(needle));
    let kind = |kind: FailureKind| Classified { kind, hook: None };

    if has(&["index.lock': file exists", "index.lock': exists", "unable to create '"])
        && low.contains("index.lock")
    {
        return kind(FailureKind::Lock);
    }
    if has(&["nothing to commit", "no changes added to commit", "nothing added to commit"]) {
        return kind(FailureKind::NothingToCommit);
    }
    if has(&[
        "please tell me who you are",
        "author identity unknown",
        "unable to auto-detect email address",
        "empty ident name",
    ]) {
        return kind(FailureKind::Identity);
    }
    if has(&[
        "protected branch",
        "gh006",
        "gh013",
        "tf402455",
        "not allowed to push code to protected",
        "pre-receive hook declined",
        "update hook declined",
        "push declined due to repository rule",
    ]) {
        return kind(FailureKind::Protected);
    }
    if let Some(hook) = hook_name(&clean) {
        return Classified { kind: FailureKind::Hook, hook: Some(hook) };
    }
    if has(&[
        "authentication failed",
        "could not read username",
        "could not read password",
        "permission denied (publickey",
        "terminal prompts disabled",
        "invalid username or password",
        "returned error: 401",
        "returned error: 403",
        "access denied",
        "repository not found",
    ]) {
        return kind(FailureKind::Auth);
    }
    if has(&[
        "has no upstream branch",
        "no upstream configured",
        "upstream branch of your current branch does not match",
        "no tracking information",
    ]) {
        return kind(FailureKind::NoUpstream);
    }
    if has(&[
        "non-fast-forward",
        "fetch first",
        "tip of your current branch is behind",
        "updates were rejected",
    ]) || (low.contains("[rejected]") && op == "push")
    {
        return kind(FailureKind::Rejected);
    }
    if has(&[
        "not possible to fast-forward",
        "divergent branches",
        "need to specify how to reconcile",
    ]) {
        return kind(FailureKind::Diverged);
    }
    if has(&["conflict (", "automatic merge failed", "could not apply", "fix conflicts"]) {
        return kind(FailureKind::Conflict);
    }
    if has(&[
        "could not resolve host",
        "connection timed out",
        "connection refused",
        "failed to connect",
        "network is unreachable",
        "unable to access",
        "connection reset",
        "ssl certificate problem",
    ]) {
        return kind(FailureKind::Network);
    }
    // No clear message. A commit that fails with a hook in place was most likely stopped by it.
    // A push that printed no ref status and no remote message was most likely stopped by pre-push.
    let named = |name: &str| hooks.iter().find(|hook| hook.as_str() == name).cloned();
    match op {
        "commit" => {
            let found = named("pre-commit").or_else(|| named("commit-msg")).or_else(|| named("prepare-commit-msg"));
            if let Some(hook) = found {
                return Classified { kind: FailureKind::Hook, hook: Some(hook) };
            }
        }
        "push" => {
            if !clean.contains("! [")
                && !low.contains("remote:")
                && !low.contains("fatal:")
                && let Some(hook) = named("pre-push")
            {
                return Classified { kind: FailureKind::Hook, hook: Some(hook) };
            }
        }
        _ => {}
    }
    kind(FailureKind::Other)
}

/// The hook a message names, from husky, the pre-commit framework, lint-staged or git itself.
fn hook_name(clean: &str) -> Option<String> {
    if let Some(found) = HUSKY.captures(clean) {
        return Some(found[1].to_lowercase());
    }
    if let Some(found) = re(r"(?i)error: cannot spawn (?:\S*/)?([a-z-]+): ").captures(clean) {
        return Some(found[1].to_lowercase());
    }
    let lines: Vec<&str> = clean.lines().map(str::trim_end).collect();
    if lines.iter().any(|line| PRE_COMMIT_LINE.captures(line).is_some_and(|found| &found["status"] == "Failed")) {
        return Some("pre-commit".to_owned());
    }
    if lines.iter().any(|line| line.starts_with("[FAILED]")) {
        return Some("pre-commit".to_owned());
    }
    None
}

#[derive(Default)]
struct Steps {
    list: Vec<CheckStep>,
}

impl Steps {
    fn set(&mut self, source: &str, name: &str, status: StepStatus, detail: Option<String>) {
        if let Some(step) = self.list.iter_mut().find(|step| step.source == source && step.name == name) {
            step.status = status;
            if detail.is_some() {
                step.detail = detail;
            }
        } else {
            self.list.push(CheckStep {
                name: name.to_owned(),
                status,
                source: source.to_owned(),
                detail,
            });
        }
    }
}

fn severity_of(text: &str) -> String {
    let low = text.to_lowercase();
    if low.starts_with("warning") || low.starts_with("warn") || low.contains(" warning ") {
        "warning".to_owned()
    } else {
        "error".to_owned()
    }
}

/// Split a git commit's output into what the hooks printed after the commit was made. Those are
/// the `post-commit` hooks. A failed commit has none.
pub fn post_commit_output(output: &str) -> String {
    let lines: Vec<&str> = output.lines().collect();
    let Some(summary) = lines.iter().position(|line| COMMIT_SUMMARY.is_match(&strip_ansi(line))) else {
        return String::new();
    };
    let mut index = summary + 1;
    while index < lines.len() && COMMIT_STAT.is_match(&strip_ansi(lines[index])) {
        index += 1;
    }
    lines[index..].join("\n").trim().to_owned()
}

/// Read hook output into steps and file locations. `state` says how to close steps that never
/// printed an end: while running the last one is still running, after a failure it is the one that failed.
pub fn parse(output: &str, state: RunState) -> ParsedChecks {
    let mut steps = Steps::default();
    let mut found: Vec<CheckLocation> = Vec::new();
    let mut file: Option<String> = None;
    let mut header: Option<(String, String)> = None;
    let mut missing = None;

    for raw in output.lines() {
        let clean = strip_ansi(raw);
        let line = clean.trim_end();
        if line.trim().is_empty() {
            file = None;
            continue;
        }

        if missing.is_none()
            && let Some(found) = MISSING.captures(line)
        {
            missing = found.get(1).or_else(|| found.get(2)).map(|m| m.as_str().to_owned());
        }

        // Steps.
        if let Some(found) = LINT_STAGED.captures(line) {
            let tag = &found[1];
            let mut name = found[2].trim().to_owned();
            let mut status = match tag {
                "COMPLETED" => StepStatus::Passed,
                "FAILED" => StepStatus::Failed,
                "SKIPPED" => StepStatus::Skipped,
                _ => StepStatus::Running,
            };
            for suffix in [" [FAILED]", " [COMPLETED]", " [SKIPPED]"] {
                if let Some(stripped) = name.strip_suffix(suffix) {
                    status = match suffix {
                        " [FAILED]" => StepStatus::Failed,
                        " [SKIPPED]" => StepStatus::Skipped,
                        _ => StepStatus::Passed,
                    };
                    name = stripped.to_owned();
                }
            }
            if tag != "TITLE" && !name.is_empty() {
                if let Some((base, code)) = name.split_once(" exited with code ") {
                    steps.set("lint-staged", base, StepStatus::Failed, Some(format!("exit code {}", code.trim())));
                } else {
                    steps.set("lint-staged", &name, status, None);
                }
            }
        } else if let Some(found) = PRE_COMMIT_LINE.captures(line) {
            let status = match &found["status"] {
                "Passed" => StepStatus::Passed,
                "Failed" => StepStatus::Failed,
                _ => StepStatus::Skipped,
            };
            let detail = found.name("detail").map(|_| "no files to check".to_owned());
            steps.set("pre-commit", found["name"].trim(), status, detail);
        } else if let Some(found) = HUSKY.captures(line) {
            steps.set("husky", &format!("husky {}", found[1].to_lowercase()), StepStatus::Failed, Some(line.trim().to_owned()));
        } else if let Some(rest) = line.strip_prefix("> ") {
            if !NPM_HEADER.is_match(rest) {
                steps.set("script", rest.trim(), StepStatus::Running, None);
            }
        } else if let Some(rest) = line.strip_prefix("$ ") {
            steps.set("script", rest.trim(), StepStatus::Running, None);
        } else if line.starts_with("→ No staged files match") || line.starts_with("-> No staged files match") {
            steps.set("lint-staged", "lint-staged", StepStatus::Skipped, Some("no staged files match a task".to_owned()));
        } else if let Some(found) = PRE_COMMIT_ID.captures(line) {
            // The hook id says which pre-commit hook the lines above belong to.
            let id = found[1].to_owned();
            if let Some(step) = steps.list.iter_mut().rev().find(|step| step.source == "pre-commit" && step.status == StepStatus::Failed) {
                step.detail = Some(format!("hook id: {id}"));
            }
        }

        // Locations.
        let mut push = |path: &str, l: Option<&str>, c: Option<&str>, severity: String, message: &str| {
            found.push(CheckLocation {
                path: path.trim().replace('\\', "/"),
                line: l.and_then(|value| value.parse().ok()),
                column: c.and_then(|value| value.parse().ok()),
                severity,
                message: message.trim().to_owned(),
            });
        };
        if let Some(row) = ESLINT_ROW.captures(line)
            && let Some(path) = &file
        {
            let rule = row.get(5).map_or(String::new(), |rule| format!(" ({})", rule.as_str()));
            push(path, Some(&row[1]), Some(&row[2]), row[3].to_owned(), &format!("{}{rule}", &row[4]));
            continue;
        }
        if let Some(row) = TSC.captures(line).or_else(|| TSC_PRETTY.captures(line)) {
            push(&row["path"], Some(&row["l"]), Some(&row["c"]), row["sev"].to_owned(), &row["msg"]);
            continue;
        }
        if let Some(row) = CARGO_ARROW.captures(line) {
            let (severity, message) = header.clone().unwrap_or_else(|| ("error".to_owned(), String::new()));
            push(&row["path"], Some(&row["l"]), Some(&row["c"]), severity, &message);
            continue;
        }
        if let Some(row) = CARGO_HEADER.captures(line) {
            header = Some((row["sev"].to_owned(), row["msg"].to_owned()));
            continue;
        }
        if let Some(row) = BRACKET.captures(line) {
            let message = header.as_ref().map_or("", |(_, message)| message.as_str()).to_owned();
            let severity = header.as_ref().map_or_else(|| "error".to_owned(), |(severity, _)| severity.clone());
            push(&row["path"], Some(&row["l"]), Some(&row["c"]), severity, &message);
            continue;
        }
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed
            .strip_prefix("x ")
            .or_else(|| trimmed.strip_prefix("× "))
            .or_else(|| trimmed.strip_prefix("! "))
            .or_else(|| trimmed.strip_prefix("⚠ "))
        {
            let severity = if trimmed.starts_with("x ") || trimmed.starts_with('×') { "error" } else { "warning" };
            header = Some((severity.to_owned(), rest.to_owned()));
        }
        if let Some(row) = PYTEST_FAILED.captures(line) {
            let message = row.name("msg").map_or(row["test"].to_owned(), |msg| format!("{}: {}", &row["test"], msg.as_str()));
            push(&row["path"], None, None, "error".to_owned(), &message);
            continue;
        }
        if let Some(row) = PRETTIER_WARN.captures(line) {
            push(&row["path"], None, None, "warning".to_owned(), "Not formatted. Run the formatter on this file.");
            continue;
        }
        if let Some(row) = GENERIC.captures(line)
            && !row["path"].contains("//")
        {
            let message = row["msg"].to_owned();
            push(&row["path"], Some(&row["l"]), row.name("c").map(|c| c.as_str()), severity_of(&message), &message);
            continue;
        }
        if ESLINT_ROW.is_match(line) {
            continue;
        }
        if PATH_ONLY.is_match(line.trim()) && !line.starts_with(' ') {
            file = Some(line.trim().to_owned());
        }
    }

    // The same problem can print twice, for example from a hook that runs the tool twice.
    let mut seen = std::collections::HashSet::new();
    found.retain(|location| seen.insert((location.path.clone(), location.line, location.column, location.message.clone())));
    found.truncate(200);

    let mut list = steps.list;
    let last_open = list.iter().rposition(|step| step.status == StepStatus::Running);
    for (index, step) in list.iter_mut().enumerate() {
        if step.status == StepStatus::Running {
            let is_last = Some(index) == last_open;
            step.status = match (state, is_last) {
                (RunState::Running, true) => StepStatus::Running,
                (RunState::Failed, true) => StepStatus::Failed,
                _ => StepStatus::Passed,
            };
        }
    }
    // A failed run with a failed pre-commit hook line that no step names still wants one step.
    let errors = u32::try_from(found.iter().filter(|location| location.severity == "error").count()).unwrap_or(u32::MAX);
    let warnings = u32::try_from(found.len()).unwrap_or(u32::MAX).saturating_sub(errors);
    ParsedChecks { steps: list, locations: found, missing_command: missing, errors, warnings }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LINT_STAGED_FAIL: &str = "\u{1b}[34m[STARTED]\u{1b}[39m Preparing lint-staged...
[COMPLETED] Preparing lint-staged...
[STARTED] Running tasks for staged files...
[STARTED] package.json — 2 files
[STARTED] *.{ts,tsx} — 2 files
[STARTED] eslint --fix
[FAILED] eslint --fix [FAILED]
[FAILED] eslint --fix [FAILED]
[SKIPPED] Running tasks for staged files... [SKIPPED]
[STARTED] Reverting to original state because of errors...
[COMPLETED] Reverting to original state because of errors...

✖ eslint --fix:

/work/web/src/api/client.ts
  12:7   error  'token' is assigned a value but never used  @typescript-eslint/no-unused-vars
  40:15  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

/work/web/src/ui/button.tsx
  3:1  error  Unable to resolve path to module './missing'  import/no-unresolved

✖ 3 problems (2 errors, 1 warning)

husky - pre-commit script failed (code 1)
";

    #[test]
    fn lint_staged_failure_has_steps_and_locations() {
        let parsed = parse(LINT_STAGED_FAIL, RunState::Failed);
        let failed: Vec<_> = parsed.steps.iter().filter(|step| step.status == StepStatus::Failed).collect();
        assert!(failed.iter().any(|step| step.name == "eslint --fix"));
        assert!(failed.iter().any(|step| step.source == "husky"));
        assert!(parsed.steps.iter().any(|step| step.name == "Preparing lint-staged..." && step.status == StepStatus::Passed));
        assert_eq!(parsed.locations.len(), 3);
        assert_eq!(parsed.locations[0].path, "/work/web/src/api/client.ts");
        assert_eq!(parsed.locations[0].line, Some(12));
        assert_eq!(parsed.locations[0].column, Some(7));
        assert_eq!(parsed.locations[1].severity, "warning");
        assert_eq!(parsed.locations[2].path, "/work/web/src/ui/button.tsx");
        assert_eq!((parsed.errors, parsed.warnings), (2, 1));
    }

    #[test]
    fn classifies_husky_hook_failure() {
        let found = classify("commit", LINT_STAGED_FAIL, &[]);
        assert_eq!(found, Classified { kind: FailureKind::Hook, hook: Some("pre-commit".to_owned()) });
    }

    const TSC_FAIL: &str = "
> web@1.0.0 typecheck /work/web
> tsc --noEmit

src/lib/ipc.ts(21,5): error TS2322: Type 'string' is not assignable to type 'number'.
src/routes/a.tsx:8:3 - error TS2304: Cannot find name 'foo'.
husky - pre-commit hook exited with code 2 (error)
";

    #[test]
    fn tsc_locations_in_both_styles() {
        let parsed = parse(TSC_FAIL, RunState::Failed);
        assert_eq!(parsed.locations.len(), 2);
        assert_eq!(parsed.locations[0].line, Some(21));
        assert_eq!(parsed.locations[1].path, "src/routes/a.tsx");
        assert!(parsed.steps.iter().any(|step| step.name == "tsc --noEmit" && step.status == StepStatus::Failed));
        assert_eq!(classify("commit", TSC_FAIL, &[]).hook.as_deref(), Some("pre-commit"));
    }

    const PRE_COMMIT_FRAMEWORK: &str = "trim trailing whitespace.................................................Passed
check yaml...........................................(no files to check)Skipped
ruff.....................................................................Failed
- hook id: ruff
- exit code: 1

src/app/models.py:44:80: E501 Line too long (91 > 88 characters)
src/app/models.py:51:1: F401 'os' imported but unused
";

    #[test]
    fn pre_commit_framework_lines() {
        let parsed = parse(PRE_COMMIT_FRAMEWORK, RunState::Failed);
        assert_eq!(parsed.steps.len(), 3);
        assert_eq!(parsed.steps[1].status, StepStatus::Skipped);
        assert_eq!(parsed.steps[2].status, StepStatus::Failed);
        assert_eq!(parsed.steps[2].detail.as_deref(), Some("hook id: ruff"));
        assert_eq!(parsed.locations.len(), 2);
        assert_eq!(parsed.locations[0].column, Some(80));
        assert_eq!(classify("commit", PRE_COMMIT_FRAMEWORK, &[]).kind, FailureKind::Hook);
    }

    #[test]
    fn cargo_and_clippy_locations() {
        let text = "error[E0308]: mismatched types\n  --> src/main.rs:12:5\n   |\n12 |     let x: u32 = \"a\";\n\nwarning: unused variable: `y`\n --> src/lib.rs:3:9\n";
        let parsed = parse(text, RunState::Failed);
        assert_eq!(parsed.locations.len(), 2);
        assert_eq!(parsed.locations[0].message, "mismatched types");
        assert_eq!(parsed.locations[0].severity, "error");
        assert_eq!(parsed.locations[1].severity, "warning");
        assert_eq!(parsed.locations[1].path, "src/lib.rs");
    }

    #[test]
    fn go_vet_pytest_prettier_oxlint() {
        let text = "./main.go:14:2: undefined: foo\nFAILED tests/test_a.py::test_x - assert 1 == 2\n[warn] src/a.ts\n  x eslint(no-unused-vars): 'a' is declared but never used\n   ,-[src/b.ts:4:7]\n";
        let parsed = parse(text, RunState::Failed);
        let paths: Vec<_> = parsed.locations.iter().map(|location| location.path.as_str()).collect();
        assert_eq!(paths, ["./main.go", "tests/test_a.py", "src/a.ts", "src/b.ts"]);
        assert_eq!(parsed.locations[3].line, Some(4));
        assert!(parsed.locations[3].message.contains("no-unused-vars"));
    }

    #[test]
    fn urls_are_not_locations() {
        let parsed = parse("see https://example.com:8080/page.html:12 for help\n", RunState::Failed);
        assert!(parsed.locations.is_empty());
    }

    #[test]
    fn running_state_keeps_last_step_open() {
        let parsed = parse("[STARTED] Preparing lint-staged...\n[COMPLETED] Preparing lint-staged...\n[STARTED] eslint --fix\n", RunState::Running);
        assert_eq!(parsed.steps[0].status, StepStatus::Passed);
        assert_eq!(parsed.steps[1].status, StepStatus::Running);
    }

    #[test]
    fn finds_a_missing_command() {
        let parsed = parse(".husky/pre-commit: line 4: pnpm: command not found\nhusky - pre-commit script failed (code 127)\n", RunState::Failed);
        assert_eq!(parsed.missing_command.as_deref(), Some("pnpm"));
    }

    #[test]
    fn push_failures_are_typed() {
        let rejected = " ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs to 'origin'\nhint: Updates were rejected because the remote contains work";
        assert_eq!(classify("push", rejected, &[]).kind, FailureKind::Rejected);
        let upstream = "fatal: The current branch feat/x has no upstream branch.\nTo push the current branch and set the remote as upstream, use";
        assert_eq!(classify("push", upstream, &[]).kind, FailureKind::NoUpstream);
        let auth = "remote: Invalid username or password.\nfatal: Authentication failed for 'https://github.com/a/b.git/'";
        assert_eq!(classify("push", auth, &[]).kind, FailureKind::Auth);
        let protected = "remote: error: GH006: Protected branch update failed for refs/heads/main.\n ! [remote rejected] main -> main (protected branch hook declined)";
        assert_eq!(classify("push", protected, &[]).kind, FailureKind::Protected);
        let hook = "> web@1 test\n> vitest run\n FAIL  src/a.test.ts\nerror: failed to push some refs to 'origin'";
        let found = classify("push", hook, &["pre-push".to_owned()]);
        assert_eq!(found, Classified { kind: FailureKind::Hook, hook: Some("pre-push".to_owned()) });
        assert_eq!(classify("push", hook, &[]).kind, FailureKind::Other);
    }

    #[test]
    fn commit_and_pull_failures_are_typed() {
        assert_eq!(classify("commit", "On branch main\nnothing to commit, working tree clean", &[]).kind, FailureKind::NothingToCommit);
        assert_eq!(classify("commit", "Author identity unknown\n*** Please tell me who you are.", &[]).kind, FailureKind::Identity);
        assert_eq!(classify("commit", "fatal: Unable to create '/r/.git/index.lock': File exists.", &[]).kind, FailureKind::Lock);
        assert_eq!(classify("pull", "fatal: Not possible to fast-forward, aborting.", &[]).kind, FailureKind::Diverged);
        assert_eq!(classify("pull", "CONFLICT (content): Merge conflict in a.txt", &[]).kind, FailureKind::Conflict);
        assert_eq!(classify("push", "fatal: unable to access 'https://x/': Could not resolve host: x", &[]).kind, FailureKind::Network);
    }

    #[test]
    fn splits_post_commit_output() {
        let text = "[main 1a2b3c4] fix a\n 2 files changed, 3 insertions(+)\n create mode 100644 b.txt\npost-commit: notified build server\n";
        assert_eq!(post_commit_output(text), "post-commit: notified build server");
        assert_eq!(post_commit_output("[main 1a2b3c4] fix a\n 1 file changed, 1 insertion(+)\n"), "");
        assert_eq!(post_commit_output("hook failed\n"), "");
    }
}
