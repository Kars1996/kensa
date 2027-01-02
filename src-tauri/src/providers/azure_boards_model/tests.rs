use serde_json::{json, Value};

use crate::providers::issues::{
    Field, IssueFilter, IssueLink, IssueLinkKind, IssuePatch, IssuePerson, IssueScope, IssueState, NewIssue,
    RequestState, ReviewerTally, StatusCategory,
};

use super::fields::{DESCRIPTION, text_of};
use super::patch::{create_operations, patch_needs_item, patch_operations};
use super::people::{assignee_value, is_identity_id, person_from};
use super::relations::parse_relations;
use super::states::{
    category_from_azure, category_from_name, category_in, closed_names, priority_from_azure,
    done_state, state_operation, states_from,
};
use super::wiql::{
    build_wiql, iteration_paths_from, narrow_ids_wiql, order_ids_wiql, page_of, saved_queries_from,
    team_wiql_path, teams_from, union_ids, wiql_ids,
};
use super::work_items::{
    estimate_field, issue_from, request_state_of,
    reviewer_tally, state_of_requests,
};

fn filter(scope: IssueScope) -> IssueFilter {
    IssueFilter {
        scope,
        saved_query: None,
        query: None,
        project: None,
        include_closed: true,
        states: Vec::new(),
        assignees: Vec::new(),
        labels: Vec::new(),
        priorities: Vec::new(),
        limit: 0,
        offset: 0,
    }
}

fn work_item() -> Value {
    json!({
        "id": 42,
        "fields": {
            "System.Id": 42,
            "System.Title": "Fix login",
            "System.State": "Active",
            "System.WorkItemType": "Bug",
            "System.TeamProject": "Shop & Co",
            "System.AssignedTo": {
                "displayName": "Ada Lovelace",
                "uniqueName": "ada@example.com",
                "id": "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff",
                "imageUrl": "https://dev.azure.com/o/_apis/GraphProfile/MemberAvatars/x"
            },
            "System.Tags": "web; urgent ;",
            "System.IterationPath": "Shop & Co\\Sprint 5",
            "System.Parent": 7,
            "System.CommentCount": 3,
            "Microsoft.VSTS.Common.Priority": 1,
            "Microsoft.VSTS.Scheduling.Effort": 5.0,
            "System.CreatedDate": "2026-11-01T10:00:00Z",
            "System.ChangedDate": "2026-11-20T10:00:00Z",
            "System.Description": "<div>Cannot <b>sign in</b></div>"
        }
    })
}

#[test]
fn maps_azure_state_categories() {
    assert_eq!(category_from_azure("Proposed", "New"), StatusCategory::Backlog);
    assert_eq!(category_from_azure("Proposed", "To Do"), StatusCategory::Todo);
    assert_eq!(category_from_azure("Proposed", "Approved"), StatusCategory::Todo);
    assert_eq!(category_from_azure("InProgress", "Active"), StatusCategory::Started);
    assert_eq!(category_from_azure("Resolved", "Resolved"), StatusCategory::Started);
    assert_eq!(category_from_azure("Completed", "Closed"), StatusCategory::Done);
    assert_eq!(category_from_azure("Removed", "Removed"), StatusCategory::Canceled);
    assert_eq!(category_from_name("Closed"), StatusCategory::Done);
    assert_eq!(category_from_name("Whatever"), StatusCategory::Started);
}

#[test]
fn reads_states_of_a_type() {
    let answer = json!({"value": [
        {"name": "New", "color": "b2b2b2", "category": "Proposed"},
        {"name": "Closed", "color": "339933", "category": "Completed"}
    ]});
    let states = states_from(&answer);
    assert_eq!(states.len(), 2);
    assert_eq!(category_in(&states, "closed"), StatusCategory::Done);
    assert_eq!(category_in(&states, "Unlisted"), StatusCategory::Started);
}

#[test]
fn maps_priority() {
    assert_eq!(priority_from_azure(&json!(1)), 1);
    assert_eq!(priority_from_azure(&json!(4)), 4);
    assert_eq!(priority_from_azure(&json!(0)), 0);
    assert_eq!(priority_from_azure(&json!(9)), 0);
    assert_eq!(priority_from_azure(&Value::Null), 0);
}

#[test]
fn maps_a_work_item_to_an_issue() {
    let states = vec![IssueState { name: "Active".to_owned(), category: StatusCategory::Started }];
    let issue = issue_from(3, "https://dev.azure.com/o", &work_item(), &states).unwrap();
    assert_eq!(issue.key, "#42");
    assert_eq!(issue.project, "Shop & Co");
    assert_eq!(issue.kind, "Bug");
    assert_eq!(issue.priority, 1);
    assert_eq!(issue.category, StatusCategory::Started);
    assert_eq!(issue.parent_id, Some(7));
    assert_eq!(issue.estimate, Some(5.0));
    assert_eq!(issue.comment_count, 3);
    assert_eq!(issue.child_count, None);
    assert_eq!(issue.labels.iter().map(|l| l.name.as_str()).collect::<Vec<_>>(), ["web", "urgent"]);
    assert_eq!(issue.web_url, "https://dev.azure.com/o/Shop%20%26%20Co/_workitems/edit/42");
    let assignee = issue.assignee.unwrap();
    assert_eq!(assignee.id, "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff");
    assert_eq!(assignee.avatar_url, None);
    assert_eq!(text_of(&work_item(), DESCRIPTION), "Cannot **sign in**");
}

#[test]
fn reads_people_in_both_shapes_and_public_avatars() {
    let person = person_from(&json!("Ada Lovelace <ada@example.com>")).unwrap();
    assert_eq!(person.username, "ada@example.com");
    let avatar = person_from(&json!({"displayName": "B", "imageUrl": "https://cdn.example.com/b.png"}));
    assert_eq!(avatar.unwrap().avatar_url.as_deref(), Some("https://cdn.example.com/b.png"));
    assert!(person_from(&Value::Null).is_none());
}

fn person(id: &str, name: &str, username: &str) -> IssuePerson {
    IssuePerson { id: id.to_owned(), name: name.to_owned(), username: username.to_owned(), avatar_url: None }
}

#[test]
fn an_identity_id_becomes_the_sign_in_name_for_assigned_to() {
    // The exact id Azure refused as "an unknown identity".
    let id = "292f8b2f-1b67-6dc2-967d-925930be74ae";
    assert!(is_identity_id(id));
    assert!(!is_identity_id("ada@example.com"));
    let people = vec![person(id, "Ada Lovelace", "ada@example.com"), person("x", "Bob", "bob@example.com")];
    assert_eq!(assignee_value(id, &people), "ada@example.com");
    assert_eq!(assignee_value(&id.to_uppercase(), &people), "ada@example.com");
    // No sign-in name: the display name stands in. Unknown ids and names pass through.
    let nameless = vec![person(id, "Ada Lovelace", "")];
    assert_eq!(assignee_value(id, &nameless), "Ada Lovelace");
    assert_eq!(assignee_value(id, &[]), id);
    assert_eq!(assignee_value("ada@example.com", &people), "ada@example.com");
    let patch = IssuePatch { assignee_id: Field::Set(assignee_value(id, &people)), ..Default::default() };
    let ops = patch_operations(&patch, ORG, None);
    assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": "ada@example.com"}));
}

#[test]
fn sprint_queries_run_at_team_level_with_encoded_names() {
    assert_eq!(
        team_wiql_path("Bob's App", "Core Team/A", 5000),
        "Bob%27s%20App/Core%20Team%2FA/_apis/wit/wiql?$top=5000&api-version=7.1"
    );
    let answer = json!({"value": [
        {"id": "t1", "name": "Core Team", "projectName": "Shop", "projectId": "p1"},
        {"id": "t1", "name": "Core Team", "projectName": "Shop", "projectId": "p1"},
        {"id": "t2", "name": "Ops", "projectName": "Infra", "projectId": "p2"},
        {"id": "t3", "name": "Broken"}
    ]});
    let both = [("Shop".to_owned(), "Core Team".to_owned()), ("Infra".to_owned(), "Ops".to_owned())];
    assert_eq!(teams_from(&answer, None), both);
    assert_eq!(teams_from(&answer, Some("infra")), [("Infra".to_owned(), "Ops".to_owned())]);
}

#[test]
fn the_ids_of_several_teams_are_united_without_repeats() {
    let lists = vec![vec![1, 2, 3], vec![9, 2, 8, 7], Vec::new()];
    assert_eq!(union_ids(&lists), [1, 9, 2, 3, 8, 7]);
    assert!(union_ids(&[]).is_empty());
    assert_eq!(
        order_ids_wiql(&[4, 5]),
        "SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN (4, 5) ORDER BY [System.ChangedDate] DESC"
    );
    let answer = json!({"value": [{"path": "Shop\\Sprint 4"}, {"name": "no path"}]});
    assert_eq!(iteration_paths_from(&answer), ["Shop\\Sprint 4"]);
}

#[test]
fn builds_wiql_per_scope() {
    let wiql = |scope: IssueScope| build_wiql(&filter(scope), &[], None);
    assert!(wiql(IssueScope::Assigned).contains("WHERE [System.AssignedTo] = @Me ORDER BY [System.ChangedDate] DESC"));
    assert!(wiql(IssueScope::Created).contains("[System.CreatedBy] = @Me"));
    assert!(wiql(IssueScope::Sprint).contains("[System.IterationPath] = @CurrentIteration"));
    assert!(wiql(IssueScope::Recent).contains("[System.ChangedDate] >= @Today - 14"));
    assert!(wiql(IssueScope::All).contains("[System.Id] > 0"));
}

#[test]
fn the_scope_has_the_names_the_screens_send() {
    let scope: IssueScope = serde_json::from_str("\"sprint\"").unwrap();
    assert_eq!(scope, IssueScope::Sprint);
    assert!(serde_json::from_str::<IssueScope>("\"bogus\"").is_err());
}

#[test]
fn wiql_filters_project_search_closed_and_sprint_paths() {
    let mut query = filter(IssueScope::Sprint);
    query.project = Some("Bob's App".to_owned());
    query.query = Some("log'in".to_owned());
    query.include_closed = false;
    let closed = vec!["Closed".to_owned(), "Removed".to_owned()];
    let paths = vec!["App\\Sprint 5".to_owned()];
    let wiql = build_wiql(&query, &closed, Some(&paths));
    assert_eq!(
        wiql,
        "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = 'Bob''s App' AND ([System.IterationPath] UNDER 'App\\Sprint 5') AND [System.State] NOT IN ('Closed', 'Removed') AND [System.Title] CONTAINS 'log''in' ORDER BY [System.ChangedDate] DESC"
    );
}

#[test]
fn wiql_filters_state_assignee_label_and_priority_on_the_host() {
    let mut query = filter(IssueScope::All);
    query.states = vec!["Active".to_owned(), "New".to_owned()];
    query.assignees = vec!["ada@example.com".to_owned(), String::new()];
    query.labels = vec!["bug".to_owned(), "it's".to_owned()];
    query.priorities = vec![1, 0, 2];
    let wiql = build_wiql(&query, &[], None);
    assert!(wiql.contains("[System.State] IN ('Active', 'New')"));
    assert!(wiql.contains("([System.AssignedTo] IN ('ada@example.com') OR [System.AssignedTo] = '')"));
    assert!(wiql.contains("([System.Tags] CONTAINS 'bug' OR [System.Tags] CONTAINS 'it''s')"));
    assert!(wiql.contains("([Microsoft.VSTS.Common.Priority] IN (1, 2) OR [Microsoft.VSTS.Common.Priority] = '')"));
    // Empty filters add nothing.
    let plain = build_wiql(&filter(IssueScope::All), &[], None);
    assert!(!plain.contains("System.State") && !plain.contains("Tags") && !plain.contains("Priority"));
}

#[test]
fn closed_states_come_from_the_categories_of_the_process() {
    let states = vec![
        IssueState { name: "Active".to_owned(), category: StatusCategory::Started },
        IssueState { name: "Shipped".to_owned(), category: StatusCategory::Done },
        IssueState { name: "closed".to_owned(), category: StatusCategory::Done },
        IssueState { name: "Wont Fix".to_owned(), category: StatusCategory::Canceled },
    ];
    let names = closed_names(&states);
    assert!(names.contains(&"Shipped".to_owned()) && names.contains(&"Wont Fix".to_owned()));
    assert!(!names.contains(&"Active".to_owned()));
    // The default "Closed" is kept once, whatever its case.
    assert_eq!(names.iter().filter(|name| name.eq_ignore_ascii_case("closed")).count(), 1);
}

#[test]
fn pages_are_cut_from_the_ids() {
    let ids: Vec<i32> = (1..=450).collect();
    assert_eq!(page_of(&ids, 0, 0).len(), 200);
    assert_eq!(page_of(&ids, 200, 200), &ids[200..400]);
    assert_eq!(page_of(&ids, 400, 200).len(), 50);
    assert!(page_of(&ids, 900, 200).is_empty());
    // No page is longer than the largest page.
    assert_eq!(page_of(&ids, 0, 10_000).len(), 400);
    assert_eq!(page_of(&ids, 0, 5).len(), 5);
}

#[test]
fn reads_ids_from_a_wiql_answer() {
    let answer = json!({"workItems": [{"id": 5, "url": "x"}, {"id": 9, "url": "y"}]});
    assert_eq!(wiql_ids(&answer), [5, 9]);
    assert!(wiql_ids(&json!({})).is_empty());
    let tree = json!({"queryType": "tree", "workItemRelations": [
        {"rel": null, "source": null, "target": {"id": 4}},
        {"rel": "System.LinkTypes.Hierarchy-Forward", "source": {"id": 4}, "target": {"id": 6}},
        {"rel": "System.LinkTypes.Hierarchy-Forward", "source": {"id": 5}, "target": {"id": 6}}
    ]});
    assert_eq!(wiql_ids(&tree), [4, 6]);
    let open = IssueFilter { include_closed: false, ..filter(IssueScope::Assigned) };
    let narrowed = narrow_ids_wiql(&open, &["Done".to_owned()], &[4, 6]);
    assert!(narrowed.contains("WHERE [System.Id] IN (4, 6) AND [System.State] NOT IN ('Done')"));
}

#[test]
fn lists_saved_queries_and_the_folders_still_to_read() {
    let items = json!([
        {"id": "a", "name": "Shared Queries", "path": "Shared Queries", "isFolder": true, "hasChildren": true,
         "children": [
            {"id": "b", "name": "Bugs", "path": "Shared Queries/Bugs"},
            {"id": "c", "name": "Team", "path": "Shared Queries/Team", "isFolder": true, "hasChildren": true},
            {"id": "d", "name": "Empty", "path": "Shared Queries/Empty", "isFolder": true}
         ]}
    ]);
    let (queries, unread) = saved_queries_from("P", items.as_array().unwrap());
    assert_eq!(queries.len(), 1);
    assert_eq!((queries[0].name.as_str(), queries[0].folder.as_str()), ("Bugs", "Shared Queries"));
    assert_eq!(unread, ["c"]);
}

const ORG: &str = "https://dev.azure.com/o";

#[test]
fn builds_a_patch() {
    let patch = IssuePatch {
        title: Some("New".to_owned()),
        description: Some("**hi**".to_owned()),
        state: Some("Active".to_owned()),
        assignee_id: Field::Set("ada@example.com".to_owned()),
        priority: Field::Set(2),
        labels: Some(vec!["a".to_owned(), "b".to_owned()]),
        iteration: Field::Set("P\\S1".to_owned()),
        ..Default::default()
    };
    let ops = patch_operations(&patch, ORG, None);
    assert_eq!(ops.len(), 7);
    assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.Title", "value": "New"}));
    assert_eq!(ops[1]["value"], "<p><strong>hi</strong></p>");
    assert_eq!(ops[3], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": "ada@example.com"}));
    assert_eq!(ops[5]["value"], "a; b");
    assert!(patch_operations(&IssuePatch::default(), ORG, None).is_empty());
}

#[test]
fn a_field_says_whether_to_keep_clear_or_set() {
    // Nothing sent keeps everything. A clear and a set both name themselves.
    let kept: IssuePatch = serde_json::from_str("{}").unwrap();
    assert_eq!(kept.priority, Field::Keep);
    let patch: IssuePatch = serde_json::from_str(
        r#"{"assigneeId": {"op": "clear"}, "priority": {"op": "set", "value": 3}, "estimate": {"op": "keep"}}"#,
    )
    .unwrap();
    assert_eq!(patch.assignee_id, Field::Clear);
    assert_eq!(patch.priority, Field::Set(3));
    assert_eq!(patch.estimate, Field::Keep);
    let ops = patch_operations(&patch, ORG, None);
    assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": ""}));
    let none = IssuePatch { priority: Field::Clear, ..Default::default() };
    assert_eq!(
        patch_operations(&none, ORG, None),
        [json!({"op": "remove", "path": "/fields/Microsoft.VSTS.Common.Priority"})]
    );
    // Priority 0 is a value of its own now, not a way to clear.
    let zero = IssuePatch { priority: Field::Set(0), ..Default::default() };
    assert_eq!(patch_operations(&zero, ORG, None)[0]["op"], "add");
}

#[test]
fn the_estimate_goes_to_the_field_the_process_uses() {
    assert_eq!(estimate_field(&work_item()), "Microsoft.VSTS.Scheduling.Effort");
    let story = json!({"fields": {"System.WorkItemType": "User Story"}});
    assert_eq!(estimate_field(&story), "Microsoft.VSTS.Scheduling.StoryPoints");
    let requirement = json!({"fields": {"System.WorkItemType": "Requirement"}});
    assert_eq!(estimate_field(&requirement), "Microsoft.VSTS.Scheduling.Size");
    let task = json!({"fields": {"System.WorkItemType": "Task"}});
    assert_eq!(estimate_field(&task), "Microsoft.VSTS.Scheduling.Effort");
    let set = IssuePatch { estimate: Field::Set(8.0), ..Default::default() };
    assert!(patch_needs_item(&set));
    let ops = patch_operations(&set, ORG, Some(&story));
    assert_eq!(ops, [json!({"op": "add", "path": "/fields/Microsoft.VSTS.Scheduling.StoryPoints", "value": 8.0})]);
    let clear = IssuePatch { estimate: Field::Clear, ..Default::default() };
    let ops = patch_operations(&clear, ORG, Some(&work_item()));
    assert_eq!(ops, [json!({"op": "remove", "path": "/fields/Microsoft.VSTS.Scheduling.Effort"})]);
    // Nothing to remove when no estimate field has a value.
    assert!(patch_operations(&clear, ORG, Some(&story)).is_empty());
}

#[test]
fn a_cleared_sprint_goes_back_to_the_project_root() {
    let clear = IssuePatch { iteration: Field::Clear, ..Default::default() };
    assert!(patch_needs_item(&clear));
    let ops = patch_operations(&clear, ORG, Some(&work_item()));
    assert_eq!(ops, [json!({"op": "add", "path": "/fields/System.IterationPath", "value": "Shop & Co"})]);
}

#[test]
fn moves_and_detaches_a_parent() {
    let item = json!({"relations": [
        {"rel": "AttachedFile", "url": "https://x"},
        {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://dev.azure.com/o/_apis/wit/workItems/7"}
    ]});
    let set = |id| IssuePatch { parent_id: Field::Set(id), ..Default::default() };
    let ops = patch_operations(&set(9), ORG, Some(&item));
    assert_eq!(ops[0], json!({"op": "remove", "path": "/relations/1"}));
    assert_eq!(ops[1]["path"], "/relations/-");
    assert_eq!(ops[1]["value"]["rel"], "System.LinkTypes.Hierarchy-Reverse");
    assert_eq!(ops[1]["value"]["url"], "https://dev.azure.com/o/_apis/wit/workItems/9");
    // The same parent is no change. No parent yet needs no removal.
    assert!(patch_operations(&set(7), ORG, Some(&item)).is_empty());
    assert_eq!(patch_operations(&set(9), ORG, Some(&json!({}))).len(), 1);
    let clear = IssuePatch { parent_id: Field::Clear, ..Default::default() };
    assert_eq!(patch_operations(&clear, ORG, Some(&item)), [json!({"op": "remove", "path": "/relations/1"})]);
    assert!(patch_operations(&clear, ORG, Some(&json!({}))).is_empty());
}

#[test]
fn links_and_unlinks_another_work_item() {
    let item = json!({"relations": [
        {"rel": "System.LinkTypes.Dependency-Reverse", "url": "https://dev.azure.com/o/_apis/wit/workItems/7"},
        {"rel": "AttachedFile", "url": "https://x/a", "attributes": {"name": "a b.log", "resourceSize": 12}}
    ]});
    let relations = parse_relations(&item);
    let blocker = IssueLink { kind: IssueLinkKind::Predecessor, id: 7 };
    assert_eq!(relations.links, [blocker]);
    assert_eq!(relations.attachments[0].web_url, "https://x/a?fileName=a%20b.log");
    let link = |link| IssuePatch { link: Some(link), ..Default::default() };
    assert!(patch_needs_item(&link(blocker)));
    assert!(patch_operations(&link(blocker), ORG, Some(&item)).is_empty());
    let related = IssueLink { kind: IssueLinkKind::Related, id: 9 };
    let ops = patch_operations(&link(related), ORG, Some(&item));
    assert_eq!(ops[0]["value"]["rel"], "System.LinkTypes.Related");
    let unlink = IssuePatch { unlink: Some(blocker), ..Default::default() };
    assert_eq!(patch_operations(&unlink, ORG, Some(&item)), [json!({"op": "remove", "path": "/relations/0"})]);
}

#[test]
fn builds_create_operations() {
    let issue = NewIssue {
        project: "P".to_owned(),
        kind: "Bug".to_owned(),
        title: "T".to_owned(),
        description: String::new(),
        assignee_id: None,
        priority: Some(0),
        labels: vec!["x".to_owned()],
        state: None,
        iteration: None,
        parent_id: None,
    };
    let ops = create_operations(&issue, ORG, DESCRIPTION);
    assert_eq!(ops.len(), 2);
    assert_eq!(ops[1]["path"], "/fields/System.Tags");
}

#[test]
fn create_sets_state_sprint_and_parent_without_a_second_call() {
    let issue = NewIssue {
        project: "P".to_owned(),
        kind: "Task".to_owned(),
        title: "T".to_owned(),
        description: String::new(),
        assignee_id: None,
        priority: None,
        labels: Vec::new(),
        state: Some("Active".to_owned()),
        iteration: Some("P\\Sprint 2".to_owned()),
        parent_id: Some(12),
    };
    let ops = create_operations(&issue, ORG, DESCRIPTION);
    assert_eq!(ops[1], json!({"op": "add", "path": "/fields/System.State", "value": "Active"}));
    assert_eq!(ops[2]["path"], "/fields/System.IterationPath");
    assert_eq!(ops[3]["path"], "/relations/-");
    assert_eq!(ops[3]["value"]["url"], "https://dev.azure.com/o/_apis/wit/workItems/12");
    let blank = NewIssue { state: Some(String::new()), iteration: Some(String::new()), parent_id: None, ..issue };
    assert_eq!(create_operations(&blank, ORG, DESCRIPTION).len(), 1);
}

fn pull_link(id: i32) -> Value {
    json!({
        "rel": "ArtifactLink",
        "url": format!("vstfs:///Git/PullRequestId/proj-guid%2Frepo-guid%2F{id}"),
        "attributes": { "name": "Pull Request" }
    })
}

#[test]
fn counts_the_linked_pull_requests_of_a_list_row() {
    let mut item = work_item();
    item["relations"] = json!([
        pull_link(5),
        pull_link(5),
        pull_link(9),
        {
            "rel": "ArtifactLink",
            "url": "vstfs:///Git/Commit/proj-guid%2Frepo-guid%2Fabc123",
            "attributes": { "name": "Fixed in Commit" }
        },
        { "rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://x/_apis/wit/workItems/50" },
        { "rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://x/_apis/wit/workItems/51" }
    ]);
    let issue = issue_from(1, "https://dev.azure.com/o", &item, &[]).unwrap();
    // A request linked twice counts once, and a commit is not a request.
    assert_eq!(issue.linked_requests, 2);
    assert_eq!(issue.request_ids, [5, 9]);
    assert_eq!(issue.request_state, RequestState::Unknown);
    assert_eq!(issue.child_count, Some(2));
}

#[test]
fn a_row_read_without_relations_has_no_requests_and_no_child_count() {
    let issue = issue_from(1, "https://dev.azure.com/o", &work_item(), &[]).unwrap();
    assert_eq!(issue.linked_requests, 0);
    assert!(issue.request_ids.is_empty());
    assert_eq!(issue.request_state, RequestState::None);
    assert_eq!(issue.child_count, None);
    let mut empty = work_item();
    empty["relations"] = json!([]);
    let issue = issue_from(1, "https://dev.azure.com/o", &empty, &[]).unwrap();
    assert_eq!(issue.request_state, RequestState::None);
    assert_eq!(issue.child_count, Some(0));
}

#[test]
fn maps_the_status_of_a_pull_request() {
    assert_eq!(request_state_of(&json!({ "status": "active" })), RequestState::Open);
    assert_eq!(request_state_of(&json!({ "status": "completed" })), RequestState::Merged);
    assert_eq!(request_state_of(&json!({ "status": "abandoned" })), RequestState::Closed);
    assert_eq!(request_state_of(&json!({})), RequestState::Open);
}

#[test]
fn one_state_stands_for_many_requests() {
    use RequestState::*;
    assert_eq!(state_of_requests(&[], 0), None);
    assert_eq!(state_of_requests(&[Closed, Merged], 2), Merged);
    assert_eq!(state_of_requests(&[Closed, Open, Merged], 3), Open);
    assert_eq!(state_of_requests(&[Closed], 1), Closed);
    // A request that is not known leaves the answer open to doubt, unless one is open.
    assert_eq!(state_of_requests(&[Merged], 2), Unknown);
    assert_eq!(state_of_requests(&[Open], 2), Open);
    assert_eq!(state_of_requests(&[], 2), Unknown);
}

#[test]
fn tallies_the_reviewers_of_a_pull_request() {
    let pull = json!({ "reviewers": [
        { "displayName": "A", "vote": 10 },
        { "displayName": "B", "vote": 5 },
        { "displayName": "C", "vote": -10 },
        { "displayName": "D", "vote": 0, "isRequired": true },
        { "displayName": "E", "vote": 0 },
        { "displayName": "Team", "vote": 0, "isRequired": true, "isContainer": true }
    ]});
    assert_eq!(reviewer_tally(&pull), ReviewerTally { approved: 2, rejected: 1, waiting: 1 });
    assert_eq!(reviewer_tally(&json!({})), ReviewerTally::default());
}

#[test]
fn picks_the_done_state_of_a_type() {
    let answer = json!({"value": [
        {"name": "New", "category": "Proposed"},
        {"name": "Resolved", "category": "Resolved"},
        {"name": "Closed", "category": "Completed"},
        {"name": "Removed", "category": "Removed"}
    ]});
    let states = states_from(&answer);
    assert_eq!(done_state(&states), Some("Closed"));
    assert_eq!(done_state(&states[..2]), None);
    assert_eq!(
        state_operation("Closed"),
        json!({ "op": "add", "path": "/fields/System.State", "value": "Closed" })
    );
}

#[test]
fn a_kind_change_sets_the_work_item_type_before_the_state() {
    let patch = IssuePatch {
        kind: Some("Issue".to_owned()),
        state: Some("Active".to_owned()),
        ..Default::default()
    };
    let ops = patch_operations(&patch, ORG, None);
    assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.WorkItemType", "value": "Issue"}));
    assert_eq!(ops[1]["path"], "/fields/System.State");
    let only_kind = IssuePatch { kind: Some("Issue".to_owned()), ..Default::default() };
    assert_eq!(patch_operations(&only_kind, ORG, None).len(), 1);
    assert!(!patch_needs_item(&only_kind));
}
