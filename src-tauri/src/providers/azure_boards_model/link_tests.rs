use serde_json::json;

use crate::providers::issues::IssueChange;

use super::delete::{
    delete_path, deleted_from, recycle_bin_details_path, recycle_bin_path, restore_body,
};
use super::history::{comment_from, events_from, typed_change};
use super::mentions::{
    branch_work_item_ids, mentioned_work_items, suggestion_candidates, SUGGESTION_CAP,
};
use super::people::me_from_connection;
use super::relations::{
    add_artifact_link_operation, artifact_link_index, commit_artifact_url, commit_work_item_ids,
    CommitLink, parse_relations, pull_request_artifact_url, pull_work_item_ids, PullRequestLink,
    remove_relation_operation,
};
use super::work_items::attachment_markdown;

#[test]
fn reads_relations() {
    let item = json!({"relations": [
        {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://dev.azure.com/o/_apis/wit/workItems/7"},
        {"rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://dev.azure.com/o/_apis/wit/workItems/50"},
        {"rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://dev.azure.com/o/_apis/wit/workItems/51"},
        {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/proj-guid%2Frepo-guid%2F123", "attributes": {"name": "Pull Request"}},
        {"rel": "ArtifactLink", "url": "vstfs:///Git/Commit/a%2Fb%2Fc"},
        {"rel": "AttachedFile", "url": "https://x"}
    ]});
    let relations = parse_relations(&item);
    assert_eq!(relations.parent, Some(7));
    assert_eq!(relations.children, [50, 51]);
    assert_eq!(
        relations.pull_requests,
        [PullRequestLink { project_id: "proj-guid".to_owned(), repo_id: "repo-guid".to_owned(), id: 123 }]
    );
}

#[test]
fn maps_comments_in_both_formats() {
    let html = json!({"id": 50, "text": "<div>Hi <b>there</b></div>", "createdDate": "2026-11-01T10:00:00.97Z",
        "modifiedDate": "2026-11-01T10:00:00.99Z", "createdBy": {"displayName": "Ada"}});
    let comment = comment_from(&html).unwrap();
    assert_eq!(comment.id, "50");
    assert_eq!(comment.body, "Hi **there**");
    assert!(!comment.edited);
    let markdown = json!({"commentId": 51, "format": "markdown", "text": "**x**",
        "createdDate": "2026-11-01T10:00:00Z", "modifiedDate": "2026-11-02T10:00:00Z"});
    let comment = comment_from(&markdown).unwrap();
    assert_eq!(comment.body, "**x**");
    assert!(comment.edited);
    assert_eq!(comment.author.name, "Unknown");
}

#[test]
fn maps_updates_to_typed_events() {
    let updates = json!({"value": [
        {"id": 1, "rev": 1, "revisedBy": {"displayName": "Ada"}, "fields": {"System.State": {"newValue": "New"}}},
        {"id": 2, "rev": 2, "revisedDate": "2026-11-02T00:00:00Z",
         "revisedBy": {"displayName": "Ada", "id": "g1", "uniqueName": "ada@x"},
         "fields": {
            "System.State": {"oldValue": "New", "newValue": "Active"},
            "System.AssignedTo": {"newValue": {"displayName": "Bob", "id": "g2"}},
            "System.Rev": {"oldValue": 1, "newValue": 2},
            "System.ChangedDate": {"oldValue": "2026-11-01T00:00:00Z", "newValue": "2026-11-02T01:00:00Z"},
            "System.Title": {"oldValue": "Same", "newValue": "Same"},
            "Microsoft.VSTS.Common.Priority": {"oldValue": 3, "newValue": 2},
            "System.Tags": {"oldValue": "web; old", "newValue": "web; bug"}
         }}
    ]});
    let events = events_from(&updates);
    assert_eq!(events.len(), 4);
    assert!(matches!(&events[0].change, IssueChange::State { from, to }
        if from.as_deref() == Some("New") && to.as_deref() == Some("Active")));
    assert_eq!(events[0].at, "2026-11-02T01:00:00Z");
    assert_eq!(events[0].id, "2-state");
    assert!(matches!(&events[1].change, IssueChange::Assignee { from: None, to: Some(person) } if person.name == "Bob"));
    assert!(matches!(events[2].change, IssueChange::Priority { from: 3, to: 2 }));
    assert!(matches!(&events[3].change, IssueChange::Labels { added, removed }
        if added == &["bug"] && removed == &["old"]));
}

#[test]
fn a_change_that_changes_nothing_is_not_an_event() {
    let same_person = json!({"oldValue": {"displayName": "Bob", "id": "g2"}, "newValue": {"displayName": "Bob B.", "id": "g2"}});
    assert!(typed_change("System.AssignedTo", &same_person).is_none());
    let same_tags = json!({"oldValue": "a; b", "newValue": "b ; a"});
    assert!(typed_change("System.Tags", &same_tags).is_none());
    let unset = json!({"oldValue": 9, "newValue": null});
    assert!(typed_change("Microsoft.VSTS.Common.Priority", &unset).is_none());
    assert!(typed_change("System.Rank", &json!({"oldValue": 1, "newValue": 2})).is_none());
    // Priority removed is a change to "none".
    let removed = json!({"oldValue": 2, "newValue": null});
    assert!(matches!(
        typed_change("Microsoft.VSTS.Common.Priority", &removed).unwrap().1,
        IssueChange::Priority { from: 2, to: 0 }
    ));
}

#[test]
fn reads_the_signed_in_person_and_builds_attachment_markdown() {
    let answer = json!({"authenticatedUser": {
        "id": "g1", "providerDisplayName": "Ada Lovelace",
        "properties": {"Account": {"$type": "System.String", "$value": "ada@example.com"}}}});
    let me = me_from_connection(&answer).unwrap();
    assert_eq!((me.id.as_str(), me.username.as_str()), ("g1", "ada@example.com"));
    assert!(me_from_connection(&json!({})).is_none());
    assert_eq!(attachment_markdown("shot.PNG", "https://x/a"), "![shot.PNG](https://x/a)");
    assert_eq!(attachment_markdown("report [v2].pdf", "https://x/b"), "[report v2.pdf](https://x/b)");
}

#[test]
fn reads_commit_relations() {
    let item = json!({"relations": [
        {"rel": "ArtifactLink", "url": "vstfs:///Git/Commit/p1%2Fr1%2Fabc123", "attributes": {"name": "Fixed in Commit"}},
        {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/p1%2Fr1%2F9"}
    ]});
    let relations = parse_relations(&item);
    assert_eq!(
        relations.commits,
        [CommitLink { project_id: "p1".to_owned(), repo_id: "r1".to_owned(), sha: "abc123".to_owned() }]
    );
    assert_eq!(relations.pull_requests.len(), 1);
}

#[test]
fn builds_artifact_link_operations() {
    let url = pull_request_artifact_url("p", "r", 12);
    assert_eq!(url, "vstfs:///Git/PullRequestId/p%2Fr%2F12");
    assert_eq!(commit_artifact_url("p", "r", "abc"), "vstfs:///Git/Commit/p%2Fr%2Fabc");
    let op = add_artifact_link_operation(&url, "Pull Request");
    assert_eq!(op["op"], "add");
    assert_eq!(op["path"], "/relations/-");
    assert_eq!(op["value"]["rel"], "ArtifactLink");
    assert_eq!(op["value"]["url"], url);
    assert_eq!(op["value"]["attributes"]["name"], "Pull Request");
    assert_eq!(remove_relation_operation(3), json!({"op": "remove", "path": "/relations/3"}));
}

#[test]
fn a_pull_link_reads_back_what_was_written() {
    let url = pull_request_artifact_url("proj-guid", "repo-guid", 77);
    let item = json!({"relations": [add_artifact_link_operation(&url, "Pull Request")["value"].clone()]});
    let links = parse_relations(&item).pull_requests;
    assert_eq!(links.len(), 1);
    assert_eq!(links[0].id, 77);
    assert_eq!(links[0].repo_id, "repo-guid");
}

#[test]
fn finds_the_relation_to_remove() {
    let item = json!({"relations": [
        {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://x/_apis/wit/workItems/7"},
        {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/P%2FR%2F5"},
        {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/P%2FR%2F12"}
    ]});
    assert_eq!(artifact_link_index(&item, "vstfs:///Git/PullRequestId/p%2fr%2f12"), Some(2));
    assert_eq!(artifact_link_index(&item, "vstfs:///Git/PullRequestId/P%2FR%2F99"), None);
    assert_eq!(artifact_link_index(&json!({}), "x"), None);
}

#[test]
fn reads_work_item_ids_of_pulls_and_commits() {
    let pull = json!({"count": 3, "value": [
        {"id": "12", "url": "https://x/_apis/wit/workItems/12"},
        {"id": "13"}, {"id": "12"}
    ]});
    assert_eq!(pull_work_item_ids(&pull), [12, 13]);
    let commits = json!({"value": [
        {"commitId": "a", "workItems": [{"id": "5"}, {"id": "6"}]},
        {"commitId": "b"}
    ]});
    assert_eq!(commit_work_item_ids(&commits), [5, 6]);
}

#[test]
fn finds_mentioned_work_items() {
    assert_eq!(mentioned_work_items("Fixes #12"), [12]);
    assert_eq!(mentioned_work_items("#12 first thing"), [12]);
    assert_eq!(mentioned_work_items("See AB#34 and ab#35."), [34, 35]);
    assert_eq!(mentioned_work_items("Fixes #12, #13 and (#14)"), [12, 13, 14]);
    assert_eq!(mentioned_work_items("#12 and #12 again"), [12]);
}

#[test]
fn finds_work_items_in_branch_names() {
    assert_eq!(branch_work_item_ids("feature/1234-new-login"), [1234]);
    assert_eq!(branch_work_item_ids("users/ana/bug-512"), [512]);
    assert_eq!(branch_work_item_ids("1234_fix"), [1234]);
    assert_eq!(branch_work_item_ids("feat/101-and-202-and-101"), [101, 202]);
    assert!(branch_work_item_ids("release/v2.10").is_empty());
    assert!(branch_work_item_ids("step-1").is_empty());
    assert!(branch_work_item_ids("fix/12345678").is_empty());
    assert!(branch_work_item_ids("abc123").is_empty());
    assert!(branch_work_item_ids("hotfix/2026-11-20").is_empty());
    assert!(branch_work_item_ids("hotfix/20261120-cleanup").is_empty());
    assert_eq!(branch_work_item_ids("hotfix/2026-11-20-bug-4411"), [4411]);
}

#[test]
fn candidates_come_from_text_commits_and_branch_without_repeats() {
    let commits = vec!["Fix retry\n\nRelated work items: #7, #8".to_owned(), "More #7".to_owned()];
    let found = suggestion_candidates("Retry (#5)", "Closes AB#6", &commits, "feat/900-retry", &[8]);
    assert_eq!(found, [5, 6, 7, 900]);
}

#[test]
fn candidates_are_capped() {
    let text: String = (1..=30).map(|n| format!("#{n} ")).collect();
    assert_eq!(suggestion_candidates(&text, "", &[], "", &[]).len(), SUGGESTION_CAP);
    assert!(suggestion_candidates("", "", &[], "main", &[]).is_empty());
}

#[test]
fn ignores_what_is_not_a_mention() {
    assert!(mentioned_work_items("# Title\n## Second\n### 3").is_empty());
    assert!(mentioned_work_items("https://example.com/page#12").is_empty());
    assert!(mentioned_work_items("color #fff, id#12, abc#12, a&#38;b").is_empty());
    assert!(mentioned_work_items("#12abc and #1_2 and ##12").is_empty());
    assert!(mentioned_work_items("`#12` inline").is_empty());
    assert!(mentioned_work_items("```\nfix #12\n```\n~~~\n#13\n~~~").is_empty());
    assert!(mentioned_work_items("#0 and #1234567890").is_empty());
    assert_eq!(mentioned_work_items("```\n#1\n```\nafter #2"), [2]);
}

#[test]
fn delete_goes_to_the_recycle_bin_unless_destroy_is_set() {
    assert_eq!(
        delete_path("Shop & Co", 42, false, "7.1"),
        "Shop%20%26%20Co/_apis/wit/workitems/42?api-version=7.1"
    );
    assert_eq!(
        delete_path("Shop", 42, true, "7.1"),
        "Shop/_apis/wit/workitems/42?destroy=true&api-version=7.1"
    );
}

#[test]
fn restore_and_recycle_bin_requests_are_built() {
    assert_eq!(restore_body(), json!({ "IsDeleted": false }));
    assert_eq!(
        recycle_bin_path("Shop", Some(7), "7.1"),
        "Shop/_apis/wit/recyclebin/7?api-version=7.1"
    );
    assert_eq!(recycle_bin_path("Shop", None, "7.1"), "Shop/_apis/wit/recyclebin?api-version=7.1");
    assert_eq!(
        recycle_bin_details_path("Shop", &[3, 9], "7.1"),
        "Shop/_apis/wit/recyclebin?ids=3,9&api-version=7.1"
    );
}

#[test]
fn reads_deleted_items_from_a_detail_answer() {
    let answer = json!({ "count": 3, "value": [
        {
            "id": 12, "name": "Old login bug", "type": "Bug", "project": "Shop",
            "deletedBy": "Sam Rivera <sam@example.com>", "deletedDate": "2026-11-30T09:00:00Z"
        },
        {
            "id": "13", "name": "Second", "type": "Task",
            "deletedBy": { "displayName": "Alex Kim" }, "deletedDate": "2026-11-29T09:00:00Z"
        },
        { "id": 14, "code": 200 }
    ]});
    let found = deleted_from(1, "Fallback", &answer);
    // The entry with no title is left out.
    assert_eq!(found.len(), 2);
    assert_eq!(found[0].key, "#12");
    assert_eq!(found[0].project, "Shop");
    assert_eq!(found[0].deleted_by.as_deref(), Some("Sam Rivera"));
    assert_eq!(found[1].id, 13);
    assert_eq!(found[1].project, "Fallback");
    assert_eq!(found[1].deleted_by.as_deref(), Some("Alex Kim"));
    assert!(deleted_from(1, "Shop", &json!({ "count": 0, "value": [] })).is_empty());
}

#[test]
fn a_list_that_names_only_ids_reads_no_item_but_gives_the_ids() {
    let answer = json!({ "count": 2, "value": [
        { "id": 21, "url": "https://dev.azure.com/o/p/_apis/wit/recycleBin/21" },
        { "id": 22, "url": "https://dev.azure.com/o/p/_apis/wit/recycleBin/22" }
    ]});
    assert!(deleted_from(1, "Shop", &answer).is_empty());
    assert_eq!(pull_work_item_ids(&answer), [21, 22]);
}

#[test]
fn reads_one_deleted_item_with_its_resource() {
    let answer = json!({
        "id": 31, "code": 200, "name": "Fix the footer", "type": "Task", "project": "Shop",
        "deletedBy": "Sam Rivera <sam@example.com>", "deletedDate": "2026-12-01T08:30:00Z",
        "resource": { "id": 31, "fields": { "System.Title": "Fix the footer" } }
    });
    let found = deleted_from(4, "Fallback", &answer);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].instance_id, 4);
    assert_eq!(found[0].id, 31);
    assert_eq!(found[0].title, "Fix the footer");
    assert_eq!(found[0].deleted_at, "2026-12-01T08:30:00Z");
    // A read that failed names no title and no item.
    assert!(deleted_from(4, "Shop", &json!({ "id": 32, "code": 404 })).is_empty());
    assert!(deleted_from(4, "Shop", &json!(null)).is_empty());
}

#[test]
fn restore_and_destroy_share_the_item_path_of_the_bin() {
    // Restore is a PATCH with the body, Delete permanently is a DELETE with none. Both name the
    // same address, and the project is encoded.
    let path = recycle_bin_path("Shop & Co", Some(8), "7.1");
    assert_eq!(path, "Shop%20%26%20Co/_apis/wit/recyclebin/8?api-version=7.1");
    assert_ne!(path, delete_path("Shop & Co", 8, true, "7.1"));
    assert_eq!(restore_body().to_string(), r#"{"IsDeleted":false}"#);
}
