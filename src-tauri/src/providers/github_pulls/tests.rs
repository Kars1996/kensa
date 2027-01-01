use crate::providers::model::{CommentPosition, MergeRequestDetail, Note, PositionKind, VoteKind};

use super::detail::build_detail;
use super::discussions::{GhComment, note_of, review_comment_payload};
use super::model::{GhPull, GhReview, merge_status};
use super::write::{assignees_call, labels_call, merge_payload, reviewers_call};

#[test]
fn splits_the_squash_message_for_github() {
    let payload = merge_payload(true, "abc", Some("Fix (#1)\n\nWhy.\nMore."));
    assert_eq!(payload["merge_method"], "squash");
    assert_eq!(payload["commit_title"], "Fix (#1)");
    assert_eq!(payload["commit_message"], "Why.\nMore.");
    let single = merge_payload(true, "abc", Some("Fix (#1)"));
    assert_eq!(single["commit_title"], "Fix (#1)");
    assert_eq!(single["commit_message"], "");
    assert!(merge_payload(false, "abc", None).get("commit_title").is_none());
}

fn comment_of(json: &str) -> Note {
    note_of(serde_json::from_str(json).unwrap())
}

#[test]
fn a_single_line_comment_has_no_range() {
    let note = comment_of(r#"{ "id": 1, "path": "a.rs", "line": 12, "start_line": null, "side": "RIGHT" }"#);
    let position = note.position.unwrap();
    assert_eq!((position.new_line, position.old_line, position.start_line), (Some(12), None, None));
}

#[test]
fn a_multi_line_comment_ends_on_its_last_line() {
    let note = comment_of(
        r#"{ "id": 2, "path": "a.rs", "line": 14, "start_line": 11, "side": "RIGHT", "start_side": "RIGHT" }"#,
    );
    let position = note.position.unwrap();
    assert_eq!((position.new_line, position.start_line), (Some(14), Some(11)));
}

#[test]
fn an_old_side_comment_keeps_its_side() {
    let note = comment_of(r#"{ "id": 3, "path": "a.rs", "line": 5, "start_line": 3, "side": "LEFT" }"#);
    let position = note.position.unwrap();
    assert_eq!((position.old_line, position.new_line, position.start_line), (Some(5), None, Some(3)));
}

fn position(kind: PositionKind) -> CommentPosition {
    CommentPosition {
        kind,
        old_path: "old.rs".to_owned(),
        new_path: "src/new.rs".to_owned(),
        old_line: None,
        new_line: Some(9),
        start_line: None,
        base_sha: String::new(),
        start_sha: String::new(),
        head_sha: "abc123".to_owned(),
    }
}

#[test]
fn a_line_comment_has_a_line_and_a_side() {
    let payload = review_comment_payload("hi", &position(PositionKind::Line)).unwrap();
    assert_eq!(payload["line"], 9);
    assert_eq!(payload["side"], "RIGHT");
    assert!(payload.get("subject_type").is_none());
}

#[test]
fn a_comment_on_several_lines_has_a_start() {
    let range = CommentPosition { start_line: Some(6), ..position(PositionKind::Line) };
    let payload = review_comment_payload("hi", &range).unwrap();
    assert_eq!((&payload["start_line"], &payload["line"]), (&6.into(), &9.into()));
    assert_eq!(payload["start_side"], "RIGHT");
}

#[test]
fn a_file_comment_has_the_file_subject_and_no_line() {
    let payload = review_comment_payload("hi", &position(PositionKind::File)).unwrap();
    assert_eq!(payload["subject_type"], "file");
    assert_eq!(payload["path"], "src/new.rs");
    assert_eq!(payload["commit_id"], "abc123");
    assert!(payload.get("line").is_none() && payload.get("side").is_none());
}

#[test]
fn a_file_comment_on_a_removed_file_uses_the_old_path() {
    let removed = CommentPosition { new_path: String::new(), ..position(PositionKind::File) };
    assert_eq!(review_comment_payload("hi", &removed).unwrap()["path"], "old.rs");
}

#[test]
fn a_review_comment_without_lines_reads_back_as_a_file_comment() {
    let comment: GhComment = serde_json::from_str(
        r#"{ "id": 5, "body": "x", "path": "a.rs", "subject_type": "file", "line": null }"#,
    )
    .unwrap();
    let position = note_of(comment).position.unwrap();
    assert_eq!(position.new_path, "a.rs");
    assert!(position.new_line.is_none() && position.old_line.is_none());
}

#[test]
fn asks_people_and_teams_for_a_review() {
    let call = reviewers_call("octo/app", 7, true, &["ada".to_owned(), "octo/core".to_owned()]);
    assert_eq!(call.method, reqwest::Method::POST);
    assert_eq!(call.path, "repos/octo/app/pulls/7/requested_reviewers");
    assert_eq!(
        call.body,
        serde_json::json!({ "reviewers": ["ada"], "team_reviewers": ["core"] })
    );
}

#[test]
fn takes_a_review_request_back_with_delete() {
    let call = reviewers_call("octo/app", 7, false, &["ada".to_owned()]);
    assert_eq!(call.method, reqwest::Method::DELETE);
    assert_eq!(call.body, serde_json::json!({ "reviewers": ["ada"], "team_reviewers": [] }));
}

#[test]
fn assignees_go_through_the_issue_route() {
    let call = assignees_call("octo/app", 7, true, &["ada".to_owned()]);
    assert_eq!(call.path, "repos/octo/app/issues/7/assignees");
    assert_eq!(call.body, serde_json::json!({ "assignees": ["ada"] }));
    assert_eq!(assignees_call("octo/app", 7, false, &[]).method, reqwest::Method::DELETE);
}

#[test]
fn labels_replace_the_whole_set() {
    let call = labels_call("octo/app", 7, &["bug".to_owned(), "ui".to_owned()]);
    assert_eq!(call.method, reqwest::Method::PUT);
    assert_eq!(call.path, "repos/octo/app/issues/7/labels");
    assert_eq!(call.body, serde_json::json!({ "labels": ["bug", "ui"] }));
}

fn detail(json: &str, reviews: &str) -> MergeRequestDetail {
    let pull: GhPull = serde_json::from_str(json).expect("pull parses");
    let reviews: Vec<GhReview> = serde_json::from_str(reviews).expect("reviews parse");
    build_detail(pull, &reviews, None, 1, 2, "octo/app", "me", Vec::new())
}

#[test]
fn reads_a_pull_request_from_a_deleted_fork_and_a_deleted_user() {
    let found = detail(
        r#"{ "number": 3, "title": "From a fork", "body": null, "state": "open",
             "user": null, "labels": null, "assignees": null, "requested_reviewers": null,
             "head": { "ref": "patch-1", "sha": "aaa", "repo": null, "label": "gone:patch-1" },
             "base": { "ref": "main", "sha": "bbb" },
             "mergeable": null, "mergeable_state": "unknown", "milestone": null,
             "html_url": "https://github.com/octo/app/pull/3" }"#,
        "[]",
    );
    assert_eq!(found.row.author.username, "ghost");
    assert_eq!(found.description, "");
    assert_eq!(found.merge_status, "checking");
    assert_eq!(found.row.source_branch, "patch-1");
    assert!(found.labels.is_empty() && found.reviewers.is_empty());
}

#[test]
fn maps_github_merge_states_to_the_words_the_merge_box_knows() {
    assert_eq!(merge_status(Some("clean"), false), "mergeable");
    assert_eq!(merge_status(Some("unstable"), false), "mergeable");
    assert_eq!(merge_status(Some("dirty"), false), "conflict");
    assert_eq!(merge_status(Some("behind"), false), "need_rebase");
    assert_eq!(merge_status(Some("blocked"), false), "branch_protection");
    assert_eq!(merge_status(None, false), "checking");
    assert_eq!(merge_status(Some("clean"), true), "draft_status");
}

#[test]
fn reads_a_draft_a_merged_and_a_closed_pull_request() {
    let base = r#""number": 1, "title": "t", "user": { "login": "ada", "id": 1 },
        "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" }"#;
    let draft = detail(&format!(r#"{{ {base}, "state": "open", "draft": true }}"#), "[]");
    assert!(draft.row.draft);
    assert_eq!(draft.state, "opened");
    let merged = detail(&format!(r#"{{ {base}, "state": "closed", "merged": true }}"#), "[]");
    assert_eq!(merged.state, "merged");
    let closed = detail(&format!(r#"{{ {base}, "state": "closed", "merged": false }}"#), "[]");
    assert_eq!(closed.state, "closed");
}

#[test]
fn a_huge_pull_request_keeps_its_counts() {
    let found = detail(
        r#"{ "number": 9, "title": "big", "state": "open", "user": { "login": "ada" },
             "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" },
             "changed_files": 3000, "additions": 120000, "deletions": 90000 }"#,
        "[]",
    );
    assert_eq!(found.files_changed, Some(3000));
    assert_eq!(found.lines_added, Some(120000));
}

#[test]
fn shows_requested_teams_and_who_has_already_decided() {
    let found = detail(
        r#"{ "number": 4, "title": "t", "state": "open", "user": { "login": "ada", "id": 1 },
             "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" },
             "requested_reviewers": [ { "login": "bo", "id": 2 } ],
             "requested_teams": [ { "slug": "core", "name": "Core team" } ] }"#,
        r#"[ { "user": { "login": "cy", "id": 3 }, "state": "APPROVED" },
             { "user": { "login": "di", "id": 4 }, "state": "CHANGES_REQUESTED" },
             { "user": { "login": "bo", "id": 2 }, "state": "APPROVED" },
             { "user": { "login": "ed", "id": 5 }, "state": "COMMENTED" },
             { "user": null, "state": "APPROVED" } ]"#,
    );
    let names: Vec<(&str, VoteKind)> = found
        .reviewer_votes
        .iter()
        .map(|entry| (entry.person.username.as_str(), entry.vote))
        .collect();
    // Bo was asked again, so the old approval no longer counts.
    assert_eq!(
        names,
        vec![
            ("bo", VoteKind::None),
            ("octo/core", VoteKind::None),
            ("cy", VoteKind::Approved),
            ("di", VoteKind::Rejected)
        ]
    );
    assert_eq!(found.approvals.unwrap().approved_by.len(), 1);
}
