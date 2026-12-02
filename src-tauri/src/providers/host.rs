use crate::error::AppError;

/// The kinds of host Kensa can be connected to. Every place that used to ask whether a host is
/// GitHub asks this instead, so a new kind is a match arm here and not a hunt through the code.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostKind {
    Gitlab,
    Github,
    Azure,
}

/// How a host takes uploads. `Native` has an API for it. `Repo` has none, so Kensa commits the
/// file to the repository when the user allows it. `None` takes no files.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Uploads {
    Native,
    Repo,
    // No host answers this today. A new kind of host that takes no files will.
    #[allow(dead_code)]
    None,
}

impl HostKind {
    /// The kind stored in the database. Anything unknown is read as GitLab, the first host.
    pub fn of(kind: &str) -> Self {
        match kind {
            "github" => Self::Github,
            "azure" => Self::Azure,
            _ => Self::Gitlab,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Gitlab => "GitLab",
            Self::Github => "GitHub",
            Self::Azure => "Azure DevOps",
        }
    }

    /// Comments can wait in a pending review and go out together. GitLab only.
    pub fn draft_notes(self) -> bool {
        self == Self::Gitlab
    }

    /// Reviewers can be asked for and taken off a request. Every host has this.
    pub fn reviewers(self) -> bool {
        true
    }

    /// A request can have assignees. Azure DevOps has none.
    pub fn assignees(self) -> bool {
        self != Self::Azure
    }

    /// A request can carry labels. Azure DevOps calls them labels too, and any name is allowed.
    pub fn labels(self) -> bool {
        true
    }

    /// A request can have a milestone. GitLab only.
    pub fn milestones(self) -> bool {
        self == Self::Gitlab
    }

    /// A reviewer can be marked as required. Azure DevOps only.
    pub fn required_reviewers(self) -> bool {
        self == Self::Azure
    }

    /// Whether a comment can hold a suggestion block that the author applies with one click.
    pub fn suggestions(self) -> bool {
        self != Self::Azure
    }

    /// The ways a merge can join the branch, as the names the merge box uses.
    pub fn merge_strategies(self) -> &'static [&'static str] {
        match self {
            Self::Azure => &["merge", "squash", "rebase", "rebaseMerge"],
            Self::Gitlab | Self::Github => &["merge", "squash"],
        }
    }

    /// Whether the repository list of the host is kept saved and grouped by owner.
    pub fn repo_owners(self) -> bool {
        self == Self::Github
    }

    /// Whether a comment can sit on a whole file and not on a line. GitLab, GitHub and Azure DevOps all can.
    pub fn file_comments(self) -> bool {
        true
    }

    /// How the host takes a file for a comment or a description.
    pub fn uploads(self) -> Uploads {
        match self {
            Self::Gitlab | Self::Azure => Uploads::Native,
            Self::Github => Uploads::Repo,
        }
    }

    /// Labels can be set when a request is created. Azure DevOps has no such labels.
    pub fn create_labels(self) -> bool {
        self != Self::Azure
    }

    /// A request can name an assignee when it is created. Azure DevOps has no assignee.
    pub fn create_assignee(self) -> bool {
        self != Self::Azure
    }

    /// The merge options (squash, delete the source branch) can be set when a request is created.
    /// GitHub takes them at merge time only.
    pub fn create_merge_options(self) -> bool {
        self != Self::Github
    }

    /// The user name a clone over HTTPS signs in with. The token is the password.
    pub fn clone_user(self) -> &'static str {
        match self {
            Self::Gitlab => "oauth2",
            Self::Github => "x-access-token",
            Self::Azure => "pat",
        }
    }

    /// The answer for a call this kind of host cannot do yet.
    pub fn unsupported(self) -> AppError {
        AppError::InvalidInput(format!("Kensa cannot do that on {} yet.", self.label()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_host_takes_reviewers_and_labels() {
        for kind in [HostKind::Gitlab, HostKind::Github, HostKind::Azure] {
            assert!(kind.reviewers());
            assert!(kind.labels());
        }
    }

    #[test]
    fn hosts_differ_only_where_they_truly_lack_something() {
        assert!(HostKind::Gitlab.assignees() && HostKind::Github.assignees());
        assert!(!HostKind::Azure.assignees());
        assert!(HostKind::Gitlab.milestones() && !HostKind::Github.milestones());
        assert!(HostKind::Azure.required_reviewers() && !HostKind::Gitlab.required_reviewers());
    }
}
