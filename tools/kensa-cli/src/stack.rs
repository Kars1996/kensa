//! The parts of stacked pull requests that need no network: finding the chains, naming a merge,
//! and telling which conflicts are only version bumps.

use serde_json::Value;

#[derive(Debug, Clone, PartialEq)]
pub struct Pr {
    pub number: u64,
    pub title: String,
    pub head: String,
    pub head_sha: String,
    pub base: String,
    pub draft: bool,
    pub url: String,
    pub author: String,
}

pub fn pr_from_json(value: &Value) -> Option<Pr> {
    let text = |pointer: &str| value.pointer(pointer).and_then(Value::as_str).map(str::to_owned);
    Some(Pr {
        number: value.get("number")?.as_u64()?,
        title: text("/title")?,
        head: text("/head/ref")?,
        head_sha: text("/head/sha")?,
        base: text("/base/ref")?,
        draft: value.get("draft").and_then(Value::as_bool).unwrap_or(false),
        url: text("/html_url").unwrap_or_default(),
        author: text("/user/login").unwrap_or_default(),
    })
}

/// The stacks among some pull requests. A stack starts at a pull request whose base is not the
/// head of another one, and continues with the pull request that has its head as its base.
pub fn chains(prs: &[Pr]) -> Vec<Vec<Pr>> {
    let mut sorted = prs.to_vec();
    sorted.sort_by_key(|pr| pr.number);
    let is_head = |name: &str| sorted.iter().any(|pr| pr.head == name);
    let mut result = Vec::new();
    for root in sorted.iter().filter(|pr| !is_head(&pr.base)) {
        let mut chain = vec![root.clone()];
        while let Some(next) = sorted
            .iter()
            .find(|pr| pr.base == chain[chain.len() - 1].head && !chain.iter().any(|seen| seen.number == pr.number))
        {
            chain.push(next.clone());
        }
        result.push(chain);
    }
    result
}

/// The title a merged pull request gets: `type(#number): description`. A title GitHub made from a
/// branch name (`Feat/issue links`) has no colon, so the subject of the first commit is used.
pub fn merge_title(number: u64, pr_title: &str, first_subject: &str) -> String {
    let auto = !pr_title.contains(':');
    let source = if auto && !first_subject.trim().is_empty() { first_subject } else { pr_title }.trim();
    if let Some((head, rest)) = source.split_once(':') {
        let (kind, scope) = match head.split_once('(') {
            Some((kind, scope)) => (kind, Some(scope.trim_end_matches(')'))),
            None => (head, None),
        };
        let valid = !kind.is_empty() && kind.len() <= 12 && kind.chars().all(|c| c.is_ascii_lowercase());
        if valid {
            if scope.is_some_and(|scope| scope.starts_with('#')) {
                return source.to_owned();
            }
            return format!("{kind}(#{number}): {}", rest.trim());
        }
    }
    format!("feat(#{number}): {source}")
}

/// Files whose conflicts are only the version number each commit bumps. Taking the base's copy
/// loses nothing, because the next commit bumps it again.
pub const VERSION_FILES: [&str; 4] =
    ["package.json", "src-tauri/Cargo.lock", "src-tauri/Cargo.toml", "src-tauri/tauri.conf.json"];

pub fn only_version_files(paths: &[String]) -> bool {
    !paths.is_empty() && paths.iter().all(|path| VERSION_FILES.contains(&path.as_str()))
}

/// The owner and name in a remote address, for `git@github.com:o/r.git` and `https://github.com/o/r`.
pub fn parse_remote(url: &str) -> Option<(String, String)> {
    let rest = url.trim().split("github.com").nth(1)?;
    let path = rest.trim_start_matches([':', '/']).trim_end_matches('/').trim_end_matches(".git");
    let (owner, name) = path.split_once('/')?;
    (!owner.is_empty() && !name.is_empty() && !name.contains('/')).then(|| (owner.to_owned(), name.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pr(number: u64, head: &str, base: &str) -> Pr {
        Pr {
            number,
            title: format!("pr {number}"),
            head: head.to_owned(),
            head_sha: format!("sha{number}"),
            base: base.to_owned(),
            draft: false,
            url: String::new(),
            author: "me".to_owned(),
        }
    }

    #[test]
    fn orders_a_stack_from_the_bottom() {
        let prs = [pr(12, "c", "b"), pr(10, "a", "main"), pr(11, "b", "a")];
        let found = chains(&prs);
        assert_eq!(found.len(), 1);
        let heads: Vec<&str> = found[0].iter().map(|pr| pr.head.as_str()).collect();
        assert_eq!(heads, ["a", "b", "c"]);
    }

    #[test]
    fn keeps_separate_stacks_apart() {
        let prs = [pr(1, "a", "main"), pr(2, "x", "main"), pr(3, "b", "a")];
        let found = chains(&prs);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].len(), 2);
        assert_eq!(found[1].len(), 1);
    }

    #[test]
    fn names_a_merge_like_the_convention() {
        assert_eq!(merge_title(2, "feat: implement oauth2", ""), "feat(#2): implement oauth2");
        assert_eq!(merge_title(9, "Feat/issue links", "feat: link work items"), "feat(#9): link work items");
        assert_eq!(merge_title(9, "fix(auth): refresh tokens", ""), "fix(#9): refresh tokens");
        assert_eq!(merge_title(9, "feat(#9): already named", ""), "feat(#9): already named");
        assert_eq!(merge_title(4, "Tidy things", ""), "feat(#4): Tidy things");
    }

    #[test]
    fn knows_a_version_only_conflict() {
        let files = |list: &[&str]| list.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
        assert!(only_version_files(&files(&["package.json", "src-tauri/Cargo.lock"])));
        assert!(!only_version_files(&files(&["package.json", "src/lib.rs"])));
        assert!(!only_version_files(&[]));
    }

    #[test]
    fn reads_remote_addresses() {
        let expect = Some(("Kars1996".to_owned(), "kensa".to_owned()));
        assert_eq!(parse_remote("git@github.com:Kars1996/kensa.git"), expect);
        assert_eq!(parse_remote("https://github.com/Kars1996/kensa"), expect);
        assert_eq!(parse_remote("https://x@github.com/Kars1996/kensa.git/"), expect);
        assert_eq!(parse_remote("https://gitlab.com/a/b"), None);
    }
}
