use serde::Deserialize;

use crate::providers::lenient::nullable;
use crate::providers::model::{Person, ReviewerVote, VoteKind};

#[derive(Deserialize, Default)]
pub(super) struct GhUser {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) id: i64,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) login: String,
    #[serde(default)]
    avatar_url: Option<String>,
}

pub(super) fn person(user: GhUser) -> Person {
    // A deleted account has no login in some replies. GitHub shows it as `ghost`.
    let login = if user.login.is_empty() { "ghost".to_owned() } else { user.login };
    Person {
        id: user.id as i32,
        name: login.clone(),
        username: login,
        avatar_url: user.avatar_url,
    }
}

#[derive(Deserialize, Default)]
pub(super) struct GhRef {
    #[serde(rename = "ref", default, deserialize_with = "nullable")]
    pub(super) name: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) sha: String,
}

#[derive(Deserialize)]
pub(super) struct GhLabel {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) name: String,
}

#[derive(Deserialize)]
pub(super) struct GhMilestone {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) id: i64,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) title: String,
}

/// A team asked to review. Its members review for it, so it shows as one reviewer.
#[derive(Deserialize)]
pub(super) struct GhTeam {
    #[serde(default, deserialize_with = "nullable")]
    slug: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) name: String,
}

#[derive(Deserialize)]
pub(super) struct GhPull {
    pub(super) number: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) title: String,
    #[serde(default)]
    pub(super) body: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) state: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) merged: bool,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) draft: bool,
    /// `null` for an account that was deleted. The fork behind `head` can be gone too.
    #[serde(default, deserialize_with = "nullable")]
    pub(super) user: GhUser,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) head: GhRef,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) base: GhRef,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) labels: Vec<GhLabel>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) requested_reviewers: Vec<GhUser>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) requested_teams: Vec<GhTeam>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) assignees: Vec<GhUser>,
    /// `null` while GitHub works out whether the branches merge. `mergeable` is `null` then too.
    #[serde(default)]
    pub(super) mergeable_state: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) created_at: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) updated_at: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) html_url: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) comments: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) review_comments: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) changed_files: u32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) additions: u32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) deletions: u32,
    #[serde(default)]
    pub(super) milestone: Option<GhMilestone>,
}

#[derive(Deserialize)]
pub(super) struct GhReview {
    #[serde(default)]
    pub(super) user: Option<GhUser>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) state: String,
}

/// The part of a branch comparison that names the merge base.
#[derive(Deserialize)]
pub(super) struct GhCompare {
    #[serde(default)]
    pub(super) merge_base_commit: Option<GhCommitSha>,
}

#[derive(Deserialize)]
pub(super) struct GhCommitSha {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) sha: String,
}

pub(super) fn pull_path(full_name: &str, number: i32) -> String {
    format!("repos/{full_name}/pulls/{number}")
}

/// The merge state in the words the merge box knows. GitHub's own words (`clean`, `dirty`) mean
/// something else there. `None` and `unknown` mean GitHub is still working it out.
pub(super) fn merge_status(state: Option<&str>, draft: bool) -> &'static str {
    if draft {
        return "draft_status";
    }
    match state.unwrap_or("unknown") {
        "clean" | "unstable" | "has_hooks" => "mergeable",
        "dirty" => "conflict",
        "behind" => "need_rebase",
        "blocked" => "branch_protection",
        "draft" => "draft_status",
        _ => "checking",
    }
}

/// The team as one reviewer. Its name is `owner/slug`, which no user login can be.
pub(super) fn team_person(owner: &str, team: &GhTeam) -> Person {
    Person {
        id: 0,
        name: if team.name.is_empty() { team.slug.clone() } else { team.name.clone() },
        username: format!("{owner}/{}", team.slug),
        avatar_url: None,
    }
}

/// What each person reviewing decided. The latest word of each reviewer counts. A person asked
/// again has not decided yet, whatever they said before.
pub(super) fn votes_of(reviews: &[GhReview], requested: &[Person]) -> Vec<ReviewerVote> {
    let mut latest: Vec<(Person, VoteKind)> = Vec::new();
    for review in reviews {
        let Some(user) = review.user.as_ref().filter(|user| !user.login.is_empty()) else { continue };
        let vote = match review.state.as_str() {
            "APPROVED" => VoteKind::Approved,
            "CHANGES_REQUESTED" => VoteKind::Rejected,
            _ => continue,
        };
        latest.retain(|(known, _)| known.username != user.login);
        latest.push((
            Person {
                id: user.id as i32,
                name: user.login.clone(),
                username: user.login.clone(),
                avatar_url: user.avatar_url.clone(),
            },
            vote,
        ));
    }
    latest.retain(|(known, _)| !requested.iter().any(|asked| asked.username == known.username));
    requested
        .iter()
        .map(|asked| ReviewerVote { person: asked.clone(), vote: VoteKind::None, required: false, team: false })
        .chain(latest.into_iter().map(|(person, vote)| ReviewerVote { person, vote, required: false, team: false }))
        .collect()
}
