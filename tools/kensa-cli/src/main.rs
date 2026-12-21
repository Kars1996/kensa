//! `kensa`: open, check and merge stacks of pull requests with the GitHub token the Kensa desktop
//! app already keeps in the system keychain. Nothing is merged without `--yes`.

mod api;
mod auth;
mod gitops;
mod stack;

use std::time::Duration;

use api::Api;
use gitops::Git;
use serde_json::{Value, json};
use stack::{Pr, chains, merge_title, parse_remote, pr_from_json};

const HELP: &str = "kensa: stacked pull requests with the token Kensa already keeps

  kensa whoami                       Show the GitHub account and repository in use
  kensa stack status                 Show your open stacks, their checks and conflicts
  kensa stack open <branch>...       Open a pull request for each branch, each on the one before
  kensa stack merge                  Show what merging the stack would do
  kensa stack merge --yes            Merge it from the bottom, restacking the rest after each merge
  kensa pr title <number> <title>    Change the title of a pull request
  kensa pr body <number> <file>      Replace the description of a pull request with a file
  kensa stack restack <branch> --from <ref>  Move a branch onto the default branch, replaying the commits after <ref>
  kensa pr show <number>             Show a pull request's state, branches and mergeability

Options
  --repo owner/name   Use another repository than the one in this folder
  --base <branch>     For open: the branch the first pull request goes into (default: the repo's default)
  --from <branch>     For merge: start at the pull request with this head branch
  --method <m>        For merge: squash (default), merge or rebase
  --rebase-bottom-from <ref>  For merge: also move the bottom pull request onto the default branch,
                      replaying only the commits after <ref> (for a bottom branch that conflicts)
  --bottom-original-head <sha>  For merge: the head the bottom pull request had when the one above it was
                      built, if it was rewritten since
  --ignore-checks     For merge: do not stop on failing checks
  --wait <seconds>    For merge: how long to wait for running checks (default 600)
  --keep-branches     For merge: do not delete merged branches
  --all               For status: include pull requests by other people

A merged pull request is titled type(#number): description, from its title or first commit.";

#[derive(Default)]
struct Opts {
    repo: Option<String>,
    base: Option<String>,
    from: Option<String>,
    method: Option<String>,
    rebase_bottom_from: Option<String>,
    bottom_original_head: Option<String>,
    wait: Option<u64>,
    yes: bool,
    ignore_checks: bool,
    keep_branches: bool,
    all: bool,
    positional: Vec<String>,
}

fn parse(args: &[String]) -> Result<Opts, String> {
    let mut opts = Opts::default();
    let mut index = 0;
    let value = |index: &mut usize, name: &str| -> Result<String, String> {
        *index += 1;
        args.get(*index).cloned().ok_or(format!("{name} needs a value."))
    };
    while index < args.len() {
        match args[index].as_str() {
            "--repo" => opts.repo = Some(value(&mut index, "--repo")?),
            "--base" => opts.base = Some(value(&mut index, "--base")?),
            "--from" => opts.from = Some(value(&mut index, "--from")?),
            "--method" => opts.method = Some(value(&mut index, "--method")?),
            "--bottom-original-head" => opts.bottom_original_head = Some(value(&mut index, "--bottom-original-head")?),
            "--rebase-bottom-from" => opts.rebase_bottom_from = Some(value(&mut index, "--rebase-bottom-from")?),
            "--wait" => {
                opts.wait = Some(value(&mut index, "--wait")?.parse().map_err(|_| "--wait takes a number of seconds.")?)
            }
            "--yes" => opts.yes = true,
            "--ignore-checks" => opts.ignore_checks = true,
            "--keep-branches" => opts.keep_branches = true,
            "--all" => opts.all = true,
            flag if flag.starts_with("--") => return Err(format!("Unknown option {flag}.")),
            other => opts.positional.push(other.to_owned()),
        }
        index += 1;
    }
    Ok(opts)
}

struct Context {
    api: Api,
    username: String,
    default_branch: String,
    root: std::path::PathBuf,
}

async fn context(opts: &Opts) -> Result<Context, String> {
    let account = auth::github_account().await?;
    let root = gitops::repo_root(&std::env::current_dir().map_err(|e| e.to_string())?)?;
    let (owner, name) = match &opts.repo {
        Some(text) => text
            .split_once('/')
            .map(|(o, n)| (o.to_owned(), n.to_owned()))
            .ok_or("--repo is written owner/name.")?,
        None => parse_remote(&gitops::origin_url(&root)?)
            .ok_or("This folder's origin is not a GitHub repository. Use --repo owner/name.")?,
    };
    let api = Api::new(account.token, owner, name)?;
    let repo = api.get("").await?;
    let default_branch = repo.get("default_branch").and_then(Value::as_str).unwrap_or("main").to_owned();
    Ok(Context { api, username: account.username, default_branch, root })
}

async fn open_prs(context: &Context, all: bool) -> Result<Vec<Pr>, String> {
    let items = context.api.list("/pulls?state=open").await?;
    Ok(items
        .iter()
        .filter_map(pr_from_json)
        .filter(|pr| all || pr.author.eq_ignore_ascii_case(&context.username))
        .collect())
}

#[derive(Default)]
struct Checks {
    failed: Vec<String>,
    pending: Vec<String>,
    passed: usize,
}

async fn checks(api: &Api, sha: &str) -> Result<Checks, String> {
    let mut found = Checks::default();
    let runs = api.get(&format!("/commits/{sha}/check-runs?per_page=100")).await?;
    for run in runs.get("check_runs").and_then(Value::as_array).cloned().unwrap_or_default() {
        let name = run.get("name").and_then(Value::as_str).unwrap_or("check").to_owned();
        if run.get("status").and_then(Value::as_str) != Some("completed") {
            found.pending.push(name);
            continue;
        }
        match run.get("conclusion").and_then(Value::as_str) {
            Some("success" | "neutral" | "skipped") => found.passed += 1,
            _ => found.failed.push(name),
        }
    }
    let combined = api.get(&format!("/commits/{sha}/status")).await?;
    for status in combined.get("statuses").and_then(Value::as_array).cloned().unwrap_or_default() {
        let name = status.get("context").and_then(Value::as_str).unwrap_or("status").to_owned();
        match status.get("state").and_then(Value::as_str) {
            Some("success") => found.passed += 1,
            Some("pending") => found.pending.push(name),
            _ => found.failed.push(name),
        }
    }
    Ok(found)
}

fn describe(checks: &Checks) -> String {
    if !checks.failed.is_empty() {
        format!("failing ({})", checks.failed.join(", "))
    } else if !checks.pending.is_empty() {
        format!("running ({})", checks.pending.join(", "))
    } else if checks.passed == 0 {
        "none".to_owned()
    } else {
        format!("passing ({})", checks.passed)
    }
}

async fn whoami(opts: &Opts) -> Result<(), String> {
    let context = context(opts).await?;
    let me = context.api.get("/user").await?;
    println!("GitHub account  {}", me.get("login").and_then(Value::as_str).unwrap_or("?"));
    println!("Repository      {}/{}", context.api.owner, context.api.repo);
    println!("Default branch  {}", context.default_branch);
    println!("Token           the one saved in Kensa");
    Ok(())
}

async fn status(opts: &Opts) -> Result<(), String> {
    let context = context(opts).await?;
    let prs = open_prs(&context, opts.all).await?;
    let stacks = chains(&prs);
    if stacks.is_empty() {
        println!("No open pull requests.");
        return Ok(());
    }
    for (index, stack) in stacks.iter().enumerate() {
        println!("Stack {} (into {})", index + 1, stack[0].base);
        for pr in stack {
            let live = context.api.get(&format!("/pulls/{}", pr.number)).await?;
            let state = match live.get("mergeable").and_then(Value::as_bool) {
                Some(false) => "conflicts",
                Some(true) => "mergeable",
                None => "checking mergeability",
            };
            let summary = describe(&checks(&context.api, &pr.head_sha).await?);
            println!("  #{:<4} {}  ->  {}\n        checks: {summary} | {state}{}", pr.number, pr.head, pr.base, if pr.draft { " | draft" } else { "" });
        }
    }
    Ok(())
}

async fn open(opts: &Opts) -> Result<(), String> {
    if opts.positional.is_empty() {
        return Err("Name the branches, bottom first: kensa stack open feat/a feat/b".to_owned());
    }
    let context = context(opts).await?;
    let existing = open_prs(&context, true).await?;
    let mut previous = opts.base.clone().unwrap_or_else(|| context.default_branch.clone());
    for branch in &opts.positional {
        if let Some(pr) = existing.iter().find(|pr| &pr.head == branch) {
            println!("#{} already open for {branch}: {}", pr.number, pr.url);
            previous = branch.clone();
            continue;
        }
        let compare = context.api.get(&format!("/compare/{previous}...{branch}")).await?;
        let subjects: Vec<String> = compare
            .get("commits")
            .and_then(Value::as_array)
            .map(|commits| {
                commits
                    .iter()
                    .filter_map(|c| c.pointer("/commit/message").and_then(Value::as_str))
                    .map(|message| message.lines().next().unwrap_or("").to_owned())
                    .collect()
            })
            .unwrap_or_default();
        let Some(title) = subjects.first().cloned() else {
            println!("{branch} has nothing on top of {previous}, so no pull request was opened.");
            continue;
        };
        let body = subjects.iter().map(|s| format!("- {s}")).collect::<Vec<_>>().join("\n");
        let created = context
            .api
            .post("/pulls", json!({ "title": title, "head": branch, "base": previous, "body": body }))
            .await?;
        println!(
            "#{} {branch} into {previous}: {}",
            created.get("number").and_then(Value::as_u64).unwrap_or(0),
            created.get("html_url").and_then(Value::as_str).unwrap_or("")
        );
        previous = branch.clone();
    }
    Ok(())
}

async fn retitle(opts: &Opts) -> Result<(), String> {
    let [number, title] = opts.positional.as_slice() else {
        return Err("Usage: kensa pr title <number> <title>".to_owned());
    };
    let number: u64 = number.parse().map_err(|_| "The number must be a pull request number.")?;
    let context = context(opts).await?;
    context.api.patch(&format!("/pulls/{number}"), json!({ "title": title })).await?;
    println!("#{number} is now titled: {title}");
    Ok(())
}

async fn rebody(opts: &Opts) -> Result<(), String> {
    let [number, file] = opts.positional.as_slice() else {
        return Err("Usage: kensa pr body <number> <file>".to_owned());
    };
    let number: u64 = number.parse().map_err(|_| "The number must be a pull request number.")?;
    let body = std::fs::read_to_string(file).map_err(|error| format!("Could not read {file}: {error}"))?;
    let context = context(opts).await?;
    context.api.patch(&format!("/pulls/{number}"), json!({ "body": body })).await?;
    println!("#{number} has the text of {file} as its description");
    Ok(())
}

async fn show(opts: &Opts) -> Result<(), String> {
    let number: u64 = opts.positional.first().and_then(|n| n.parse().ok()).ok_or("Usage: kensa pr show <number>")?;
    let context = context(opts).await?;
    let pr = context.api.get(&format!("/pulls/{number}")).await?;
    let text = |pointer: &str| pr.pointer(pointer).map(|v| v.to_string().trim_matches('"').to_owned()).unwrap_or_default();
    println!("#{number} {}", text("/title"));
    println!("state {} | merged {} | head {} -> base {}", text("/state"), text("/merged"), text("/head/ref"), text("/base/ref"));
    println!("mergeable {} | state {} | commits {} | changed files {}", text("/mergeable"), text("/mergeable_state"), text("/commits"), text("/changed_files"));
    Ok(())
}

async fn restack(opts: &Opts) -> Result<(), String> {
    let [branch] = opts.positional.as_slice() else {
        return Err("Usage: kensa stack restack <branch> --from <ref>".to_owned());
    };
    let from = opts.from.as_deref().ok_or("--from <ref> says which commits to leave behind.")?;
    let context = context(opts).await?;
    let git = Git::new(&context.root, Some(context.api.git_auth_header()));
    let https = format!("https://github.com/{}/{}.git", context.api.owner, context.api.repo);
    gitops::fetch(&git, &https)?;
    let old_head = git.run(&["rev-parse", &format!("origin/{branch}")])?;
    let old_base = git.run(&["rev-parse", from])?;
    let new_head = gitops::restack(&git, &https, branch, &old_head, &old_base, &format!("origin/{}", context.default_branch))?;
    println!("{branch} is now on {}: {new_head}", context.default_branch);
    Ok(())
}

async fn first_subject(api: &Api, number: u64) -> String {
    let commits = api.get(&format!("/pulls/{number}/commits?per_page=1")).await.unwrap_or(Value::Null);
    commits
        .pointer("/0/commit/message")
        .and_then(Value::as_str)
        .map(|message| message.lines().next().unwrap_or("").to_owned())
        .unwrap_or_default()
}

async fn wait_mergeable(api: &Api, number: u64) -> Result<(), String> {
    for _ in 0..40 {
        let live = api.get(&format!("/pulls/{number}")).await?;
        match live.get("mergeable").and_then(Value::as_bool) {
            Some(true) => return Ok(()),
            Some(false) => return Err(format!("#{number} has conflicts with its base. Resolve them, then run this again.")),
            None => tokio::time::sleep(Duration::from_secs(3)).await,
        }
    }
    Err(format!("GitHub did not say whether #{number} can merge. Try again in a minute."))
}

async fn wait_checks(api: &Api, pr: &Pr, sha: &str, ignore: bool, wait: u64) -> Result<(), String> {
    let mut waited = 0;
    loop {
        let found = checks(api, sha).await?;
        if !found.failed.is_empty() && !ignore {
            return Err(format!("#{} has failing checks: {}. Use --ignore-checks to merge anyway.", pr.number, found.failed.join(", ")));
        }
        if found.pending.is_empty() || ignore {
            return Ok(());
        }
        if waited >= wait {
            return Err(format!("#{} still has running checks after {wait}s: {}.", pr.number, found.pending.join(", ")));
        }
        println!("      waiting for checks: {}", found.pending.join(", "));
        tokio::time::sleep(Duration::from_secs(10)).await;
        waited += 10;
    }
}

async fn merge(opts: &Opts) -> Result<(), String> {
    let context = context(opts).await?;
    let method = opts.method.clone().unwrap_or_else(|| "squash".to_owned());
    if !["squash", "merge", "rebase"].contains(&method.as_str()) {
        return Err("--method is squash, merge or rebase.".to_owned());
    }
    let prs = open_prs(&context, false).await?;
    let mut stacks = chains(&prs);
    if let Some(from) = &opts.from {
        stacks.retain(|stack| stack.iter().any(|pr| &pr.head == from));
    }
    let mut stack = match stacks.len() {
        0 => return Err("No stack to merge.".to_owned()),
        1 => stacks.remove(0),
        _ => return Err("There is more than one stack. Pick one with --from <head branch of its bottom pull request>.".to_owned()),
    };
    if let Some(from) = &opts.from {
        let start = stack.iter().position(|pr| &pr.head == from).unwrap_or(0);
        stack.drain(..start);
    }
    if stack[0].base != context.default_branch {
        return Err(format!(
            "The bottom pull request (#{}) goes into {}, not {default}. Earlier pull requests were merged into {}, which has not reached {default} yet. Open one for it first: kensa stack open {} --base {default}",
            stack[0].number, stack[0].base, stack[0].base, stack[0].base,
            default = context.default_branch
        ));
    }
    println!("Merging into {} with {method}, bottom first:", context.default_branch);
    let mut titles = Vec::new();
    for pr in &stack {
        let title = merge_title(pr.number, &pr.title, &first_subject(&context.api, pr.number).await);
        println!("  #{:<4} {}  ->  {title}", pr.number, pr.head);
        titles.push(title);
    }
    if !opts.yes {
        println!("\nNothing was merged. Run it again with --yes to do this.");
        return Ok(());
    }

    let auth_git = Git::new(&context.root, Some(context.api.git_auth_header()));
    let https = format!("https://github.com/{}/{}.git", context.api.owner, context.api.repo);
    let mut previous_head: Option<String> = None;
    for (index, (pr, title)) in stack.iter().zip(titles).enumerate() {
        println!("\n#{} {}", pr.number, pr.head);
        let original_head = pr.head_sha.clone();
        let mut head_sha = pr.head_sha.clone();
        if let (0, Some(from)) = (index, &opts.rebase_bottom_from) {
            gitops::fetch(&auth_git, &https)?;
            let old_base = auth_git.run(&["rev-parse", from])?;
            head_sha = gitops::restack(&auth_git, &https, &pr.head, &pr.head_sha, &old_base, &format!("origin/{}", context.default_branch))?;
            println!("      restacked onto {}", context.default_branch);
            tokio::time::sleep(Duration::from_secs(15)).await;
        }
        if let Some(old_base) = &previous_head {
            let live = context.api.get(&format!("/pulls/{}", pr.number)).await?;
            if live.pointer("/base/ref").and_then(Value::as_str) != Some(context.default_branch.as_str()) {
                context.api.patch(&format!("/pulls/{}", pr.number), json!({ "base": context.default_branch })).await?;
                println!("      moved onto {}", context.default_branch);
            }
            gitops::fetch(&auth_git, &https)?;
            head_sha = gitops::restack(&auth_git, &https, &pr.head, &pr.head_sha, old_base, &format!("origin/{}", context.default_branch))?;
            println!("      restacked onto {}", context.default_branch);
            // A new head starts new checks a moment later.
            tokio::time::sleep(Duration::from_secs(15)).await;
        }
        wait_mergeable(&context.api, pr.number).await?;
        wait_checks(&context.api, pr, &head_sha, opts.ignore_checks, opts.wait.unwrap_or(600)).await?;
        context
            .api
            .put(
                &format!("/pulls/{}/merge", pr.number),
                json!({ "merge_method": method, "commit_title": title, "commit_message": "", "sha": head_sha }),
            )
            .await?;
        println!("      merged as: {title}");
        // The next pull request moves onto the default branch before this branch goes away, because
        // GitHub closes a pull request whose base is deleted.
        if let Some(next) = stack.get(index + 1) {
            context.api.patch(&format!("/pulls/{}", next.number), json!({ "base": context.default_branch })).await?;
        }
        if !opts.keep_branches {
            // A branch that is already gone is fine.
            let _ = context.api.delete(&format!("/git/refs/heads/{}", pr.head)).await;
        }
        previous_head = Some(match (index, &opts.bottom_original_head) {
            (0, Some(sha)) => sha.clone(),
            _ => original_head,
        });
    }
    println!("\nDone. Pull your default branch to catch up.");
    Ok(())
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let outcome = async {
        let words: Vec<&str> =
            args.iter().map(String::as_str).take_while(|arg| !arg.starts_with("--")).take(2).collect();
        match words.as_slice() {
            [] | ["help"] => {
                println!("{HELP}");
                Ok(())
            }
            ["whoami"] => whoami(&parse(&args[1..])?).await,
            ["stack", "status"] => status(&parse(&args[2..])?).await,
            ["stack", "open"] => open(&parse(&args[2..])?).await,
            ["stack", "merge"] => merge(&parse(&args[2..])?).await,
            ["stack", "restack"] => restack(&parse(&args[2..])?).await,
            ["pr", "show"] => show(&parse(&args[2..])?).await,
            ["pr", "title"] => retitle(&parse(&args[2..])?).await,
            ["pr", "body"] => rebody(&parse(&args[2..])?).await,
            _ => Err("Unknown command. Run `kensa help`.".to_owned()),
        }
    }
    .await;
    if let Err(message) = outcome {
        eprintln!("kensa: {message}");
        std::process::exit(1);
    }
}
