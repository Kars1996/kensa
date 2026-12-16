/// The work items a text names with `#123` or `AB#123`, in the order they first appear. A `#` counts
/// only after a space, a bracket or a line start, so anchors in addresses, entities such as `&#38;`
/// and headings such as `# Title` never match. Fenced code and inline code are skipped.
pub fn mentioned_work_items(text: &str) -> Vec<i32> {
    let mut ids: Vec<i32> = Vec::new();
    let mut fenced = false;
    for line in text.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fenced = !fenced;
            continue;
        }
        if fenced {
            continue;
        }
        for id in mentions_in_line(&strip_inline_code(line)) {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
    }
    ids
}

/// The line with the text between backticks blanked out.
fn strip_inline_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut in_code = false;
    for character in line.chars() {
        if character == '`' {
            in_code = !in_code;
            out.push(' ');
        } else if !in_code {
            out.push(character);
        }
    }
    out
}

fn mentions_in_line(line: &str) -> Vec<i32> {
    let bytes = line.as_bytes();
    let mut ids = Vec::new();
    for (at, byte) in bytes.iter().enumerate() {
        if *byte != b'#' {
            continue;
        }
        let digits = bytes[at + 1..].iter().take_while(|next| next.is_ascii_digit()).count();
        let end = at + 1 + digits;
        // At most nine digits, and not the start of a longer word such as `#12abc`.
        let word_goes_on = bytes.get(end).is_some_and(|next| next.is_ascii_alphanumeric() || *next == b'_');
        if digits == 0 || digits > 9 || word_goes_on {
            continue;
        }
        // The `AB` of `AB#12` belongs to the mention.
        let before = &bytes[..at];
        let start = if before.len() >= 2 && before[before.len() - 2..].eq_ignore_ascii_case(b"AB") {
            at - 2
        } else {
            at
        };
        if start > 0 && !matches!(bytes[start - 1], b' ' | b'\t' | b'(' | b'[' | b',' | b';' | b':' | b'"' | b'\'') {
            continue;
        }
        if let Ok(id) = line[at + 1..end].parse::<i32>()
            && id > 0
        {
            ids.push(id);
        }
    }
    ids
}

/// The work items a branch name points at: `feature/1234-new-login`, `users/ana/bug-512`. Only
/// numbers of three to seven digits count, so `v2` or `step-1` are left alone, and a date such as
/// `2026-11-20` is not mistaken for an id. The same rule as `branchWorkItemIds` in the UI.
pub fn branch_work_item_ids(branch: &str) -> Vec<i32> {
    let chars: Vec<char> = blank_dates(branch);
    let is_word = |at: usize| chars.get(at).is_some_and(|c| c.is_ascii_alphanumeric() || *c == '.');
    let mut ids: Vec<i32> = Vec::new();
    let mut at = 0;
    while at < chars.len() {
        if !chars[at].is_ascii_digit() {
            at += 1;
            continue;
        }
        let end = (at..chars.len()).find(|&next| !chars[next].is_ascii_digit()).unwrap_or(chars.len());
        let before_ok = at == 0 || !is_word(at - 1);
        if before_ok && !is_word(end) && (3..=7).contains(&(end - at)) {
            if let Ok(id) = chars[at..end].iter().collect::<String>().parse::<i32>()
                && !ids.contains(&id)
            {
                ids.push(id);
            }
        }
        at = end;
    }
    ids
}

/// The text with every date of the form `2026-11-20`, `20261120` or `2026.11.20` blanked out.
fn blank_dates(text: &str) -> Vec<char> {
    let mut chars: Vec<char> = text.chars().collect();
    let digits = |from: usize, count: usize, chars: &[char]| {
        chars.get(from..from + count).is_some_and(|run| run.iter().all(char::is_ascii_digit))
    };
    let is_separator = |c: Option<&char>| c.is_some_and(|c| matches!(c, '-' | '_' | '.' | '/'));
    let mut at = 0;
    while at + 4 <= chars.len() {
        let starts_word = at == 0 || !(chars[at - 1].is_ascii_alphanumeric() || chars[at - 1] == '_');
        let century = chars[at] == '1' && chars[at + 1] == '9' || chars[at] == '2' && chars[at + 1] == '0';
        if starts_word && century && digits(at, 4, &chars) {
            let mut end = at + 4;
            let mut parts = 0;
            while parts < 2 {
                let mut next = end;
                if is_separator(chars.get(next)) {
                    next += 1;
                }
                if !digits(next, 2, &chars) {
                    break;
                }
                end = next + 2;
                parts += 1;
            }
            let ends_word = !chars.get(end).is_some_and(|c| c.is_ascii_alphanumeric() || *c == '_');
            if parts == 2 && ends_word {
                chars[at..end].fill(' ');
                at = end;
                continue;
            }
        }
        at += 1;
    }
    chars
}

/// The most suggested work items for one pull request.
pub const SUGGESTION_CAP: usize = 10;

/// The work item numbers a pull request hints at, best hint first: its title and description, then
/// its commit messages, then its source branch. Numbers already linked are left out, and so are
/// repeats. The caller asks the host which of these are real work items.
pub fn suggestion_candidates(
    title: &str,
    description: &str,
    commit_messages: &[String],
    branch: &str,
    linked: &[i32],
) -> Vec<i32> {
    let mut ids: Vec<i32> = mentioned_work_items(&format!("{title}\n{description}"));
    for message in commit_messages {
        ids.extend(mentioned_work_items(message));
    }
    ids.extend(branch_work_item_ids(branch));
    let mut out: Vec<i32> = Vec::new();
    for id in ids {
        if !linked.contains(&id) && !out.contains(&id) {
            out.push(id);
        }
    }
    out.truncate(SUGGESTION_CAP);
    out
}
