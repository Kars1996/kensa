//! Reading the conflict markers git writes into a file. Pure text work, so fixtures can test it.
//! The parser knows the `merge` style (two sides) and the `diff3` style (two sides and the base).
//! It keeps every line with its own line ending, so a file with CRLF lines is written back the
//! way it was read.

use serde::Serialize;
use specta::Type;

/// One conflict, with the sides named after the work the user knows: the source branch of the
/// request and its target branch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    pub source: Vec<String>,
    pub target: Vec<String>,
    /// The common ancestor. Only the `diff3` style has it.
    pub base: Option<Vec<String>>,
    pub source_label: String,
    pub target_label: String,
    /// The line of the opening marker, counted from 1.
    pub start_line: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Piece {
    Text(Vec<String>),
    Conflict(Hunk),
}

/// What to keep of a conflict.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Source,
    Target,
    /// The source lines, then the target lines.
    Both,
}

/// The label after a marker, when `line` is that marker. A marker is `size` copies of `ch`, then
/// the end of the line or a space and a label.
fn marker<'a>(line: &'a str, ch: char, size: usize) -> Option<&'a str> {
    let text = line.trim_end_matches(['\n', '\r']);
    let count = text.chars().take_while(|found| *found == ch).count();
    if count != size {
        return None;
    }
    let rest = &text[size..];
    if rest.is_empty() {
        Some("")
    } else {
        rest.strip_prefix(' ')
    }
}

/// The size of an opening marker, when `line` is one. Git uses 7 unless the repo says otherwise.
fn opener_size(line: &str) -> Option<usize> {
    let text = line.trim_end_matches(['\n', '\r']);
    let count = text.chars().take_while(|found| *found == '<').count();
    (count >= 7 && marker(line, '<', count).is_some()).then_some(count)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Part {
    First,
    Base,
    Second,
}

/// Read one conflict that starts at `lines[start]`. A conflict inside a conflict (git writes one
/// into the base of a criss-cross merge) stays as plain lines of the part it is in. A conflict
/// that never ends is no conflict. It returns the hunk and the index after its closing marker.
fn read_hunk(lines: &[&str], start: usize, size: usize) -> Option<(Hunk, usize)> {
    let mut part = Part::First;
    let mut depth = 0usize;
    let (mut first, mut base, mut second): (Vec<String>, Option<Vec<String>>, Vec<String>) =
        (Vec::new(), None, Vec::new());
    let first_label = marker(lines[start], '<', size)?.to_owned();
    for (index, line) in lines.iter().enumerate().skip(start + 1) {
        let current = match part {
            Part::First => &mut first,
            Part::Base => base.get_or_insert_with(Vec::new),
            Part::Second => &mut second,
        };
        if marker(line, '<', size).is_some() {
            depth += 1;
            current.push((*line).to_owned());
            continue;
        }
        if depth > 0 {
            if marker(line, '>', size).is_some() {
                depth -= 1;
            }
            current.push((*line).to_owned());
            continue;
        }
        match part {
            Part::First if marker(line, '|', size).is_some() => {
                part = Part::Base;
                base = Some(Vec::new());
            }
            Part::First | Part::Base if marker(line, '=', size) == Some("") => part = Part::Second,
            Part::Second => {
                if let Some(label) = marker(line, '>', size) {
                    let hunk = Hunk {
                        source: first,
                        target: second,
                        base,
                        source_label: first_label,
                        target_label: label.to_owned(),
                        start_line: u32::try_from(start + 1).unwrap_or(u32::MAX),
                    };
                    return Some((hunk, index + 1));
                }
                second.push((*line).to_owned());
            }
            _ => current.push((*line).to_owned()),
        }
    }
    None
}

/// Split text into plain lines and conflicts. The first side of every conflict is the one git
/// calls "ours" and the second is "theirs". `swap` exchanges them, for a rebase, where the
/// request's source branch is "theirs".
pub fn parse(text: &str, swap: bool) -> Vec<Piece> {
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut pieces = Vec::new();
    let mut plain: Vec<String> = Vec::new();
    let mut index = 0;
    while index < lines.len() {
        if let Some(size) = opener_size(lines[index])
            && let Some((mut hunk, next)) = read_hunk(&lines, index, size)
        {
            if !plain.is_empty() {
                pieces.push(Piece::Text(std::mem::take(&mut plain)));
            }
            if swap {
                std::mem::swap(&mut hunk.source, &mut hunk.target);
                std::mem::swap(&mut hunk.source_label, &mut hunk.target_label);
            }
            pieces.push(Piece::Conflict(hunk));
            index = next;
            continue;
        }
        plain.push(lines[index].to_owned());
        index += 1;
    }
    if !plain.is_empty() {
        pieces.push(Piece::Text(plain));
    }
    pieces
}

/// How many conflicts the text holds.
pub fn count(text: &str) -> u32 {
    let found = parse(text, false)
        .iter()
        .filter(|piece| matches!(piece, Piece::Conflict(_)))
        .count();
    u32::try_from(found).unwrap_or(u32::MAX)
}

/// The text with every conflict settled the same way.
pub fn resolve_all(pieces: &[Piece], side: Side) -> String {
    let mut text = String::new();
    for piece in pieces {
        match piece {
            Piece::Text(lines) => lines.iter().for_each(|line| text.push_str(line)),
            Piece::Conflict(hunk) => {
                if matches!(side, Side::Source | Side::Both) {
                    hunk.source.iter().for_each(|line| text.push_str(line));
                }
                if matches!(side, Side::Target | Side::Both) {
                    // The last source line may lack a line ending, and then the next line must start on its own line.
                    if side == Side::Both && !text.is_empty() && !text.ends_with('\n') {
                        text.push('\n');
                    }
                    hunk.target.iter().for_each(|line| text.push_str(line));
                }
            }
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conflict_of(piece: &Piece) -> &Hunk {
        match piece {
            Piece::Conflict(hunk) => hunk,
            Piece::Text(_) => panic!("expected a conflict"),
        }
    }

    #[test]
    fn reads_a_two_sided_conflict() {
        let text = "a\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> origin/main\nz\n";
        let pieces = parse(text, false);
        assert_eq!(pieces.len(), 3);
        let hunk = conflict_of(&pieces[1]);
        assert_eq!(hunk.source, vec!["mine\n"]);
        assert_eq!(hunk.target, vec!["theirs\n"]);
        assert_eq!(hunk.base, None);
        assert_eq!(hunk.source_label, "HEAD");
        assert_eq!(hunk.target_label, "origin/main");
        assert_eq!(hunk.start_line, 2);
        assert_eq!(resolve_all(&pieces, Side::Both), "a\nmine\ntheirs\nz\n");
    }

    #[test]
    fn reads_the_base_of_a_diff3_conflict() {
        let text = "<<<<<<< HEAD\nmine\n||||||| 1a2b3c4\nold\n=======\ntheirs\n>>>>>>> main\n";
        let pieces = parse(text, false);
        let hunk = conflict_of(&pieces[0]);
        assert_eq!(hunk.base, Some(vec!["old\n".to_owned()]));
        assert_eq!(hunk.source, vec!["mine\n"]);
        assert_eq!(hunk.target, vec!["theirs\n"]);
    }

    #[test]
    fn swaps_the_sides_for_a_rebase() {
        let text = "<<<<<<< HEAD\ntarget side\n=======\nsource side\n>>>>>>> 9f8e7d6 (my commit)\n";
        let pieces = parse(text, true);
        let hunk = conflict_of(&pieces[0]);
        assert_eq!(hunk.source, vec!["source side\n"]);
        assert_eq!(hunk.source_label, "9f8e7d6 (my commit)");
        assert_eq!(hunk.target, vec!["target side\n"]);
        assert_eq!(hunk.target_label, "HEAD");
    }

    #[test]
    fn keeps_crlf_endings_on_every_line() {
        let text = "a\r\n<<<<<<< HEAD\r\nmine\r\n=======\r\ntheirs\r\n>>>>>>> main\r\nz\r\n";
        let pieces = parse(text, false);
        let hunk = conflict_of(&pieces[1]);
        assert_eq!(hunk.source, vec!["mine\r\n"]);
        assert_eq!(hunk.target, vec!["theirs\r\n"]);
        assert_eq!(resolve_all(&pieces, Side::Target), "a\r\ntheirs\r\nz\r\n");
        assert_eq!(resolve_all(&pieces, Side::Source), "a\r\nmine\r\nz\r\n");
    }

    #[test]
    fn reads_several_conflicts_and_counts_them() {
        let text =
            "<<<<<<< a\n1\n=======\n2\n>>>>>>> b\nmid\n<<<<<<< a\n3\n=======\n4\n>>>>>>> b\n";
        assert_eq!(count(text), 2);
        assert_eq!(
            resolve_all(&parse(text, false), Side::Both),
            "1\n2\nmid\n3\n4\n"
        );
    }

    #[test]
    fn treats_a_nested_conflict_as_content() {
        let text = "<<<<<<< HEAD\nx\n||||||| base\n<<<<<<< inner\na\n=======\nb\n>>>>>>> inner\n=======\ny\n>>>>>>> main\n";
        let pieces = parse(text, false);
        assert_eq!(pieces.len(), 1);
        let hunk = conflict_of(&pieces[0]);
        assert_eq!(hunk.source, vec!["x\n"]);
        assert_eq!(hunk.target, vec!["y\n"]);
        assert_eq!(hunk.base.as_ref().map(Vec::len), Some(5));
    }

    #[test]
    fn leaves_odd_markers_as_plain_text() {
        // A separator alone, a heading underline and an opener that never closes.
        assert_eq!(
            parse("Title\n=======\ntext\n", false),
            vec![Piece::Text(vec![
                "Title\n".to_owned(),
                "=======\n".to_owned(),
                "text\n".to_owned()
            ])]
        );
        let open = "<<<<<<< HEAD\nmine\n=======\ntheirs\n";
        assert_eq!(count(open), 0);
        assert_eq!(parse(open, false).len(), 1);
        // Six angle brackets are not a marker. A longer marker needs a closer of its own size.
        assert_eq!(count("<<<<<< x\na\n=======\nb\n>>>>>>> y\n"), 0);
        assert_eq!(count("<<<<<<<< x\na\n========\nb\n>>>>>>>> y\n"), 1);
        assert_eq!(count("<<<<<<<< x\na\n=======\nb\n>>>>>>> y\n"), 0);
    }

    #[test]
    fn keeps_a_separator_line_inside_the_second_side() {
        let text = "<<<<<<< a\n1\n=======\nTitle\n=======\n2\n>>>>>>> b\n";
        let pieces = parse(text, false);
        let hunk = conflict_of(&pieces[0]);
        assert_eq!(hunk.target, vec!["Title\n", "=======\n", "2\n"]);
    }

    #[test]
    fn joins_a_last_line_without_an_ending_when_keeping_both() {
        let pieces = vec![Piece::Conflict(Hunk {
            source: vec!["a".to_owned()],
            target: vec!["b\n".to_owned()],
            base: None,
            source_label: String::new(),
            target_label: String::new(),
            start_line: 1,
        })];
        assert_eq!(resolve_all(&pieces, Side::Both), "a\nb\n");
    }

    #[test]
    fn an_empty_side_is_a_conflict_too() {
        let text = "<<<<<<< a\n=======\nadded\n>>>>>>> b\n";
        let pieces = parse(text, false);
        let hunk = conflict_of(&pieces[0]);
        assert!(hunk.source.is_empty());
        assert_eq!(resolve_all(&pieces, Side::Source), "");
        assert_eq!(resolve_all(&pieces, Side::Target), "added\n");
    }
}
