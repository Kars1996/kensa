use crate::error::AppResult;

use super::discussions::{comment_count, threads};
use super::Target;

/// The number of comments on a pull request. It reads every thread, so a list asks for few.
pub async fn count_comments(target: &Target, number: i32) -> AppResult<i32> {
    Ok(comment_count(&threads(target, number).await?))
}

/// How many threads a refresh may read to count comments. One request each, so the number is small.
pub const COUNTS_PER_SYNC: usize = 15;

/// A pull request of the inbox that may need its comments counted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CountJob {
    /// The head commit is not the one saved last time.
    pub changed: bool,
    /// Unix seconds of the last count, or `None` when it was never counted.
    pub counted_at: Option<i64>,
}

/// Which pull requests to count in this refresh, as positions in `jobs`. Changed ones go first,
/// then the ones counted longest ago, and the ones never counted before those. A busy inbox is
/// worked through over several refreshes, as the oldest count goes first each time.
pub fn pick_counts(jobs: &[CountJob], cap: usize) -> Vec<usize> {
    let mut order: Vec<usize> = (0..jobs.len()).collect();
    order.sort_by_key(|&index| (!jobs[index].changed, jobs[index].counted_at.unwrap_or(i64::MIN), index));
    order.truncate(cap);
    order
}

/// Where the last count of one pull request is saved, in the cache of the host.
pub fn count_key(project_id: i32, iid: i32) -> String {
    format!("threads:{project_id}:{iid}")
}

/// The cache owner of the counts of one host. It sits apart from the merge request caches.
pub fn count_owner(instance_id: i32) -> i32 {
    -1_000_000 - instance_id
}

pub fn encode_count(count: i32, counted_at: i64) -> String {
    format!("{count}:{counted_at}")
}

/// The count and the time it was made, from a saved value.
pub fn decode_count(text: &str) -> Option<(i32, i64)> {
    let (count, at) = text.split_once(':')?;
    Some((count.parse().ok()?, at.parse().ok()?))
}
