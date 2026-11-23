use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::error::AppResult;
use crate::git::exec::run as git;

/// The most commits the graph holds in one load, and the step for loading more.
pub const PAGE_COMMITS: usize = 400;
/// The most the graph ever holds. A longer history shows a notice.
const MAX_COMMITS: usize = 20_000;

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RefKind {
    /// The checked-out branch, or a detached HEAD.
    Head,
    Branch,
    Remote,
    Tag,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RefLabel {
    pub name: String,
    pub kind: RefKind,
}

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EdgeKind {
    /// A line that runs past this row without touching its commit.
    Pass,
    /// A line from the top of the row into the commit.
    Top,
    /// A line from the commit to the bottom of the row.
    Bottom,
}

/// One line segment in a row. `from` and `to` are lane numbers.
#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub kind: EdgeKind,
    pub from: u32,
    pub to: u32,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    pub sha: String,
    pub short_sha: String,
    pub parents: Vec<String>,
    pub author: String,
    /// Commit time in Unix seconds.
    pub committed_at: f64,
    pub summary: String,
    pub refs: Vec<RefLabel>,
    /// The lane the commit sits in.
    pub lane: u32,
    /// How many lanes this row draws. Rows differ, so the UI takes the largest.
    pub lane_count: u32,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Graph {
    pub rows: Vec<GraphRow>,
    /// The widest row, in lanes.
    pub max_lanes: u32,
    pub truncated: bool,
}

struct Raw {
    sha: String,
    parents: Vec<String>,
    author: String,
    committed_at: f64,
    summary: String,
    decoration: String,
}

fn parse_refs(decoration: &str, remotes: &[String]) -> Vec<RefLabel> {
    let mut labels = Vec::new();
    for part in decoration.split(", ").map(str::trim).filter(|part| !part.is_empty()) {
        if let Some(name) = part.strip_prefix("HEAD -> ") {
            labels.push(RefLabel {
                name: name.to_owned(),
                kind: RefKind::Head,
            });
        } else if part == "HEAD" {
            labels.push(RefLabel {
                name: "HEAD".to_owned(),
                kind: RefKind::Head,
            });
        } else if let Some(name) = part.strip_prefix("tag: ") {
            labels.push(RefLabel {
                name: name.to_owned(),
                kind: RefKind::Tag,
            });
        } else {
            let remote = remotes
                .iter()
                .any(|remote| part.strip_prefix(remote.as_str()).is_some_and(|rest| rest.starts_with('/')));
            labels.push(RefLabel {
                name: part.to_owned(),
                kind: if remote { RefKind::Remote } else { RefKind::Branch },
            });
        }
    }
    labels
}

/// Put commits, newest first, into lanes. Each lane waits for one commit hash.
fn layout(commits: Vec<Raw>, remotes: &[String]) -> Vec<GraphRow> {
    let mut lanes: Vec<Option<String>> = Vec::new();
    let mut rows = Vec::with_capacity(commits.len());
    for commit in commits {
        let before = lanes.clone();
        let matching: Vec<usize> = before
            .iter()
            .enumerate()
            .filter(|(_, lane)| lane.as_deref() == Some(commit.sha.as_str()))
            .map(|(index, _)| index)
            .collect();
        // A commit that no lane waits for is a new branch tip. It takes the first free lane.
        let lane = match matching.first() {
            Some(&first) => first,
            None => match lanes.iter().position(Option::is_none) {
                Some(free) => free,
                None => {
                    lanes.push(None);
                    lanes.len() - 1
                }
            },
        };
        for &index in &matching {
            lanes[index] = None;
        }

        let mut edges = Vec::new();
        for &index in &matching {
            edges.push(GraphEdge {
                kind: EdgeKind::Top,
                from: index as u32,
                to: lane as u32,
            });
        }
        for (index, waiting) in before.iter().enumerate() {
            if waiting.is_some() && !matching.contains(&index) {
                edges.push(GraphEdge {
                    kind: EdgeKind::Pass,
                    from: index as u32,
                    to: index as u32,
                });
            }
        }

        for (position, parent) in commit.parents.iter().enumerate() {
            let existing = lanes
                .iter()
                .position(|waiting| waiting.as_deref() == Some(parent.as_str()));
            let target = match existing {
                Some(index) => index,
                None => {
                    let slot = if position == 0 && lanes[lane].is_none() {
                        lane
                    } else {
                        match lanes.iter().position(Option::is_none) {
                            Some(free) => free,
                            None => {
                                lanes.push(None);
                                lanes.len() - 1
                            }
                        }
                    };
                    lanes[slot] = Some(parent.clone());
                    slot
                }
            };
            edges.push(GraphEdge {
                kind: EdgeKind::Bottom,
                from: lane as u32,
                to: target as u32,
            });
        }
        while lanes.last().is_some_and(Option::is_none) {
            lanes.pop();
        }
        let lane_count = before.len().max(lanes.len()).max(lane + 1);
        rows.push(GraphRow {
            short_sha: commit.sha.chars().take(6).collect(),
            refs: parse_refs(&commit.decoration, remotes),
            sha: commit.sha,
            parents: commit.parents,
            author: commit.author,
            committed_at: commit.committed_at,
            summary: commit.summary,
            lane: lane as u32,
            lane_count: lane_count as u32,
            edges,
        });
    }
    rows
}

/// The history of every branch, newest first, with the lines between commits.
pub async fn graph(repo: &Path, max: usize) -> AppResult<Graph> {
    let max = max.clamp(PAGE_COMMITS, MAX_COMMITS);
    let limit = format!("--max-count={}", max + 1);
    let log_args = [
        "log",
        "--all",
        "--topo-order",
        limit.as_str(),
        "--format=%H%x00%P%x00%an%x00%at%x00%s%x00%D",
    ];
    let (log, remote_text) = tokio::join!(
        git(repo, &log_args, &[]),
        git(repo, &["remote"], &[])
    );
    let remotes: Vec<String> = remote_text
        .unwrap_or_default()
        .lines()
        .map(str::to_owned)
        .collect();
    // A repo with no commits makes `git log` fail. That is an empty graph, not an error.
    let text = log.unwrap_or_default();
    let mut commits: Vec<Raw> = text
        .lines()
        .filter_map(|line| {
            let mut fields = line.split('\0');
            Some(Raw {
                sha: fields.next()?.to_owned(),
                parents: fields
                    .next()?
                    .split(' ')
                    .filter(|parent| !parent.is_empty())
                    .map(str::to_owned)
                    .collect(),
                author: fields.next()?.to_owned(),
                committed_at: fields.next()?.parse().unwrap_or(0.0),
                summary: fields.next()?.to_owned(),
                decoration: fields.next().unwrap_or_default().to_owned(),
            })
        })
        .collect();
    let truncated = commits.len() > max;
    commits.truncate(max);
    let rows = layout(commits, &remotes);
    let max_lanes = rows.iter().map(|row| row.lane_count).max().unwrap_or(1);
    Ok(Graph {
        rows,
        max_lanes,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(sha: &str, parents: &[&str]) -> Raw {
        Raw {
            sha: sha.to_owned(),
            parents: parents.iter().map(|parent| (*parent).to_owned()).collect(),
            author: String::new(),
            committed_at: 0.0,
            summary: String::new(),
            decoration: String::new(),
        }
    }

    #[test]
    fn a_straight_line_stays_in_one_lane() {
        let rows = layout(vec![raw("c", &["b"]), raw("b", &["a"]), raw("a", &[])], &[]);
        assert!(rows.iter().all(|row| row.lane == 0 && row.lane_count == 1));
    }

    #[test]
    fn a_merge_opens_a_second_lane_and_closes_it() {
        // m merges b (first parent) and f. f and b both descend from a.
        let rows = layout(
            vec![raw("m", &["b", "f"]), raw("f", &["a"]), raw("b", &["a"]), raw("a", &[])],
            &[],
        );
        assert_eq!(rows[0].lane, 0);
        assert_eq!(rows[1].lane, 1);
        assert_eq!(rows[2].lane, 0);
        // `b` and `f` both lead to `a`, which waits in lane 1. `b` bends its line over into it.
        assert!(rows[2].edges.contains(&GraphEdge {
            kind: EdgeKind::Bottom,
            from: 0,
            to: 1
        }));
        assert_eq!(rows[3].lane, 1);
    }
}
