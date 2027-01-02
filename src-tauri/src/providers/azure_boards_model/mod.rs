//! The pure half of Azure Boards: turning work item JSON into Kensa's issue types, and Kensa's
//! requests into WIQL and JSON Patch. Nothing here touches the network, so all of it has tests.

mod delete;
mod fields;
mod history;
mod mentions;
mod patch;
mod people;
mod relations;
mod states;
mod wiql;
mod work_items;
#[cfg(test)]
mod link_tests;
#[cfg(test)]
mod tests;

pub use delete::{
    delete_path, deleted_from, recycle_bin_details_path, recycle_bin_path, restore_body,
};
pub use fields::{DESCRIPTION, FieldDef, description_field, fields_from, plain_fields_of, text_of, texts_of};
pub use history::{comment_from, events_from, is_markdown_comment};
pub use mentions::suggestion_candidates;
pub use patch::{create_operations, patch_needs_item, patch_operations};
pub use people::{assignee_value, is_identity_id, me_from_connection, person_from, unknown_person};
pub use relations::{
    CommitLink, PullRequestLink, add_artifact_link_operation, artifact_link_index,
    commit_artifact_url, commit_work_item_ids, parse_relations, pull_request_artifact_url,
    pull_work_item_ids, remove_relation_operation,
};
pub use states::{category_in, closed_names, done_state, state_operation, states_from};
pub use wiql::{
    build_wiql, iteration_paths_from, narrow_ids_wiql, order_ids_wiql, page_of, saved_queries_from,
    team_wiql_path, teams_from, union_ids, wiql_ids,
};
pub use work_items::{
    LIST_FIELDS, attachment_markdown, issue_from, request_state_of, reviewer_tally,
    state_of_requests, type_and_project,
};

