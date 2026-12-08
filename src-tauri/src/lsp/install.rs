//! Finding and installing the built-in language servers. An install is a fixed command with no
//! user input in it, run with the tool the user already has (npm, rustup, go, dotnet, pip).

use std::path::{Path, PathBuf};

/// How a built-in server is installed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InstallPlan {
    /// The program that does the install, for example `npm`.
    pub tool: &'static str,
    pub args: &'static [&'static str],
    /// Where to get the tool, when it is missing.
    pub tool_hint: &'static str,
}

impl InstallPlan {
    /// The command as the user would type it.
    pub fn display(&self) -> String {
        std::iter::once(self.tool).chain(self.args.iter().copied()).collect::<Vec<_>>().join(" ")
    }
}

/// The install for a built-in server id, or `None` when it has to be installed by hand.
pub fn plan_for(server_id: &str) -> Option<InstallPlan> {
    Some(match server_id {
        "typescript" => InstallPlan {
            tool: "npm",
            // TypeScript 7 is the native build and has no tsserver.js, which this server needs.
            args: &["install", "-g", "typescript-language-server", "typescript@6"],
            tool_hint: "Install Node.js from nodejs.org.",
        },
        "pyright" => InstallPlan {
            tool: "npm",
            args: &["install", "-g", "pyright"],
            tool_hint: "Install Node.js from nodejs.org.",
        },
        "pylsp" => InstallPlan {
            tool: "pip",
            args: &["install", "python-lsp-server"],
            tool_hint: "Install Python from python.org.",
        },
        "rust" => InstallPlan {
            tool: "rustup",
            args: &["component", "add", "rust-analyzer"],
            tool_hint: "Install Rust from rustup.rs.",
        },
        "go" => InstallPlan {
            tool: "go",
            args: &["install", "golang.org/x/tools/gopls@latest"],
            tool_hint: "Install Go from go.dev.",
        },
        "csharp" => InstallPlan {
            tool: "dotnet",
            args: &["tool", "install", "--global", "csharp-ls"],
            tool_hint: "Install the .NET SDK from dotnet.microsoft.com.",
        },
        _ => return None,
    })
}

fn sub_dirs(parent: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(parent)
        .map(|entries| entries.filter_map(Result::ok).map(|entry| entry.path()).filter(|p| p.is_dir()).collect())
        .unwrap_or_default()
}

/// Folders where language servers usually end up that a desktop app's PATH misses, plus the
/// folders VS Code extensions keep their server programs in. Only folders that exist are returned.
pub fn extra_dirs(home: &str, app_data: &str) -> Vec<PathBuf> {
    let home = Path::new(home);
    let mut dirs = vec![
        home.join(".cargo").join("bin"),
        home.join("go").join("bin"),
        home.join(".dotnet").join("tools"),
        home.join(".local").join("bin"),
    ];
    if let Ok(gopath) = std::env::var("GOPATH") {
        dirs.push(Path::new(&gopath).join("bin"));
    }
    if !app_data.is_empty() {
        let python = Path::new(app_data).join("Python");
        dirs.extend(sub_dirs(&python).into_iter().map(|version| version.join("Scripts")));
    }
    // Extensions such as rust-analyzer download their server into the editor's storage folder.
    let mut storage = vec![home.join(".vscode").join("extensions")];
    let mut global = Vec::new();
    if !app_data.is_empty() {
        global.push(Path::new(app_data).join("Code").join("User").join("globalStorage"));
    }
    global.push(home.join(".config").join("Code").join("User").join("globalStorage"));
    global.push(home.join("Library").join("Application Support").join("Code").join("User").join("globalStorage"));
    storage.extend(global);
    for root in storage {
        for extension in sub_dirs(&root) {
            for inner in ["server", "bin"] {
                dirs.push(extension.join(inner));
            }
        }
    }
    dirs.retain(|dir| dir.is_dir());
    dirs
}

/// `path` with the extra folders added at the end, so what is already on the PATH wins.
pub fn with_extra_dirs(path: &str, extra: &[PathBuf]) -> String {
    let separator = if cfg!(windows) { ';' } else { ':' };
    let mut parts: Vec<String> = path.split(separator).filter(|part| !part.is_empty()).map(str::to_owned).collect();
    for dir in extra {
        let text = dir.to_string_lossy().into_owned();
        if !parts.iter().any(|part| part.eq_ignore_ascii_case(&text)) {
            parts.push(text);
        }
    }
    parts.join(&separator.to_string())
}

/// The `tsserver.js` that `typescript-language-server` should use. The server only looks inside
/// the project, so a TypeScript installed globally next to it is not found. The project's own copy
/// comes first, then the one installed beside the server.
pub fn tsserver_path(root: &Path, program: &Path, global_root: Option<&Path>) -> Option<PathBuf> {
    let tail = Path::new("node_modules").join("typescript").join("lib").join("tsserver.js");
    let folder = program.parent()?;
    let from_global = global_root.map(|global| global.join("typescript").join("lib").join("tsserver.js"));
    let candidates = [
        root.join(&tail),
        folder.join(&tail),
        folder.join("..").join("lib").join(&tail),
        folder
            .join("node_modules")
            .join("typescript-language-server")
            .join(&tail),
    ];
    candidates.into_iter().chain(from_global).find(|candidate| candidate.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn built_in_servers_have_plans_that_name_their_tool() {
        let ts = plan_for("typescript").unwrap();
        assert_eq!(ts.display(), "npm install -g typescript-language-server typescript@6");
        assert_eq!(plan_for("rust").unwrap().tool, "rustup");
        assert!(plan_for("clangd").is_none());
        assert!(plan_for("my-own").is_none());
    }

    #[test]
    fn finds_a_typescript_beside_the_server_and_prefers_the_project_one() {
        let root = std::env::temp_dir().join(format!("kensa-lsp-ts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let npm = root.join("npm");
        let global = npm.join("node_modules").join("typescript").join("lib");
        std::fs::create_dir_all(&global).unwrap();
        std::fs::write(global.join("tsserver.js"), b"").unwrap();
        let project = root.join("clone");
        std::fs::create_dir_all(&project).unwrap();
        let program = npm.join("typescript-language-server.cmd");
        // A shim folder with nothing beside it: npm's own global folder is the last place to look.
        let shim = root.join("shim").join("typescript-language-server.cmd");
        assert_eq!(
            tsserver_path(&project, &shim, Some(&npm.join("node_modules"))),
            Some(global.join("tsserver.js"))
        );
        assert!(tsserver_path(&project, &shim, None).is_none());

        assert_eq!(tsserver_path(&project, &program, None), Some(global.join("tsserver.js")));
        let local = project.join("node_modules").join("typescript").join("lib");
        std::fs::create_dir_all(&local).unwrap();
        std::fs::write(local.join("tsserver.js"), b"").unwrap();
        assert_eq!(tsserver_path(&project, &program, None), Some(local.join("tsserver.js")));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn finds_editor_extension_server_folders_and_keeps_the_path_first() {
        let root = std::env::temp_dir().join(format!("kensa-lsp-install-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let server = root.join(".vscode").join("extensions").join("rust-lang.rust-analyzer-1.0").join("server");
        std::fs::create_dir_all(&server).unwrap();
        let cargo = root.join(".cargo").join("bin");
        std::fs::create_dir_all(&cargo).unwrap();

        let dirs = extra_dirs(&root.to_string_lossy(), "");
        assert!(dirs.contains(&server));
        assert!(dirs.contains(&cargo));
        // A folder that does not exist is left out.
        assert!(!dirs.contains(&root.join("go").join("bin")));

        let joined = with_extra_dirs("one", &dirs);
        assert!(joined.starts_with("one"));
        assert!(joined.contains(&*cargo.to_string_lossy()));
        // A folder already on the PATH is not added twice.
        let again = with_extra_dirs(&joined, &dirs);
        assert_eq!(again, joined);
        let _ = std::fs::remove_dir_all(&root);
    }
}
