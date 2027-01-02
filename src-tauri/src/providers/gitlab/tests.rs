use crate::error::AppError;
use crate::providers::model::{CommentPosition, MergeOptions, NotePosition, PositionKind};

use super::discussions::{draft_position, position_json};
use super::http::normalise_base_url;
use super::merge_requests::{is_expected_gap, merge_body};
use super::{project_path, RawApprovals, RawMr, to_row};

fn merge_options(squash: bool, message: Option<&str>) -> MergeOptions {
    MergeOptions {
        squash,
        remove_source_branch: false,
        when_pipeline_succeeds: false,
        sha: "abc".to_owned(),
        rebase: None,
        commit_message: message.map(str::to_owned),
    }
}

#[test]
fn sends_the_squash_message_only_for_a_squash() {
    let body = merge_body(&merge_options(true, Some("Fix (!1)\n\nWhy.\n")));
    assert_eq!(body["squash_commit_message"], "Fix (!1)\n\nWhy.");
    assert!(merge_body(&merge_options(false, Some("Fix"))).get("squash_commit_message").is_none());
    assert!(merge_body(&merge_options(true, Some("  "))).get("squash_commit_message").is_none());
    assert!(merge_body(&merge_options(true, None)).get("squash_commit_message").is_none());
}

#[test]
fn reads_a_single_line_and_a_range_position() {
    let single: NotePosition = serde_json::from_str(
        r#"{ "old_path": "a.rs", "new_path": "a.rs", "old_line": null, "new_line": 7,
             "line_range": { "start": { "type": "new", "new_line": 7, "old_line": null },
                             "end": { "type": "new", "new_line": 7, "old_line": null } } }"#,
    )
    .unwrap();
    assert_eq!((single.new_line, single.start_line), (Some(7), None));
    let range: NotePosition = serde_json::from_str(
        r#"{ "old_path": "a.rs", "new_path": "a.rs", "new_line": 9,
             "line_range": { "start": { "type": "new", "new_line": 6, "old_line": null },
                             "end": { "type": "new", "new_line": 9, "old_line": null } } }"#,
    )
    .unwrap();
    assert_eq!((range.new_line, range.start_line), (Some(9), Some(6)));
    let old_side: NotePosition = serde_json::from_str(
        r#"{ "old_path": "a.rs", "new_path": "a.rs", "old_line": 4, "new_line": null,
             "line_range": { "start": { "type": "old", "new_line": null, "old_line": 2 } } }"#,
    )
    .unwrap();
    assert_eq!((old_side.old_line, old_side.start_line), (Some(4), Some(2)));
}

#[test]
fn a_position_survives_a_round_trip() {
    let position: NotePosition = serde_json::from_str(
        r#"{ "oldPath": "a.rs", "newPath": "a.rs", "oldLine": null, "newLine": 9, "startLine": 6 }"#,
    )
    .unwrap();
    assert_eq!(position.start_line, Some(6));
    let json = serde_json::to_string(&position).unwrap();
    let again: NotePosition = serde_json::from_str(&json).unwrap();
    assert_eq!((again.new_line, again.start_line), (Some(9), Some(6)));
}

#[test]
fn normalises_addresses() {
    assert_eq!(normalise_base_url("gitlab.example.com/").unwrap(), "https://gitlab.example.com");
    assert_eq!(normalise_base_url("https://git.corp.io/").unwrap(), "https://git.corp.io");
    assert!(normalise_base_url("http://git.corp.io").is_err());
    assert!(normalise_base_url("http://localhost:8080").is_ok());
    assert!(normalise_base_url("  ").is_err());
}

fn position(kind: PositionKind) -> CommentPosition {
    CommentPosition {
        kind,
        old_path: "src/a.ts".to_owned(),
        new_path: "src/b.ts".to_owned(),
        old_line: None,
        new_line: Some(4),
        start_line: None,
        base_sha: "b".to_owned(),
        start_sha: "s".to_owned(),
        head_sha: "h".to_owned(),
    }
}

#[test]
fn builds_a_line_position() {
    let json = position_json(&position(PositionKind::Line));
    assert_eq!(json["position_type"], "text");
    assert_eq!(json["new_line"], 4);
    assert_eq!(json["new_path"], "src/b.ts");
}

#[test]
fn builds_a_file_position_without_lines() {
    let json = position_json(&position(PositionKind::File));
    assert_eq!(json["position_type"], "file");
    assert_eq!(json["new_path"], "src/b.ts");
    assert_eq!(json["old_path"], "src/a.ts");
    assert_eq!(json["head_sha"], "h");
    assert!(json.get("new_line").is_none() && json.get("old_line").is_none());
}

#[test]
fn reads_file_and_line_drafts() {
    let file = serde_json::json!({ "position_type": "file", "old_path": "a", "new_path": "a" });
    assert!(draft_position(Some(file)).is_some_and(|p| p.new_line.is_none()));
    let line = serde_json::json!({ "position_type": "text", "new_path": "a", "new_line": 3 });
    assert_eq!(draft_position(Some(line)).and_then(|p| p.new_line), Some(3));
    let empty = serde_json::json!({ "position_type": "text", "new_path": "", "old_path": "" });
    assert!(draft_position(Some(empty)).is_none());
    assert!(draft_position(None).is_none());
}

#[test]
fn reads_the_project_path() {
    assert_eq!(project_path("group/sub/project!42"), "group/sub/project");
}

const MINIMAL: &str = r#"{ "iid": 12, "project_id": 3, "title": "Fix it",
    "author": { "id": 1, "name": "Ada", "username": "ada" },
    "source_branch": "fix", "target_branch": "main",
    "web_url": "https://gitlab.example/group/sub/project/-/merge_requests/12",
    "updated_at": "2026-01-01T00:00:00Z", "references": { "full": "group/sub/project!12" } }"#;

#[test]
fn reads_a_minimal_merge_request() {
    let raw: RawMr = serde_json::from_str(MINIMAL).unwrap();
    assert_eq!(to_row(&raw, 1, "").project_path, "group/sub/project");
    assert!(raw.blocking_discussions_resolved, "a missing flag does not block the merge");
}

#[test]
fn reads_nulls_from_a_ghost_author_a_deleted_milestone_and_no_pipeline() {
    let raw: RawMr = serde_json::from_str(
        r#"{ "iid": 1, "project_id": 3, "title": null, "description": null, "state": "merged",
             "draft": null, "has_conflicts": null, "author": null, "reviewers": null,
             "assignees": null, "labels": null, "source_branch": null, "target_branch": "main",
             "web_url": "https://gitlab.example/g/p/-/merge_requests/1", "updated_at": "x",
             "diff_refs": { "base_sha": null, "start_sha": null }, "head_pipeline": null,
             "milestone": null, "sha": null, "squash": null,
             "blocking_discussions_resolved": null, "references": null }"#,
    )
    .unwrap();
    let row = to_row(&raw, 1, "");
    assert_eq!(row.source_branch, "");
    assert_eq!(row.author.username, "");
    assert!(!row.draft && !row.has_conflicts);
    assert!(raw.blocking_discussions_resolved);
    // `references` is gone, so the path comes from the address.
    assert_eq!(row.project_path, "g/p");
}

#[test]
fn reads_a_draft_with_a_closed_state_and_a_fork_source() {
    let raw: RawMr = serde_json::from_str(
        r#"{ "iid": 2, "project_id": 3, "title": "Draft: wip", "state": "closed",
             "work_in_progress": true, "author": { "id": 9, "name": "Ghost User", "username": "ghost" },
             "source_branch": "a", "target_branch": "main", "source_project_id": 77,
             "web_url": "https://gitlab.example/g/p/-/merge_requests/2", "updated_at": "x",
             "references": { "full": "g/p!2" }, "changes_count": "1000+" }"#,
    )
    .unwrap();
    assert!(to_row(&raw, 1, "").draft);
    assert_eq!(raw.changes_count.as_deref(), Some("1000+"));
}

#[test]
fn reads_approvals_with_nulls() {
    let raw: RawApprovals = serde_json::from_str(
        r#"{ "approved": null, "approvals_required": null, "approvals_left": null,
             "approved_by": [ { "user": null }, { "user": { "id": 1, "name": "A", "username": "a" } } ] }"#,
    )
    .unwrap();
    assert_eq!(raw.approved_by.len(), 2);
    assert_eq!(raw.approvals_left, 0);
}

#[test]
fn a_missing_route_is_not_a_warning_but_a_server_error_is() {
    assert!(is_expected_gap(&AppError::Unauthorized("no".to_owned())));
    assert!(is_expected_gap(&AppError::Network("GitLab did not find that (HTTP 404).".to_owned())));
    assert!(!is_expected_gap(&AppError::Network("GitLab answered with 502 Bad Gateway.".to_owned())));
}

#[test]
fn an_unreadable_answer_names_the_call_and_the_reason() {
    let error = serde_json::from_str::<RawApprovals>("[1]").err().unwrap();
    let message = AppError::unreadable("GitLab", "projects/1/merge_requests/2?x=1", &error).to_string();
    assert!(message.contains("projects/1/merge_requests/2 "), "{message}");
    assert!(!message.contains("x=1"));
    assert!(message.contains("invalid type"), "{message}");
}
