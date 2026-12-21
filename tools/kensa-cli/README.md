# kensa CLI

A small command line for stacked pull requests. It uses the GitHub token that the Kensa desktop app already keeps in the system keychain, so there is no second token to create. The account is read from Kensa's own database, and the token never appears on a command line or in output.

## Install

On Windows, from this folder:

```powershell
./install.ps1
```

This builds a release binary, copies it to `%USERPROFILE%\.kensa\bin\kensa.exe` and adds that folder to your user PATH. On macOS or Linux, run `cargo install --path .` instead.

## Commands

```text
kensa whoami                       Show the GitHub account and repository in use
kensa stack status                 Show your open stacks, their checks and conflicts
kensa stack open <branch>...       Open a pull request for each branch, each on the one before
kensa stack merge                  Show what merging the stack would do
kensa stack merge --yes            Merge it from the bottom, restacking the rest after each merge
kensa pr body <number> <file>      Replace the description of a pull request with a file
```

Run it inside a clone of the repository, or pass `--repo owner/name`.

`merge` does nothing without `--yes`. After each merge it moves the next pull request onto the default branch, replays only that pull request's own commits in a throwaway checkout, pushes it with a lease, waits for checks, and merges it with a title of the form `type(#number): description`. Conflicts that are only version bumps in `package.json`, `Cargo.toml`, `Cargo.lock` and `tauri.conf.json` are settled by taking the base's copy. Any other conflict stops the run and names the files.

Set `KENSA_DATA_DIR` if Kensa's data folder is not in the usual place.
