use crate::error::AppResult;

use super::discussions::{comment_count, last_activity, threads, waits_on_mention};
use super::Target;

/// What the threads of a pull request say about it, which Azure leaves out of its lists.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ThreadSummary {
    pub comments: i32,
    /// Someone mentioned the user and the user has not answered in that thread.
    pub mentioned: bool,
    /// When the newest comment, vote or push happened. Empty when there is none.
    pub last_activity: String,
}

/// Read every thread of a pull request, so a list asks for few.
pub async fn summarise_threads(target: &Target, number: i32) -> AppResult<ThreadSummary> {
    let list = threads(target, number).await?;
    Ok(ThreadSummary {
        comments: comment_count(&list),
        mentioned: waits_on_mention(&list, &target.user_id),
        last_activity: last_activity(&list).unwrap_or_default().to_owned(),
    })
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

pub fn encode_count(summary: &ThreadSummary, counted_at: i64) -> String {
    format!("{}:{counted_at}:{}:{}", summary.comments, summary.mentioned, summary.last_activity)
}

/// The summary and the time it was made, from a saved value.
pub fn decode_count(text: &str) -> Option<(ThreadSummary, i64)> {
    // The time of the last activity holds colons itself, so it is the rest of the text.
    let mut parts = text.splitn(4, ':');
    let comments = parts.next()?.parse().ok()?;
    let counted_at = parts.next()?.parse().ok()?;
    let mentioned = parts.next()?.parse().ok()?;
    let last_activity = parts.next()?.to_owned();
    Some((ThreadSummary { comments, mentioned, last_activity }, counted_at))
}
