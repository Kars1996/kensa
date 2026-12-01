//! What a user types to find a pull request on Azure DevOps: a number, an address or words. The
//! parsing and the matching are pure. The calls that use them live in `azure_pulls`.

use crate::providers::gitlab::MergeRequestRow;

/// The most rows one search shows.
pub const SEARCH_CAP: usize = 25;

#[derive(Debug, PartialEq, Eq)]
pub enum PullQuery {
    /// `123`, `!123`, or the address of a pull request of the organisation.
    Number(i32),
    Words(String),
}

fn pull_number(text: &str) -> Option<i32> {
    let digits = text.strip_prefix('!').unwrap_or(text);
    if digits.is_empty() || digits.len() > 9 || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    digits.parse().ok().filter(|number| *number > 0)
}

/// The number in `https://dev.azure.com/org/Project/_git/repo/pullrequest/123`, when the address
/// is in the organisation `org_url`. An address of another organisation is no match: its number
/// would name another pull request here.
fn address_number(text: &str, org_url: &str) -> Option<i32> {
    let lower = text.to_lowercase();
    let org = org_url.trim_end_matches('/').to_lowercase();
    if !lower.starts_with(&format!("{org}/")) {
        return None;
    }
    let after = lower.split("/pullrequest/").nth(1)?;
    let digits: String = after.chars().take_while(char::is_ascii_digit).collect();
    pull_number(&digits)
}

/// Read the search text. Empty text asks for nothing.
pub fn parse_pull_query(input: &str, org_url: &str) -> Option<PullQuery> {
    let text = input.trim();
    if text.is_empty() {
        return None;
    }
    if let Some(number) = pull_number(text).or_else(|| address_number(text, org_url)) {
        return Some(PullQuery::Number(number));
    }
    Some(PullQuery::Words(text.to_owned()))
}

/// Every word of `words` is in the title, the repository, the branch, the author or the number.
pub fn row_matches(row: &MergeRequestRow, words: &str) -> bool {
    let haystack = format!(
        "{} {} {} {} {} !{}",
        row.title, row.project_path, row.source_branch, row.author.name, row.author.username, row.iid
    )
    .to_lowercase();
    words.to_lowercase().split_whitespace().all(|word| haystack.contains(word))
}

/// The rows that match, the newest first, and no more than `SEARCH_CAP`.
pub fn filter_rows(mut rows: Vec<MergeRequestRow>, words: &str) -> Vec<MergeRequestRow> {
    rows.retain(|row| row_matches(row, words));
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    rows.truncate(SEARCH_CAP);
    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::providers::gitlab::Person;

    const ORG: &str = "https://dev.azure.com/contoso";

    fn row(iid: i32, title: &str, updated_at: &str) -> MergeRequestRow {
        MergeRequestRow {
            instance_id: 1,
            project_id: 9,
            iid,
            title: title.to_owned(),
            project_path: "Shop/web".to_owned(),
            author: Person { id: 1, name: "Ada Lovelace".to_owned(), username: "ada@contoso.com".to_owned(), avatar_url: None },
            source_branch: "feat/retry".to_owned(),
            target_branch: "main".to_owned(),
            draft: false,
            has_conflicts: false,
            comments: 0,
            web_url: String::new(),
            updated_at: updated_at.to_owned(),
            reason: String::new(),
            reviewing: false,
            mentioned: false,
            head_sha: String::new(),
        }
    }

    #[test]
    fn reads_numbers_and_addresses() {
        assert_eq!(parse_pull_query("123", ORG), Some(PullQuery::Number(123)));
        assert_eq!(parse_pull_query(" !45 ", ORG), Some(PullQuery::Number(45)));
        assert_eq!(
            parse_pull_query("https://dev.azure.com/Contoso/Shop%20Front/_git/web/pullrequest/77?_a=files", ORG),
            Some(PullQuery::Number(77))
        );
    }

    #[test]
    fn other_text_is_words() {
        assert_eq!(parse_pull_query("retry logic", ORG), Some(PullQuery::Words("retry logic".to_owned())));
        assert_eq!(parse_pull_query("!", ORG), Some(PullQuery::Words("!".to_owned())));
        assert_eq!(parse_pull_query("0", ORG), Some(PullQuery::Words("0".to_owned())));
        assert_eq!(parse_pull_query("   ", ORG), None);
    }

    #[test]
    fn an_address_of_another_organisation_is_not_a_number() {
        let text = "https://dev.azure.com/other/Shop/_git/web/pullrequest/77";
        assert_eq!(parse_pull_query(text, ORG), Some(PullQuery::Words(text.to_owned())));
    }

    #[test]
    fn matching_checks_every_word_in_any_field() {
        let item = row(12, "Retry failed uploads", "2026-11-20");
        assert!(row_matches(&item, "retry upload"));
        assert!(row_matches(&item, "ADA"));
        assert!(row_matches(&item, "feat/retry"));
        assert!(row_matches(&item, "!12"));
        assert!(!row_matches(&item, "retry download"));
    }

    #[test]
    fn results_are_newest_first_and_capped() {
        let rows: Vec<MergeRequestRow> =
            (1..=40).map(|n| row(n, "Retry", &format!("2026-11-{:02}", n % 28 + 1))).collect();
        let found = filter_rows(rows, "retry");
        assert_eq!(found.len(), SEARCH_CAP);
        assert!(found.windows(2).all(|pair| pair[0].updated_at >= pair[1].updated_at));
        assert!(filter_rows(vec![row(1, "Other", "2026")], "zzz").is_empty());
    }
}
