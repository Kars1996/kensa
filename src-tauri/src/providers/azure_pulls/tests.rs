use reqwest::Method;
use serde_json::json;

use crate::providers::azure;
use crate::providers::gitlab::BuildJob;
use crate::providers::model::{
    CommentPosition, NotePosition, PositionKind, RebaseMode, ThreadStatus, VoteKind,
};

use super::after_merge::{branch_delete_body, work_item_ids};
use super::approvals::{
    approval_state, approves, AzEvaluation, completion_options, find_reviewer,
    MergeStrategy, POLICY_BUILD, POLICY_MIN_REVIEWERS, POLICY_REQUIRED_REVIEWERS, reviewer_delete,
    reviewer_put, reviewer_votes, Vote, vote_kind,
};
use super::checks::{AzTimeline, build_jobs, evaluation_job, overall_status, without_time};
use super::counts::{
    count_key, count_owner, CountJob, COUNTS_PER_SYNC, decode_count, encode_count, pick_counts,
    ThreadSummary,
};
use super::diff::{AzChange, build_patch, classify, FileChange, FileState};
use super::discussions::{
    AzThread, AzThreadContext, comment_count, discussion_of, end_offset, last_activity, line_context,
    newest_author, position_of, threads_resolved, waits_on_mention,
};
use super::inbox::row_of;
use super::model::{AzIteration, AzPull, AzReviewer, List, state_of};
use super::write::{file_push, label_delete, label_diff, label_post, split_draft_title};
use super::{merge_state, pipeline_status, Target};

fn position_in(context: &str) -> NotePosition {
    let context: AzThreadContext = serde_json::from_str(context).unwrap();
    position_of(&context).unwrap()
}

#[test]
fn a_single_line_thread_covers_one_line() {
    // The web page ends a one-line selection in a later column of the same line.
    let position = position_in(
        r#"{ "filePath": "/src/a.ts", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 12, "offset": 40 } }"#,
    );
    assert_eq!((position.new_line, position.old_line, position.start_line), (Some(12), None, None));
}

#[test]
fn a_thread_with_no_end_covers_one_line() {
    let position = position_in(r#"{ "filePath": "/a", "rightFileStart": { "line": 3, "offset": 1 } }"#);
    assert_eq!((position.new_line, position.start_line), (Some(3), None));
}

#[test]
fn a_whole_line_selection_ending_in_column_one_stops_before_that_line() {
    // One whole line: start 12:1 and end 13:1.
    let one = position_in(
        r#"{ "filePath": "/a", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 13, "offset": 1 } }"#,
    );
    assert_eq!((one.new_line, one.start_line), (Some(12), None));
    // Three whole lines: start 10:1 and end 13:1.
    let three = position_in(
        r#"{ "filePath": "/a", "rightFileStart": { "line": 10, "offset": 1 }, "rightFileEnd": { "line": 13, "offset": 1 } }"#,
    );
    assert_eq!((three.new_line, three.start_line), (Some(12), Some(10)));
}

#[test]
fn a_multi_line_thread_covers_its_range() {
    let position = position_in(
        r#"{ "filePath": "/a", "rightFileStart": { "line": 10, "offset": 5 }, "rightFileEnd": { "line": 13, "offset": 9 } }"#,
    );
    assert_eq!((position.new_line, position.start_line), (Some(13), Some(10)));
}

#[test]
fn an_old_side_thread_keeps_its_side() {
    let position = position_in(
        r#"{ "filePath": "/a", "leftFileStart": { "line": 4, "offset": 1 }, "leftFileEnd": { "line": 6, "offset": 3 } }"#,
    );
    assert_eq!((position.old_line, position.new_line, position.start_line), (Some(6), None, Some(4)));
}

const ME: &str = "11111111-1111-1111-1111-111111111111";

fn pull_from(json: &str) -> AzPull {
    serde_json::from_str(json).expect("fixture parses")
}

const PULL: &str = r#"{
    "pullRequestId": 42,
    "status": "active",
    "title": "Add retry",
    "description": "Adds a retry.",
    "creationDate": "2026-11-20T10:00:00.1234567Z",
    "sourceRefName": "refs/heads/feat/retry",
    "targetRefName": "refs/heads/main",
    "mergeStatus": "succeeded",
    "isDraft": false,
    "createdBy": { "id": "22222222-2222-2222-2222-222222222222", "displayName": "Ada", "uniqueName": "ada@contoso.com", "imageUrl": "https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.x" },
    "reviewers": [
        { "id": "11111111-1111-1111-1111-111111111111", "displayName": "Me", "uniqueName": "me@contoso.com", "vote": 5 },
        { "id": "33333333-3333-3333-3333-333333333333", "displayName": "Bo", "uniqueName": "bo@contoso.com", "vote": -5 },
        { "id": "44444444-4444-4444-4444-444444444444", "displayName": "Team", "uniqueName": "vstfs:///x", "vote": 0, "isContainer": true }
    ],
    "repository": { "id": "r1", "name": "web app", "project": { "id": "p1", "name": "Shop Front" } },
    "lastMergeSourceCommit": { "commitId": "abc123" },
    "lastMergeTargetCommit": { "commitId": "def456" }
}"#;

#[test]
fn maps_votes_to_the_numbers_azure_stores() {
    assert_eq!(Vote::Approved.value(), 10);
    assert_eq!(Vote::ApprovedWithSuggestions.value(), 5);
    assert_eq!(Vote::Reset.value(), 0);
    assert_eq!(Vote::WaitingForAuthor.value(), -5);
    assert_eq!(Vote::Rejected.value(), -10);
    assert!(approves(Vote::ApprovedWithSuggestions.value()));
    assert!(!approves(Vote::WaitingForAuthor.value()));
}

#[test]
fn maps_a_pull_request_to_an_inbox_row() {
    let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "review", ME);
    assert_eq!(row.iid, 42);
    assert_eq!(row.project_path, "Shop Front/web app");
    assert_eq!(row.project_id, azure::key("Shop Front/web app"));
    assert_eq!(row.source_branch, "feat/retry");
    assert_eq!(row.target_branch, "main");
    assert_eq!(row.head_sha, "abc123");
    assert_eq!(row.updated_at, "2026-11-20T10:00:00.1234567Z");
    assert_eq!(
        row.web_url,
        "https://dev.azure.com/contoso/Shop%20Front/_git/web%20app/pullrequest/42"
    );
    // The user voted, so the review has started.
    assert!(row.reviewing);
    assert!(!row.has_conflicts);
    assert_eq!(row.author.username, "ada@contoso.com");
}

#[test]
fn a_pull_request_of_the_user_is_not_a_started_review() {
    let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "mine", ME);
    assert!(!row.reviewing);
}

#[test]
fn counts_approvals_and_blockers() {
    let pull = pull_from(PULL);
    let evaluations: Vec<AzEvaluation> = serde_json::from_str(&format!(
        r#"[{{
            "evaluationId": "e1", "status": "rejected",
            "configuration": {{ "isBlocking": true, "type": {{ "id": "{POLICY_MIN_REVIEWERS}", "displayName": "Minimum number of reviewers" }}, "settings": {{ "minimumApproverCount": 2 }} }}
        }}]"#
    ))
    .unwrap();
    let state = approval_state(&pull.reviewers, &evaluations, ME, true);
    assert_eq!(state.approvals_required, 2);
    assert_eq!(state.approvals_left, 1);
    assert_eq!(state.approved_by.len(), 1);
    assert!(state.user_has_approved);
    // Bo waits for the author, so the request is not approved.
    assert!(!state.approved);
    assert_eq!(state.rules.len(), 1);
    assert_eq!(merge_state(&pull, &evaluations), "not_approved");
}

#[test]
fn names_the_merge_state() {
    let mut pull = pull_from(PULL);
    assert_eq!(merge_state(&pull, &[]), "mergeable");
    pull.merge_status = Some("conflicts".to_owned());
    assert_eq!(merge_state(&pull, &[]), "conflict");
    pull.merge_status = Some("queued".to_owned());
    assert_eq!(merge_state(&pull, &[]), "checking");
    pull.merge_status = Some("succeeded".to_owned());
    pull.is_draft = true;
    assert_eq!(merge_state(&pull, &[]), "draft_status");
}

#[test]
fn a_running_build_policy_is_a_running_job() {
    let target = Target {
        org_url: "https://dev.azure.com/contoso".to_owned(),
        token: String::new(),
        user_id: ME.to_owned(),
        project: "Shop Front".to_owned(),
        repo: "web app".to_owned(),
    };
    let evaluations: Vec<AzEvaluation> = serde_json::from_str(&format!(
        r#"[{{
            "evaluationId": "e2", "status": "running",
            "startedDate": "2026-11-20T10:00:00.5Z",
            "configuration": {{ "isBlocking": true, "type": {{ "id": "{POLICY_BUILD}", "displayName": "Build" }}, "settings": {{ "displayName": "CI" }} }},
            "context": {{ "buildId": 99 }}
        }}]"#
    ))
    .unwrap();
    let job = evaluation_job(&target, &evaluations[0]);
    assert_eq!(job.name, "CI");
    assert_eq!(job.stage, "Build validation");
    assert_eq!(job.status, "running");
    assert_eq!(job.web_url, "https://dev.azure.com/contoso/Shop%20Front/_build/results?buildId=99");
    assert_eq!(pipeline_status(&evaluations).as_deref(), Some("running"));
    assert_eq!(overall_status(std::slice::from_ref(&job)), "running");

    let timeline: AzTimeline = serde_json::from_str(
        r#"{ "records": [
            { "id": "j2", "parentId": "p2", "type": "Job", "name": "Publish", "state": "pending", "order": 1, "log": null },
            { "id": "p2", "parentId": "s2", "type": "Phase", "name": "Publish", "state": "pending", "order": 1 },
            { "id": "s2", "parentId": null, "type": "Stage", "name": "Release", "state": "pending", "order": 2 },
            { "id": "j1", "parentId": "s1", "type": "Job", "name": "Tests", "state": "completed", "result": "failed", "order": 4,
              "startTime": "2026-11-20T10:00:00.5Z", "finishTime": "2026-11-20T10:01:30Z", "log": { "id": 12 } },
            { "id": "s1", "type": "Stage", "name": "Verify", "state": "completed", "result": "failed", "order": 1 },
            { "id": "t1", "parentId": "j1", "type": "Task", "name": "npm test", "state": "completed", "result": "failed", "log": { "id": 9 } }
        ] }"#,
    )
    .unwrap();
    let jobs = build_jobs(&job, &timeline);
    let shown: Vec<_> = jobs.iter().map(|job| (job.name.as_str(), job.status.as_str())).collect();
    assert_eq!(shown, [("Verify: Tests", "failed"), ("Release: Publish", "pending")]);
    assert_eq!((jobs[0].stage.as_str(), jobs[0].duration_secs), ("CI", Some(90.0)));
    assert_eq!(
        jobs[0].build,
        Some(BuildJob { check_id: "e2".to_owned(), build_id: Some(99), log_id: Some(12) })
    );
}

#[test]
fn a_log_line_loses_its_time_and_nothing_else() {
    assert_eq!(without_time("2026-11-20T10:00:00.1234567Z ##[section]Starting"), "##[section]Starting");
    assert_eq!(without_time("npm test"), "npm test");
}

#[test]
fn maps_threads_to_discussions() {
    let thread: AzThread = serde_json::from_str(
        r#"{
            "id": 3, "status": "active",
            "threadContext": { "filePath": "/src/a.ts", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 12, "offset": 5 } },
            "comments": [
                { "id": 1, "author": { "id": "22222222-2222-2222-2222-222222222222", "displayName": "Ada" }, "content": "Why?", "publishedDate": "2026-11-21T09:00:00Z", "commentType": "text" },
                { "id": 2, "author": { "displayName": "Bo" }, "content": "gone", "publishedDate": "2026-11-21T09:05:00Z", "commentType": "text", "isDeleted": true }
            ]
        }"#,
    )
    .unwrap();
    let discussion = discussion_of(&thread).unwrap();
    assert_eq!(discussion.id, "3");
    assert_eq!(discussion.notes.len(), 1);
    assert!(discussion.resolvable && !discussion.resolved);
    let position = discussion.notes[0].position.as_ref().unwrap();
    assert_eq!(position.new_path, "src/a.ts");
    assert_eq!(position.new_line, Some(12));
    assert!(!threads_resolved(std::slice::from_ref(&thread)));
    let pending = AzThread { status: "pending".to_owned(), ..thread.clone() };
    assert!(!discussion_of(&pending).unwrap().resolved);
    let unknown = AzThread { status: "unknown".to_owned(), ..thread.clone() };
    assert_eq!(discussion_of(&unknown).unwrap().status, None);
    let wont_fix = AzThread { status: "wontFix".to_owned(), ..thread };
    let discussion = discussion_of(&wont_fix).unwrap();
    assert!(discussion.resolved);
    assert_eq!(discussion.status, Some(ThreadStatus::WontFix));
    assert!(threads_resolved(&[wont_fix]));
}

#[test]
fn system_threads_have_nothing_to_resolve() {
    let thread: AzThread = serde_json::from_str(
        r#"{ "id": 1, "status": "unknown", "comments": [
            { "id": 1, "author": { "displayName": "Ada" }, "content": "Ada voted 10", "commentType": "system" } ] }"#,
    )
    .unwrap();
    let discussion = discussion_of(&thread).unwrap();
    assert!(discussion.notes[0].system);
    assert!(!discussion.resolvable);
    assert!(threads_resolved(&[thread]));
}

#[test]
fn builds_the_context_of_a_line_comment() {
    let position = CommentPosition {
        kind: PositionKind::Line,
        old_path: "src/a.ts".to_owned(),
        new_path: "src/a.ts".to_owned(),
        old_line: None,
        new_line: Some(7),
        start_line: Some(5),
        base_sha: String::new(),
        start_sha: String::new(),
        head_sha: String::new(),
    };
    let context = line_context(&position, 21).unwrap();
    assert_eq!(context["filePath"], "/src/a.ts");
    assert_eq!(context["rightFileStart"], json!({ "line": 5, "offset": 1 }));
    assert_eq!(context["rightFileEnd"], json!({ "line": 7, "offset": 21 }));
    // What Kensa writes reads back as the same lines.
    let back = position_in(&context.to_string());
    assert_eq!((back.new_line, back.start_line), (Some(7), Some(5)));
    let old_side = CommentPosition { new_line: None, old_line: Some(3), start_line: None, ..position };
    let context = line_context(&old_side, 1).unwrap();
    assert_eq!((&context["leftFileStart"]["line"], &context["leftFileEnd"]["line"]), (&json!(3), &json!(3)));
}

#[test]
fn a_suggestion_is_pushed_on_top_of_the_commit_it_was_built_from() {
    let push = file_push("feat/a", "abc", "src/a.ts", "new text", "Apply suggestion");
    assert_eq!(push["refUpdates"][0], json!({ "name": "refs/heads/feat/a", "oldObjectId": "abc" }));
    assert_eq!(push["commits"][0]["changes"][0]["item"]["path"], "/src/a.ts");
    assert_eq!(push["commits"][0]["changes"][0]["newContent"]["content"], "new text");
}

#[test]
fn a_line_ends_after_its_last_character() {
    assert_eq!(end_offset("one\r\nfour\n", 1), 4);
    assert_eq!(end_offset("one\r\nfour\n", 2), 5);
    assert_eq!(end_offset("one", 9), 1);
}

#[test]
fn builds_the_context_of_a_file_comment() {
    let position = CommentPosition {
        kind: PositionKind::File,
        old_path: "src/a.ts".to_owned(),
        new_path: "src/a.ts".to_owned(),
        old_line: None,
        new_line: Some(7),
        start_line: None,
        base_sha: String::new(),
        start_sha: String::new(),
        head_sha: String::new(),
    };
    let context = line_context(&position, 1).unwrap();
    assert_eq!(context["filePath"], "/src/a.ts");
    assert!(context.get("rightFileStart").is_none() && context.get("leftFileStart").is_none());
}

#[test]
fn reads_a_file_thread_as_a_position_without_lines() {
    let thread: AzThread = serde_json::from_str(
        r#"{ "id": 4, "status": "active", "threadContext": { "filePath": "/src/a.ts" },
             "comments": [ { "id": 1, "author": { "displayName": "Ada" }, "content": "whole file" } ] }"#,
    )
    .unwrap();
    let position = discussion_of(&thread).unwrap().notes[0].position.clone().unwrap();
    assert_eq!(position.new_path, "src/a.ts");
    assert!(position.new_line.is_none() && position.old_line.is_none());
}

#[test]
fn splits_the_draft_prefix() {
    assert_eq!(split_draft_title("Draft: Fix it"), ("Fix it", true));
    assert_eq!(split_draft_title("WIP - Fix it"), ("Fix it", true));
    assert_eq!(split_draft_title("Fix it"), ("Fix it", false));
    assert_eq!(split_draft_title("Drafting rules"), ("Drafting rules", false));
}

fn change(kind: &str, path: &str, original: Option<&str>) -> AzChange {
    serde_json::from_value(json!({
        "changeType": kind,
        "item": { "path": path },
        "originalPath": original,
    }))
    .unwrap()
}

#[test]
fn reads_change_types() {
    let (state, old, new) = classify(&change("edit", "/a.ts", None)).unwrap();
    assert_eq!((state, old.as_str(), new.as_str()), (FileState::Modified, "a.ts", "a.ts"));
    assert_eq!(classify(&change("add", "/a.ts", None)).unwrap().0, FileState::Added);
    assert_eq!(classify(&change("delete", "/a.ts", None)).unwrap().0, FileState::Deleted);
    let (state, old, new) = classify(&change("edit, rename", "/b.ts", Some("/a.ts"))).unwrap();
    assert_eq!((state, old.as_str(), new.as_str()), (FileState::Renamed, "a.ts", "b.ts"));
    assert!(classify(&change("delete, sourceRename", "/a.ts", None)).is_none());
    let folder: AzChange = serde_json::from_value(
        json!({ "changeType": "add", "item": { "path": "/src", "isFolder": true } }),
    )
    .unwrap();
    assert!(classify(&folder).is_none());
}

fn file(state: FileState, old: &str, new: &str, before: Option<&[u8]>, after: Option<&[u8]>) -> FileChange {
    FileChange {
        old_path: old.to_owned(),
        new_path: new.to_owned(),
        state,
        old: before.map(<[u8]>::to_vec),
        new: after.map(<[u8]>::to_vec),
    }
}

#[test]
fn builds_a_patch_for_a_modified_file() {
    let patch = build_patch(&[file(
        FileState::Modified,
        "a.txt",
        "a.txt",
        Some(b"one\ntwo\nthree\n"),
        Some(b"one\n2\nthree\n"),
    )]);
    assert_eq!(
        patch,
        "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n one\n-two\n+2\n three\n"
    );
}

#[test]
fn builds_a_patch_for_an_added_and_a_deleted_file() {
    let added = build_patch(&[file(FileState::Added, "n.txt", "n.txt", None, Some(b"hi\n"))]);
    assert_eq!(
        added,
        "diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1 @@\n+hi\n"
    );
    let deleted = build_patch(&[file(FileState::Deleted, "o.txt", "o.txt", Some(b"bye\n"), None)]);
    assert_eq!(
        deleted,
        "diff --git a/o.txt b/o.txt\ndeleted file mode 100644\n--- a/o.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n"
    );
}

#[test]
fn builds_a_patch_for_a_rename() {
    let same = build_patch(&[file(FileState::Renamed, "a.txt", "b.txt", Some(b"x\n"), Some(b"x\n"))]);
    assert_eq!(same, "diff --git a/a.txt b/b.txt\nrename from a.txt\nrename to b.txt\n");
    let edited = build_patch(&[file(FileState::Renamed, "a.txt", "b.txt", Some(b"x\n"), Some(b"y\n"))]);
    assert!(edited.contains("rename to b.txt\n--- a/a.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-x\n+y\n"));
}

#[test]
fn marks_binary_files() {
    let patch = build_patch(&[file(
        FileState::Modified,
        "i.png",
        "i.png",
        Some(&[0, 1, 2]),
        Some(&[0, 1, 3]),
    )]);
    assert_eq!(patch, "diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n");
}

#[test]
fn keeps_the_missing_newline_note() {
    let patch = build_patch(&[file(FileState::Modified, "a", "a", Some(b"x\n"), Some(b"x"))]);
    assert!(patch.contains("\\ No newline at end of file"));
}

#[test]
fn reads_each_vote_as_a_kind() {
    assert_eq!(vote_kind(10), VoteKind::Approved);
    assert_eq!(vote_kind(5), VoteKind::ApprovedWithSuggestions);
    assert_eq!(vote_kind(0), VoteKind::None);
    assert_eq!(vote_kind(-5), VoteKind::Waiting);
    assert_eq!(vote_kind(-10), VoteKind::Rejected);
    assert_eq!(vote_kind(3), VoteKind::None);
}

#[test]
fn lists_the_vote_of_each_person() {
    let mut pull = pull_from(PULL);
    pull.reviewers[1].is_required = true;
    let votes = reviewer_votes(&pull.reviewers);
    assert_eq!(votes[0].vote, VoteKind::ApprovedWithSuggestions);
    assert!(!votes[0].required);
    assert_eq!(votes[1].vote, VoteKind::Waiting);
    assert!(votes[1].required);
}

#[test]
fn reads_the_required_flag_from_azure() {
    let reviewer: AzReviewer = serde_json::from_str(
        r#"{ "id": "1", "displayName": "Bo", "vote": 10, "isRequired": true, "hasDeclined": false }"#,
    )
    .unwrap();
    assert!(reviewer.is_required);
}

#[test]
fn picks_the_strategy_the_merge_box_asked_for() {
    assert_eq!(MergeStrategy::from_options(false, None), MergeStrategy::NoFastForward);
    assert_eq!(MergeStrategy::from_options(true, None), MergeStrategy::Squash);
    assert_eq!(
        MergeStrategy::from_options(true, Some(RebaseMode::FastForward)),
        MergeStrategy::Rebase
    );
    assert_eq!(
        MergeStrategy::from_options(false, Some(RebaseMode::Merge)),
        MergeStrategy::RebaseMerge
    );
    assert_eq!(MergeStrategy::NoFastForward.name(), "noFastForward");
    assert_eq!(MergeStrategy::Squash.name(), "squash");
    assert_eq!(MergeStrategy::Rebase.name(), "rebase");
    assert_eq!(MergeStrategy::RebaseMerge.name(), "rebaseMerge");
    assert_eq!(
        completion_options(MergeStrategy::RebaseMerge, true, None),
        json!({
            "mergeStrategy": "rebaseMerge",
            "deleteSourceBranch": true,
            "transitionWorkItems": true
        })
    );
    assert_eq!(
        completion_options(MergeStrategy::Squash, false, Some("Fix (#1)\n\nWhy.")),
        json!({
            "mergeStrategy": "squash",
            "deleteSourceBranch": false,
            "transitionWorkItems": true,
            "mergeCommitMessage": "Fix (#1)\n\nWhy."
        })
    );
}

fn threads_fixture() -> Vec<AzThread> {
    serde_json::from_str(
        r#"[
            { "id": 1, "status": "active", "comments": [
                { "id": 1, "author": { "id": "a", "uniqueName": "ada@x.com" }, "content": "one", "publishedDate": "2026-11-21T09:00:00Z", "commentType": "text" },
                { "id": 2, "author": { "id": "b", "uniqueName": "bo@x.com" }, "content": "two", "publishedDate": "2026-11-21T10:00:00Z", "commentType": "text" },
                { "id": 3, "author": { "id": "c" }, "content": "gone", "publishedDate": "2026-11-21T12:00:00Z", "commentType": "text", "isDeleted": true } ] },
            { "id": 2, "status": "unknown", "comments": [
                { "id": 1, "author": { "id": "a" }, "content": "voted", "publishedDate": "2026-11-21T13:00:00Z", "commentType": "system" } ] },
            { "id": 3, "status": "active", "isDeleted": true, "comments": [
                { "id": 1, "author": { "id": "a" }, "content": "x", "publishedDate": "2026-11-21T14:00:00Z", "commentType": "text" } ] }
        ]"#,
    )
    .unwrap()
}

#[test]
fn counts_only_what_people_wrote() {
    assert_eq!(comment_count(&threads_fixture()), 2);
    assert_eq!(comment_count(&[]), 0);
}

#[test]
fn finds_who_wrote_the_newest_comment() {
    let list = threads_fixture();
    let author = newest_author(&list).unwrap();
    assert_eq!(author.unique_name, "bo@x.com");
    assert!(newest_author(&[]).is_none());
}

#[test]
fn schedules_changed_pulls_first_then_the_oldest_counts() {
    let jobs = vec![
        CountJob { changed: false, counted_at: Some(500) },
        CountJob { changed: false, counted_at: Some(100) },
        CountJob { changed: true, counted_at: Some(900) },
        CountJob { changed: false, counted_at: None },
        CountJob { changed: false, counted_at: Some(300) },
    ];
    // The changed one, the never counted one, then the oldest counts.
    assert_eq!(pick_counts(&jobs, 3), vec![2, 3, 1]);
    assert_eq!(pick_counts(&jobs, 99), vec![2, 3, 1, 4, 0]);
    assert!(pick_counts(&jobs, 0).is_empty());
    assert!(pick_counts(&[], 15).is_empty());
}

#[test]
fn round_robin_reaches_every_pull_request() {
    // 40 pulls and 15 per refresh: after three refreshes everyone was counted once.
    let mut counted: Vec<Option<i64>> = vec![None; 40];
    for clock in 1..=3 {
        let jobs: Vec<CountJob> =
            counted.iter().map(|at| CountJob { changed: false, counted_at: *at }).collect();
        for index in pick_counts(&jobs, COUNTS_PER_SYNC) {
            counted[index] = Some(clock);
        }
    }
    assert!(counted.iter().all(Option::is_some));
}

#[test]
fn saves_counts_under_stable_keys() {
    assert_eq!(count_key(7, 42), "threads:7:42");
    assert_eq!(count_owner(3), -1_000_003);
    let summary = ThreadSummary {
        comments: 5,
        mentioned: true,
        last_activity: "2026-11-21T13:00:00Z".to_owned(),
    };
    assert_eq!(decode_count(&encode_count(&summary, 1_700_000_000)), Some((summary, 1_700_000_000)));
    assert_eq!(decode_count("junk"), None);
    assert_eq!(decode_count("1:x"), None);
}

#[test]
fn the_last_activity_includes_votes_and_skips_deleted_threads() {
    assert_eq!(last_activity(&threads_fixture()), Some("2026-11-21T13:00:00Z"));
    assert_eq!(last_activity(&[]), None);
}

#[test]
fn a_mention_waits_until_the_user_answers() {
    let thread = |status: &str, comments: &str| -> Vec<AzThread> {
        serde_json::from_str(&format!(r#"[{{ "id": 1, "status": "{status}", "comments": [{comments}] }}]"#))
            .unwrap()
    };
    let asked = r#"{ "id": 1, "author": { "id": "b" }, "content": "@<11111111-1111-1111-1111-111111111111> ok?" }"#;
    let chat = r#"{ "id": 2, "author": { "id": "b" }, "content": "ping" }"#;
    let answer = format!(r#"{{ "id": 3, "author": {{ "id": "{ME}" }}, "content": "yes" }}"#);
    assert!(waits_on_mention(&thread("active", asked), ME));
    assert!(waits_on_mention(&thread("active", &format!("{asked}, {chat}")), ME));
    assert!(!waits_on_mention(&thread("active", &format!("{asked}, {answer}")), ME));
    assert!(!waits_on_mention(&thread("fixed", asked), ME));
    assert!(!waits_on_mention(&thread("active", chat), ME));
}

#[test]
fn reads_a_pull_request_found_by_number() {
    let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "", ME);
    assert_eq!(row.project_path, "Shop Front/web app");
    assert_eq!(row.iid, 42);
}

#[test]
fn adds_a_reviewer_with_no_vote_and_the_required_mark() {
    let call = reviewer_put("AB-12", 0, true);
    assert_eq!(call.method, Method::PUT);
    assert_eq!(call.path, "reviewers/AB-12");
    assert_eq!(call.body, Some(json!({ "vote": 0, "isRequired": true })));
}

#[test]
fn removes_a_reviewer_with_delete_and_no_body() {
    let call = reviewer_delete("33333333-3333-3333-3333-333333333333");
    assert_eq!(call.method, Method::DELETE);
    assert!(call.body.is_none());
}

#[test]
fn labels_are_posted_and_deleted_by_name() {
    assert_eq!(label_post("needs design").body, Some(json!({ "name": "needs design" })));
    let call = label_delete("needs design");
    assert_eq!(call.method, Method::DELETE);
    assert_eq!(call.path, "labels/needs%20design");
}

#[test]
fn diffs_labels_without_case() {
    let (add, remove) = label_diff(
        &["Bug".to_owned(), "ui".to_owned()],
        &["bug".to_owned(), "api".to_owned()],
    );
    assert_eq!(add, vec!["api".to_owned()]);
    assert_eq!(remove, vec!["ui".to_owned()]);
}

#[test]
fn finds_a_reviewer_by_id_sign_in_name_or_display_name() {
    let pull = pull_from(PULL);
    assert!(find_reviewer(&pull.reviewers, "BO@contoso.com").is_some());
    assert!(find_reviewer(&pull.reviewers, "33333333-3333-3333-3333-333333333333").is_some());
    assert!(find_reviewer(&pull.reviewers, "Bo").is_some());
    assert!(find_reviewer(&pull.reviewers, "nobody").is_none());
}

#[test]
fn reads_nulls_where_a_deleted_account_or_a_group_has_none() {
    let pull = pull_from(
        r#"{ "pullRequestId": 5, "status": "abandoned", "title": null, "description": null,
             "createdBy": null, "reviewers": null, "labels": null,
             "repository": { "name": "web", "project": { "id": "p1", "name": "Shop" } },
             "lastMergeSourceCommit": null, "completionOptions": null }"#,
    );
    assert_eq!(state_of(&pull.status), "closed");
    let row = row_of("https://dev.azure.com/contoso", 1, &pull, "", ME);
    assert_eq!(row.title, "");
    assert_eq!(row.head_sha, "");
    assert!(reviewer_votes(&pull.reviewers).is_empty());
}

#[test]
fn teams_come_after_people_in_the_votes() {
    let votes = reviewer_votes(&pull_from(PULL).reviewers);
    let teams: Vec<bool> = votes.iter().map(|entry| entry.team).collect();
    assert_eq!(teams, [false, false, true]);
}

#[test]
fn a_member_meets_the_rule_of_a_required_team() {
    let reviewers: Vec<AzReviewer> = serde_json::from_str(
        r#"[
            { "id": "TEAM-1", "displayName": "[Shop]\\Web", "vote": 10, "isContainer": true, "isRequired": true },
            { "id": "a", "displayName": "Ada", "vote": 10, "votedFor": [{ "id": "team-1", "displayName": "[Shop]\\Web" }] },
            { "id": "b", "displayName": "Bo", "vote": 10 }
        ]"#,
    )
    .unwrap();
    let evaluations: Vec<AzEvaluation> = serde_json::from_str(&format!(
        r#"[{{ "evaluationId": "e1", "status": "queued", "configuration": {{ "isBlocking": true,
            "type": {{ "id": "{POLICY_REQUIRED_REVIEWERS}" }},
            "settings": {{ "requiredReviewerIds": ["team-1"], "minimumApproverCount": 2 }} }} }}]"#
    ))
    .unwrap();
    let state = approval_state(&reviewers, &evaluations, ME, true);
    let rule = &state.rules[0];
    let names = |people: &[crate::providers::model::Person]| {
        people.iter().map(|person| person.name.clone()).collect::<Vec<_>>()
    };
    assert_eq!(names(&rule.eligible), ["Web"]);
    assert_eq!(names(&rule.approved_by), ["Ada"]);
    assert_eq!(rule.approvals_required, 2);
    assert!(!rule.approved);
}

#[test]
fn a_reviewer_with_null_fields_does_not_break_the_list() {
    let pull = pull_from(
        r#"{ "pullRequestId": 6, "repository": { "name": "r", "project": { "name": "p" } },
             "reviewers": [ { "id": null, "displayName": null, "uniqueName": null, "vote": null,
                              "isRequired": null, "isContainer": null } ] }"#,
    );
    assert_eq!(pull.reviewers.len(), 1);
    assert_eq!(reviewer_votes(&pull.reviewers)[0].vote, VoteKind::None);
}

#[test]
fn a_pull_request_from_a_fork_names_its_target_repository() {
    let pull = pull_from(
        r#"{ "pullRequestId": 8, "status": "active", "sourceRefName": "refs/heads/fix",
             "targetRefName": "refs/heads/main", "isDraft": true,
             "forkSource": { "repository": { "name": "web-fork" } },
             "repository": { "name": "web", "project": { "id": "p", "name": "Shop" } } }"#,
    );
    let row = row_of("https://dev.azure.com/contoso", 1, &pull, "", ME);
    assert_eq!(row.project_path, "Shop/web");
    assert!(row.draft);
    assert_eq!(row.source_branch, "fix");
}

#[test]
fn a_thread_without_comments_and_a_policy_without_configuration_still_parse() {
    let threads: List<AzThread> = serde_json::from_str(
        r#"{ "value": [ { "id": 1, "status": null, "comments": null },
                        { "id": 2, "comments": [ { "id": 1, "author": null, "content": null } ] } ] }"#,
    )
    .unwrap();
    assert!(discussion_of(&threads.value[0]).is_none());
    assert_eq!(discussion_of(&threads.value[1]).unwrap().notes.len(), 1);
    let policies: List<AzEvaluation> = serde_json::from_str(
        r#"{ "value": [ { "status": "approved", "configuration": null } ] }"#,
    )
    .unwrap();
    assert_eq!(policies.value.len(), 1);
}

#[test]
fn a_pull_request_with_no_iterations_has_no_base_commit() {
    let list: List<AzIteration> = serde_json::from_str(r#"{ "value": [] }"#).unwrap();
    assert!(list.value.into_iter().last().is_none());
}

#[test]
fn builds_the_branch_delete_and_reads_work_item_ids() {
    assert_eq!(
        branch_delete_body("feat/x", "abc123"),
        json!([{
            "name": "refs/heads/feat/x",
            "oldObjectId": "abc123",
            "newObjectId": "0000000000000000000000000000000000000000"
        }])
    );
    let answer = json!({ "value": [{ "id": "12", "url": "u" }, { "id": "x" }, { "id": "30" }] });
    assert_eq!(work_item_ids(&answer), vec![12, 30]);
    assert!(work_item_ids(&json!({})).is_empty());
}
