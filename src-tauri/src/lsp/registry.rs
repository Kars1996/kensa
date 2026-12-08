//! Which language server serves which file. A short built-in list, plus servers the user adds in
//! Settings. Kensa finds a server on the PATH, in the usual tool folders and in VS Code's folders. The
//! built-in ones can be installed from Settings (see `install`).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use specta::Type;

/// A server the user added in Settings, Language servers.
#[derive(Debug, Clone, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomServer {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    /// File extensions without the dot, for example `zig`.
    #[serde(default)]
    pub extensions: Vec<String>,
    /// The `languageId` sent with each file, for example `zig`.
    #[serde(default)]
    pub language_id: String,
}

/// What the user chose in Settings: servers turned off, and servers added.
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspSettings {
    /// Turns the whole feature off.
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default)]
    pub disabled: Vec<String>,
    #[serde(default)]
    pub custom: Vec<CustomServer>,
}

fn yes() -> bool {
    true
}

/// One server, built in or custom.
#[derive(Debug, Clone, PartialEq)]
pub struct ServerDef {
    pub id: String,
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    /// `(extension, languageId)` pairs.
    pub languages: Vec<(String, String)>,
    pub builtin: bool,
}

impl ServerDef {
    /// The `languageId` for a path, or `None` when this server does not handle the extension.
    pub fn language_for(&self, path: &str) -> Option<&str> {
        let extension = extension_of(path)?;
        self.languages
            .iter()
            .find(|(known, _)| known.eq_ignore_ascii_case(&extension))
            .map(|(_, language)| language.as_str())
    }
}

fn extension_of(path: &str) -> Option<String> {
    let name = path.rsplit(['/', '\\']).next()?;
    let (stem, extension) = name.rsplit_once('.')?;
    (!stem.is_empty() && !extension.is_empty()).then(|| extension.to_owned())
}

fn builtin(id: &str, name: &str, command: &str, args: &[&str], languages: &[(&str, &str)]) -> ServerDef {
    ServerDef {
        id: id.to_owned(),
        name: name.to_owned(),
        command: command.to_owned(),
        args: args.iter().map(|arg| (*arg).to_owned()).collect(),
        languages: languages.iter().map(|(a, b)| ((*a).to_owned(), (*b).to_owned())).collect(),
        builtin: true,
    }
}

/// The servers Kensa knows. For a language with two servers, the first one found on the PATH wins.
pub fn builtin_servers() -> Vec<ServerDef> {
    vec![
        builtin(
            "typescript",
            "TypeScript and JavaScript",
            // TypeScript 7 has its own language server built in.
            "tsc",
            &["--lsp", "--stdio"],
            &[
                ("ts", "typescript"),
                ("mts", "typescript"),
                ("cts", "typescript"),
                ("tsx", "typescriptreact"),
                ("js", "javascript"),
                ("mjs", "javascript"),
                ("cjs", "javascript"),
                ("jsx", "javascriptreact"),
            ],
        ),
        builtin("rust", "Rust", "rust-analyzer", &[], &[("rs", "rust")]),
        builtin("pyright", "Python (Pyright)", "pyright-langserver", &["--stdio"], &[("py", "python"), ("pyi", "python")]),
        builtin("pylsp", "Python (pylsp)", "pylsp", &[], &[("py", "python"), ("pyi", "python")]),
        builtin("go", "Go", "gopls", &[], &[("go", "go")]),
        builtin("csharp", "C#", "csharp-ls", &[], &[("cs", "csharp")]),
        builtin(
            "clangd",
            "C and C++",
            "clangd",
            &[],
            &[
                ("c", "c"),
                ("h", "c"),
                ("cc", "cpp"),
                ("cpp", "cpp"),
                ("cxx", "cpp"),
                ("hpp", "cpp"),
            ],
        ),
    ]
}

/// Every server in order of preference: the user's own first, then the built-in ones.
pub fn all_servers(settings: &LspSettings) -> Vec<ServerDef> {
    let mut servers: Vec<ServerDef> = settings
        .custom
        .iter()
        .filter(|custom| !custom.id.is_empty() && !custom.command.trim().is_empty())
        .map(|custom| ServerDef {
            id: custom.id.clone(),
            name: if custom.name.is_empty() { custom.command.trim().to_owned() } else { custom.name.clone() },
            command: custom.command.trim().to_owned(),
            args: custom.args.clone(),
            languages: custom
                .extensions
                .iter()
                .map(|extension| {
                    let extension = extension.trim().trim_start_matches('.').to_owned();
                    let language =
                        if custom.language_id.is_empty() { extension.clone() } else { custom.language_id.clone() };
                    (extension, language)
                })
                .collect(),
            builtin: false,
        })
        .collect();
    servers.extend(builtin_servers());
    servers
}

/// Where a program is on a PATH string, or `None`. On Windows the usual script and program
/// endings are tried, because `tsc` is a `.cmd` file there.
pub fn find_on_path(program: &str, path_var: &str) -> Option<PathBuf> {
    let direct = Path::new(program);
    if direct.is_absolute() || program.contains(['/', '\\']) {
        return direct.is_file().then(|| direct.to_path_buf());
    }
    let separator = if cfg!(windows) { ';' } else { ':' };
    let endings: &[&str] = if cfg!(windows) { &["", ".exe", ".cmd", ".bat"] } else { &[""] };
    for folder in path_var.split(separator).filter(|folder| !folder.is_empty()) {
        for ending in endings {
            let candidate = Path::new(folder).join(format!("{program}{ending}"));
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// The server for a file: the first enabled one that handles the extension and is installed.
/// When none is installed, the first enabled one that handles it comes back with no path, so the
/// UI can name what to install.
pub fn pick_server(
    path: &str,
    settings: &LspSettings,
    path_var: &str,
) -> Option<(ServerDef, Option<PathBuf>)> {
    let candidates: Vec<ServerDef> = all_servers(settings)
        .into_iter()
        .filter(|server| !settings.disabled.contains(&server.id) && server.language_for(path).is_some())
        .collect();
    for server in &candidates {
        if let Some(found) = find_on_path(&server.command, path_var) {
            return Some((server.clone(), Some(found)));
        }
    }
    candidates.into_iter().next().map(|server| (server, None))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> LspSettings {
        LspSettings { enabled: true, disabled: vec![], custom: vec![] }
    }

    #[test]
    fn maps_extensions_to_language_ids() {
        let servers = builtin_servers();
        let typescript = &servers[0];
        assert_eq!(typescript.language_for("src/app.tsx"), Some("typescriptreact"));
        assert_eq!(typescript.language_for("src\\a.MJS"), Some("javascript"));
        assert_eq!(typescript.language_for("README.md"), None);
        assert_eq!(typescript.language_for(".ts"), None);
        assert_eq!(servers[1].language_for("src/main.rs"), Some("rust"));
    }

    #[test]
    fn custom_servers_come_first_and_normalise_extensions() {
        let mut settings = settings();
        settings.custom.push(CustomServer {
            id: "zig".into(),
            name: String::new(),
            command: " zls ".into(),
            args: vec![],
            extensions: vec![".zig".into()],
            language_id: String::new(),
        });
        // A custom server for `rs` wins over the built-in one.
        settings.custom.push(CustomServer {
            id: "my-rust".into(),
            name: "My Rust".into(),
            command: "my-ra".into(),
            args: vec!["--stdio".into()],
            extensions: vec!["rs".into()],
            language_id: "rust".into(),
        });
        let servers = all_servers(&settings);
        assert_eq!(servers[0].command, "zls");
        assert_eq!(servers[0].name, "zls");
        assert_eq!(servers[0].language_for("a.zig"), Some("zig"));
        let first_rust = servers.iter().find(|server| server.language_for("a.rs").is_some()).unwrap();
        assert_eq!(first_rust.id, "my-rust");
        assert!(!first_rust.builtin);
    }

    #[test]
    fn a_custom_server_without_a_command_is_dropped() {
        let mut settings = settings();
        settings.custom.push(CustomServer {
            id: "empty".into(),
            name: "Empty".into(),
            command: "  ".into(),
            args: vec![],
            extensions: vec!["x".into()],
            language_id: String::new(),
        });
        assert_eq!(all_servers(&settings).len(), builtin_servers().len());
    }

    #[test]
    fn finds_a_program_on_a_path_and_picks_the_installed_server() {
        let folder = std::env::temp_dir().join(format!("kensa-lsp-registry-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let name = if cfg!(windows) { "pylsp.exe" } else { "pylsp" };
        std::fs::write(folder.join(name), b"").unwrap();
        let path_var = folder.to_string_lossy().into_owned();

        assert!(find_on_path("pylsp", &path_var).is_some());
        assert!(find_on_path("pyright-langserver", &path_var).is_none());
        // Pyright is first in the list but missing, so pylsp is picked.
        let (server, found) = pick_server("tools/a.py", &settings(), &path_var).unwrap();
        assert_eq!(server.id, "pylsp");
        assert!(found.is_some());

        // Turning pylsp off leaves Pyright, which is missing. The answer names it with no path.
        let mut off = settings();
        off.disabled.push("pylsp".into());
        let (server, found) = pick_server("tools/a.py", &off, &path_var).unwrap();
        assert_eq!(server.id, "pyright");
        assert!(found.is_none());

        assert!(pick_server("notes.txt", &settings(), &path_var).is_none());
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
