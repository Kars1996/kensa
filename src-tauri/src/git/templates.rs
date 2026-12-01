//! Pull request templates a repository keeps on disk, for the create dialog.

use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::providers::host::HostKind;

/// A template is cut here. A file this big is not a template.
const MAX_BYTES: u64 = 64 * 1024;
/// The most templates one folder gives.
const MAX_PER_FOLDER: usize = 12;

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PrTemplate {
    /// The name to show: the file name without its extension.
    pub name: String,
    /// The path inside the repository, with forward slashes.
    pub path: String,
    pub body: String,
    /// The single default template of the host. A folder of templates has none.
    pub is_default: bool,
}

/// Where each host looks for its single default template, in the order it looks.
fn default_files(kind: HostKind) -> &'static [&'static str] {
    match kind {
        HostKind::Github => &[
            ".github/pull_request_template.md",
            "docs/pull_request_template.md",
            "pull_request_template.md",
        ],
        HostKind::Gitlab => &[".gitlab/merge_request_templates/Default.md"],
        HostKind::Azure => &[
            ".azuredevops/pull_request_template.md",
            ".vsts/pull_request_template.md",
            "docs/pull_request_template.md",
            ".github/pull_request_template.md",
            "pull_request_template.md",
        ],
    }
}

/// The folders that hold several templates.
fn template_folders(kind: HostKind) -> &'static [&'static str] {
    match kind {
        HostKind::Github => &[".github/PULL_REQUEST_TEMPLATE"],
        HostKind::Gitlab => &[".gitlab/merge_request_templates"],
        HostKind::Azure => &[".azuredevops/pull_request_template", ".vsts/pull_request_template"],
    }
}

/// A file inside `dir` whose name matches `name` ignoring case. Repositories write
/// `PULL_REQUEST_TEMPLATE.md` and `pull_request_template.md` alike.
fn find_ignoring_case(dir: &Path, name: &str) -> Option<std::path::PathBuf> {
    // The folder is read, so the path keeps the real spelling on a case-insensitive disk.
    std::fs::read_dir(dir).ok()?.flatten().map(|entry| entry.path()).find(|path| {
        path.is_file()
            && path
                .file_name()
                .and_then(|file| file.to_str())
                .is_some_and(|file| file.eq_ignore_ascii_case(name))
    })
}

fn read_template(root: &Path, relative: &str, found: &Path, is_default: bool) -> Option<PrTemplate> {
    let meta = std::fs::metadata(found).ok()?;
    if meta.len() > MAX_BYTES {
        return None;
    }
    let body = std::fs::read_to_string(found).ok()?;
    if body.trim().is_empty() {
        return None;
    }
    let relative_path = found
        .strip_prefix(root)
        .map_or_else(|_| relative.to_owned(), |path| path.to_string_lossy().replace('\\', "/"));
    let name = found.file_stem().and_then(|stem| stem.to_str()).unwrap_or("Template").to_owned();
    Some(PrTemplate { name, path: relative_path, body: body.replace("\r\n", "\n"), is_default })
}

/// The templates of a repository for one kind of host. The default comes first, then the ones in the
/// template folders, by name. A missing folder or an unreadable file is skipped.
pub fn discover(root: &Path, kind: HostKind) -> Vec<PrTemplate> {
    let mut found: Vec<PrTemplate> = Vec::new();
    for relative in default_files(kind) {
        let (dir, name) = relative.rsplit_once('/').map_or((".", *relative), |(dir, name)| (dir, name));
        let Some(path) = find_ignoring_case(&root.join(dir), name) else { continue };
        if let Some(template) = read_template(root, relative, &path, true) {
            found.push(template);
            // A host reads only the first default it finds.
            break;
        }
    }
    for folder in template_folders(kind) {
        let Ok(entries) = std::fs::read_dir(root.join(folder)) else { continue };
        let mut paths: Vec<std::path::PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                path.is_file()
                    && path.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("md"))
            })
            .collect();
        paths.sort();
        for path in paths.into_iter().take(MAX_PER_FOLDER) {
            let relative = format!("{folder}/{}", path.file_name().and_then(|f| f.to_str()).unwrap_or(""));
            // On GitLab the `Default.md` of the folder is the default and is not listed twice.
            if found.iter().any(|known| known.path.eq_ignore_ascii_case(&relative)) {
                continue;
            }
            if let Some(template) = read_template(root, &relative, &path, false) {
                found.push(template);
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("kensa-templates-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create the scratch folder");
        dir
    }

    fn write(root: &Path, relative: &str, text: &str) {
        let path = root.join(relative);
        std::fs::create_dir_all(path.parent().expect("a parent")).expect("create folders");
        std::fs::write(path, text).expect("write the file");
    }

    #[test]
    fn finds_the_github_default_whatever_its_case() {
        let root = scratch("github-default");
        write(&root, ".github/PULL_REQUEST_TEMPLATE.md", "## Summary\r\n");
        let found = discover(&root, HostKind::Github);
        assert_eq!(found.len(), 1);
        assert!(found[0].is_default);
        assert_eq!(found[0].body, "## Summary\n");
        assert_eq!(found[0].path, ".github/PULL_REQUEST_TEMPLATE.md");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn lists_a_folder_of_templates_by_name_after_the_default() {
        let root = scratch("github-folder");
        write(&root, ".github/pull_request_template.md", "default");
        write(&root, ".github/PULL_REQUEST_TEMPLATE/feature.md", "feature");
        write(&root, ".github/PULL_REQUEST_TEMPLATE/bugfix.md", "bugfix");
        write(&root, ".github/PULL_REQUEST_TEMPLATE/notes.txt", "not markdown");
        let names: Vec<String> = discover(&root, HostKind::Github).into_iter().map(|t| t.name).collect();
        assert_eq!(names, ["pull_request_template", "bugfix", "feature"]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn gitlab_reads_its_own_folder_and_lists_default_once() {
        let root = scratch("gitlab");
        write(&root, ".gitlab/merge_request_templates/Default.md", "default");
        write(&root, ".gitlab/merge_request_templates/Release.md", "release");
        write(&root, ".github/pull_request_template.md", "github only");
        let found = discover(&root, HostKind::Gitlab);
        assert_eq!(found.len(), 2);
        assert!(found[0].is_default);
        assert_eq!(found[1].name, "Release");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn azure_prefers_its_own_folder_over_docs() {
        let root = scratch("azure");
        write(&root, "docs/pull_request_template.md", "docs");
        write(&root, ".azuredevops/pull_request_template.md", "azure");
        let found = discover(&root, HostKind::Azure);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].body, "azure");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn skips_empty_and_huge_files_and_missing_folders() {
        let root = scratch("skips");
        write(&root, ".github/pull_request_template.md", "   \n");
        write(&root, ".github/PULL_REQUEST_TEMPLATE/big.md", &"x".repeat(70_000));
        assert!(discover(&root, HostKind::Github).is_empty());
        assert!(discover(&root.join("missing"), HostKind::Github).is_empty());
        let _ = std::fs::remove_dir_all(root);
    }
}
