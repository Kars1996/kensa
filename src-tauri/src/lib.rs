mod tray;
mod commands;
mod dev_marker;
mod devtools;
mod error;
mod git;
mod lsp;
mod providers;
mod secrets;
mod state;
mod store;
mod util;

use tauri::Manager;
use tauri_specta::{Builder, collect_commands};

use crate::state::AppState;

const BINDINGS_PATH: &str = "../src/lib/bindings.gen.ts";

fn specta_builder() -> Builder<tauri::Wry> {
    // One TypeScript type per Rust type. Without this, an Option field gives a second Deserialize type.
    Builder::<tauri::Wry>::new().disable_serde_phases().commands(collect_commands![
        commands::settings::get_settings,
        commands::settings::set_setting,
        commands::settings::get_cache_size,
        commands::settings::get_cache_breakdown,
        commands::settings::clear_cache,
        commands::settings::write_settings_file,
        commands::settings::read_settings_file,
        commands::local::list_local_repos,
        commands::local::add_local_repo,
        commands::local::remove_local_repo,
        commands::local::get_unpushed,
        commands::local::get_commit_detail,
        commands::local::get_branch_stats,
        commands::local::get_branch_diff,
        commands::local::get_status,
        commands::local::get_changes_patch,
        commands::local::read_file_version,
        commands::local::stage_files,
        commands::local::unstage_files,
        commands::local::discard_changes,
        commands::local::list_branches,
        commands::local::switch_branch,
        commands::local::create_branch,
        commands::local::get_pull_request_url,
        commands::local::stash_changes,
        commands::local::delete_branch,
        commands::local::fetch_remote,
        commands::local::get_repo_overview,
        commands::local::get_log,
        commands::local::open_in_editor,
        commands::attention::set_attention,
        commands::autostart::get_autostart,
        commands::autostart::set_autostart,
        commands::notes::edit_note,
        commands::notes::delete_note,
        commands::notes::get_reactions,
        commands::notes::toggle_reaction,
        commands::notes::get_member_role,
        commands::notes::get_project_roles,
        commands::notes::get_latest_commenter,
        commands::local::scan_repos,
        commands::local::undo_last_commit,
        commands::local::amend_commit_message,
        commands::local::default_code_folders,
        commands::local::ignore_paths,
        commands::watch::watch_repo,
        commands::watch::unwatch_repo,
        commands::inbox::list::get_inbox,
        commands::inbox::list::refresh_inbox,
        commands::inbox::detail::get_merge_request,
        commands::inbox::actions::rerequest_review,
        commands::reviewers::change_reviewer,
        commands::reviewers::change_assignee,
        commands::reviewers::change_labels,
        commands::inbox::detail::get_merge_request_patch,
        commands::inbox::detail::get_merge_request_commits,
        commands::inbox::detail::get_merge_request_pipeline,
        commands::inbox::detail::get_merge_request_versions,
        commands::inbox::detail::get_range_patch,
        commands::inbox::detail::get_merge_request_file,
        commands::inbox::media::get_merge_request_image,
        commands::local::read_image_version,
        commands::inbox::list::get_past_merge_requests,
        commands::inbox::media::get_asset,
        commands::inbox::media::get_media,
        commands::inbox::media::save_asset,
        commands::inbox::media::save_merge_request_media,
        commands::local::save_local_media,
        commands::inbox::discussions::get_discussions,
        commands::inbox::discussions::post_comment,
        commands::inbox::discussions::post_diff_comment,
        commands::inbox::discussions::resolve_thread,
        commands::inbox::discussions::get_draft_notes,
        commands::inbox::discussions::add_draft_note,
        commands::inbox::discussions::delete_draft_note,
        commands::inbox::discussions::submit_review,
        commands::uploads::upload_file,
        commands::uploads::upload_file_path,
        commands::s3::s3_secret_saved,
        commands::s3::s3_set_secret,
        commands::s3::s3_clear_secret,
        commands::s3::s3_test,
        commands::uploads::upload_issue_file_path,
        commands::inbox::actions::update_merge_request,
        commands::inbox::actions::approve_merge_request,
        commands::inbox::actions::merge_merge_request,
        commands::inbox::actions::rebase_merge_request,
        commands::inbox::list::open_pull_request,
        commands::inbox::actions::list_milestones,
        commands::instances::list_instances,
        commands::instances::add_gitlab_instance,
        commands::instances::add_github_instance,
        commands::instances::add_azure_instance,
        commands::issues::list_issues,
        commands::issues::refresh_issues,
        commands::issues::get_issue,
        commands::issues::refresh_issue,
        commands::issues::update_issue,
        commands::issues::add_issue_comment,
        commands::issues::edit_issue_comment,
        commands::issues::delete_issue_comment,
        commands::issues::upload_issue_attachment,
        commands::issues::create_issue,
        commands::issues::list_issue_options,
        commands::issues::delete_issue,
        commands::issues::restore_issue,
        commands::issues::destroy_deleted_issue,
        commands::issues::list_deleted_issues,
        commands::issues::load_issue_requests,
        commands::issue_links::list_request_issues,
        commands::issue_links::suggest_request_issues,
        commands::issue_links::link_issue_to_request,
        commands::issue_links::unlink_issue_from_request,
        commands::issue_links::link_commit_to_issue,
        commands::issue_links::list_issues_for_commit,
        commands::issue_links::unlink_commit_from_issue,
        commands::issue_links::search_pull_requests,
        commands::issue_links::link_issue_to_request_by_path,
        commands::instances::get_connection_report,
        commands::remote::list_remote_repos,
        commands::remote::list_remote_owners,
        commands::remote::warm_remote_repos,
        commands::remote::refresh_remote_repos,
        commands::remote::search_people,
        commands::remote::clone_repo,
        commands::instances::check_instance,
        commands::instances::get_token_expiry,
        commands::instances::replace_instance_token,
        commands::instances::set_instance_polling,
        commands::instances::remove_instance,
        commands::local::list_contributors,
        crate::tray::set_close_to_tray,
        crate::tray::show_main_window,
        crate::tray::hide_tray,
        crate::tray::quit_app,
        crate::tray::fit_tray,
        commands::ai::ai_key_saved,
        commands::ai::ai_set_key,
        commands::ai::ai_clear_key,
        commands::ai::ai_agents,
        commands::ai::ai_complete,
        commands::ai::ai_complete_json,
        commands::local::match_local_repo,
        commands::local::set_remote_url,
        commands::local::detect_editors,
        commands::local::get_git_info,
        commands::local::add_worktree,
        commands::local::cherry_pick_commit,
        commands::local::get_commit_state,
        commands::local::get_revert_preview,
        commands::local::revert_commit,
        commands::local::create_branch_at,
        commands::local::checkout_commit,
        commands::local::get_reset_preview,
        commands::local::reset_to_commit,
        commands::local::get_compare_patch,
        commands::local::get_repo_web_url,
        commands::local::get_repo_work_items,
        commands::pull_requests::get_pr_context,
        commands::pull_requests::list_remote_branches,
        commands::pull_requests::get_pr_templates,
        commands::pull_requests::get_branch_range,
        commands::pull_requests::search_request_people,
        commands::mentions::search_mention_people,
        commands::pull_requests::list_request_labels,
        commands::pull_requests::create_merge_request,
        commands::pull_requests::find_existing_request,
        commands::inbox::detail::get_pipeline_findings,
        commands::inbox::actions::apply_suggestion,
        commands::inbox::actions::cancel_auto_merge,
        commands::inbox::detail::retry_pipeline,
        commands::inbox::detail::retry_job,
        commands::inbox::detail::get_job_log,
        commands::git_ops::commit_changes,
        commands::git_ops::push_branch,
        commands::git_ops::pull_branch,
        commands::git_ops::cancel_git_op,
        commands::git_ops::get_repo_hooks,
        commands::git_ops::parse_git_output,
        commands::git_ops::read_context_lines,
        commands::conflicts::prepare_conflicts,
        commands::conflicts::conflict_status,
        commands::conflicts::get_conflict_file,
        commands::conflicts::save_conflict_resolution,
        commands::conflicts::choose_conflict_side,
        commands::conflicts::resolve_all_conflicts,
        commands::conflicts::reopen_conflict_file,
        commands::conflicts::commit_conflicts,
        commands::conflicts::push_conflicts,
        commands::conflicts::abort_conflicts,
        commands::work_flow::work_branch_name,
        commands::work_flow::checkout_request_branch,
        commands::work_flow::prepare_work_branch,
        commands::work_flow::linked_for_branch,
        commands::work_flow::save_text_file,
        commands::dev::get_dev_logs,
        commands::dev::clear_dev_logs,
        commands::dev::get_network_log,
        commands::dev::clear_network_log,
        commands::dev::log_ui_event,
        commands::personal::personal_list,
        commands::personal::personal_list_todos,
        commands::personal::personal_open_count,
        commands::personal::personal_create,
        commands::personal::personal_update,
        commands::personal::personal_delete,
        commands::personal::personal_reorder,
        commands::personal::personal_search,
        commands::personal::personal_export,
        commands::personal::personal_repo_origin,
        commands::lsp::lsp_status,
        commands::lsp::lsp_hover,
        commands::lsp::lsp_definition,
        commands::lsp::lsp_references,
        commands::lsp::lsp_servers,
        commands::lsp::lsp_test,
        commands::lsp::lsp_install,
        commands::lsp::lsp_stop_all,
    ])
}

/// The "Start hidden in the tray when the computer starts" setting. On unless the user turned it off.
fn start_in_tray(state: &AppState) -> bool {
    tauri::async_runtime::block_on(async {
        let saved = match state.db().await {
            Ok(db) => store::settings::all(db).await.unwrap_or_default(),
            Err(_) => return true,
        };
        saved.get("startMinimized").is_none_or(|value| value.trim() != "false")
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let specta = specta_builder();
    // Write the TypeScript bindings on every debug start.
    #[cfg(debug_assertions)]
    specta
        .export(specta_typescript::Typescript::default(), BINDINGS_PATH)
        .expect("failed to export TypeScript bindings");
    // `KENSA_EXPORT_BINDINGS=1 cargo run` writes the bindings and exits before any window opens.
    if std::env::var_os("KENSA_EXPORT_BINDINGS").is_some() {
        return;
    }

    let builder = tauri::Builder::default()
        // Must come first. A second start does not open a second app. It shows the running window.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // A second start by the sign-in entry stays quiet. Any other start brings the window forward.
            if commands::autostart::is_autostart_launch(&args) {
                return;
            }
            tray::hide_popovers(app);
            tray::show_main(app);
        }))
        // Remembers the main window's size, position, maximised and full-screen state. Not the
        // visible flag: closing to the tray hides the window, and the next start must not copy
        // that. Not the frame: the title bar is drawn by the app and the frame plugin owns it.
        // The tray windows place themselves each time.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED
                        | tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                .with_denylist(&["tray", "traymenu"])
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        // The frame plugin adds the native Snap Layouts overlay over the maximise button. The UI draws the controls. It does nothing on macOS.
        .plugin(
            tauri_plugin_frame::FramePluginBuilder::new()
                .auto_titlebar(true)
                .titlebar_height(40)
                .button_width(46)
                .close_hover_bg("rgba(196,43,28,1)")
                .button_hover_bg("rgba(255,255,255,0.08)")
                .build(),
        )
        .on_window_event(tray::on_window_event)
        .invoke_handler(specta.invoke_handler())
        .setup(move |app| {
            specta.mount_events(app);
            let data_dir = app.path().app_data_dir()?;
            app.manage(AppState::new(data_dir));
            app.manage(tray::CloseToTray::default());
            app.manage(tray::TrayClicks::default());
            app.manage(commands::attention::Attention::default());
            app.manage(lsp::LspManager::default());
            // Debug builds say so in the window title, so a dev build is never taken for a release.
            #[cfg(debug_assertions)]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Kensa (dev)");
            }
            tray::build(app.handle())?;
            // Debug builds put the DEV marker on the icon and the tray from the start.
            commands::attention::init(app.handle());
            // The window starts hidden (see tauri.conf.json), so it opens in its saved place with
            // no flash. Only a start at sign-in can stay in the tray, and only when the setting is
            // on. A manual start always shows the window.
            if let Some(window) = app.get_webview_window("main") {
                let args: Vec<String> = std::env::args().collect();
                let hidden = commands::autostart::start_hidden(&args, start_in_tray(&app.state::<AppState>()));
                if !hidden {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            // An entry written by an older version gets the sign-in argument.
            std::thread::spawn(commands::autostart::refresh_entry);
            devtools::set_handle(app.handle().clone());
            // Open the database while the window loads, so the first command does not wait for it.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Old conflict worktrees go first, so they never pile up on disk.
                git::conflicts::cleanup_stale(handle.state::<AppState>().data_dir()).await;
                let _ = handle.state::<AppState>().db().await;
            });
            Ok(())
        });

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Stop the language servers, so no process stays behind.
            if let tauri::RunEvent::Exit = event {
                let manager = app.state::<lsp::LspManager>().inner().clone();
                tauri::async_runtime::block_on(manager.shutdown_all());
            }
        });
}
