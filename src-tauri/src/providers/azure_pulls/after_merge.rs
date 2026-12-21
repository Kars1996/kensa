//! What Kensa does after a pull request is completed, so the work finishes even when Azure does
//! not do it: the linked work items go to their done state, and the source branch is deleted.

use std::time::Duration;

use reqwest::Method;
use serde_json::{Value, json};

use crate::error::AppResult;
use crate::providers::azure_boards::{self, Org};
use crate::util::percent_encode;

use super::Target;
use super::model::{branch, pull};

/// The object id Azure reads as "no commit": a ref set to it is deleted.
const NO_OBJECT: &str = "0000000000000000000000000000000000000000";
/// Azure finishes a completion in the background. Kensa looks this many times, a second apart.
const STATUS_CHECKS: u32 = 10;

/// The body that deletes one branch, given the commit it points to now.
pub(super) fn branch_delete_body(name: &str, object_id: &str) -> Value {
    json!([{ "name": format!("refs/heads/{name}"), "oldObjectId": object_id, "newObjectId": NO_OBJECT }])
}

/// The ids of the work items Azure lists for a pull request. Azure sends them as text.
pub(super) fn work_item_ids(answer: &Value) -> Vec<i32> {
    answer["value"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item["id"].as_str()?.parse().ok())
                .collect()
        })
        .unwrap_or_default()
}

/// Wait until Azure has completed the pull request. `false` when it did not, for example when a
/// policy still blocks it.
async fn wait_for_completion(target: &Target, number: i32) -> bool {
    for check in 0..STATUS_CHECKS {
        match pull(target, number).await {
            Ok(found) if found.status == "completed" => return true,
            Ok(found) if found.status == "abandoned" => return false,
            _ => {}
        }
        if check + 1 < STATUS_CHECKS {
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    }
    false
}

async fn finish_work_items(target: &Target, instance_id: i32, number: i32) -> AppResult<()> {
    let path = format!("{}/workitems", target.pull_path(number));
    let answer: Value = target.get(&path, "").await?;
    let org = Org {
        instance_id,
        url: target.org_url.clone(),
        token: target.token.clone(),
    };
    for id in work_item_ids(&answer) {
        if let Err(error) = azure_boards::finish_work_item(&org, id).await {
            tracing::warn!(id, %error, "could not finish a linked work item");
        }
    }
    Ok(())
}

async fn delete_source_branch(target: &Target, name: &str) -> AppResult<()> {
    let query = format!("filter=heads/{}", percent_encode(name));
    let found: Value = target
        .get(&format!("{}/refs", target.repo_path()), &query)
        .await?;
    let wanted = format!("refs/heads/{name}");
    let object_id = found["value"]
        .as_array()
        .and_then(|refs| refs.iter().find(|item| item["name"] == wanted.as_str()))
        .and_then(|item| item["objectId"].as_str());
    // A missing ref means Azure already deleted the branch.
    if let Some(object_id) = object_id {
        let body = branch_delete_body(name, object_id);
        target
            .write(
                Method::POST,
                &format!("{}/refs", target.repo_path()),
                Some(&body),
            )
            .await?;
    }
    Ok(())
}

/// After a user completes a pull request: finish its linked work items and, when the user asked
/// for it, delete the source branch. The completion options ask Azure for both, and this covers
/// what Azure left undone. A failure here is logged and does not undo the merge.
pub async fn settle(target: &Target, instance_id: i32, number: i32, delete_source: bool) {
    if !wait_for_completion(target, number).await {
        return;
    }
    if let Err(error) = finish_work_items(target, instance_id, number).await {
        tracing::warn!(number, %error, "could not read the work items of a pull request");
    }
    if !delete_source {
        return;
    }
    let Ok(found) = pull(target, number).await else {
        return;
    };
    if let Err(error) = delete_source_branch(target, &branch(&found.source_ref_name)).await {
        tracing::warn!(number, %error, "could not delete the source branch");
    }
}
