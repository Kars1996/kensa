# Utils registry

Check here before you write a helper. Add every shared util, hook, constant and Rust helper.

| Name                                                  | Location                                 | Purpose                                                                       |
| ----------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------- |
| `cn()`                                                | `src/lib/utils.ts`                       | Merge Tailwind class names                                                    |
| `shortcutLabel()`                                     | `src/lib/platform.ts`                    | Give the label of a shortcut for this platform                                |
| `formatAge()`                                         | `src/lib/format.ts`                      | Turn Unix seconds into a short age such as `2 d`                              |
| `describeError()`                                     | `src/lib/ipc.ts`                         | Turn a rejected command into a sentence for the user                          |
| `useSetting()`                                        | `src/hooks/use-setting.ts`               | Read and save one setting that lives in SQLite                                |
| `useAddLocalRepo()`                                   | `src/hooks/use-add-local-repo.ts`        | Pick a folder, add its repo and open it                                       |
| `settingsQuery`, `localReposQuery`, `unpushedQuery()` | `src/lib/queries.ts`                     | Query options shared by loaders and components                                |
| `store::db::open()`                                   | `src-tauri/src/store/db.rs`              | Open the SQLite file and run migrations                                       |
| `git::unpushed::unpushed()`                           | `src-tauri/src/git/unpushed.rs`          | List the commits that are not pushed yet                                      |
| `git::repo::inspect()`                                | `src-tauri/src/git/repo.rs`              | Find a repo root, name and remotes from any path inside it                    |
| `azure::api()`, `azure::segment()`                    | `src-tauri/src/providers/azure.rs`       | Add the API version to a path, and make a name safe for a path                |
| `azure_pulls::build_patch()`                          | `src-tauri/src/providers/azure_pulls.rs` | Build a git patch from the two sides of each file, as Azure has no patch call |
