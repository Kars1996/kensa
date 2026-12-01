use crate::error::AppError;

/// The kinds of host Kensa can be connected to. Every place that used to ask whether a host is
/// GitHub asks this instead, so a new kind is a match arm here and not a hunt through the code.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostKind {
    Gitlab,
    Github,
    Azure,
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

    /// Whether Kensa can search members, labels and milestones, and upload files, on this host.
    pub fn project_pickers(self) -> bool {
        self == Self::Gitlab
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

    /// Whether a file can be uploaded and attached to an issue on this host. The same flag is
    /// `uploads` in `src/lib/hosts.ts`.
    #[allow(dead_code)]
    pub fn uploads(self) -> bool {
        self == Self::Azure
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
