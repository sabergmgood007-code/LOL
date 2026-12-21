//! 峡谷伴侣 —— Tauri 桌面端外壳。
//!
//! 这一层只做三件事：组装各个 crate（依赖注入）、把 Rust 事件转发给前端、暴露 IPC 命令。
//! 业务逻辑全部在 `crates/` 里，这里不写规则。

mod commands;
mod logging;
mod scouting;
mod snapshot;
mod state;
mod supervisor;

use std::sync::Arc;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 必须最先注册：它负责识别"第二次启动"，并把已有窗口拉到前台
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        // 记住窗口的位置与大小
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            commands::client_apply_rune_page,
            commands::client_swap_bench_champion,
            commands::client_get_champ_select,
            commands::client_get_snapshot,
            commands::client_refresh,
            commands::client_get_match_history,
            commands::client_lookup_summoner,
            commands::client_get_summoner_matches,
            commands::client_get_match_detail,
            commands::client_accept_ready_check,
            commands::live_get_snapshot,
            commands::live_get_scouting,
            commands::client_send_champ_select_message,
            commands::notes_list,
            commands::notes_get_batch,
            commands::notes_upsert,
            commands::notes_delete,

            commands::settings_get,
            commands::settings_update,
            commands::assets_get_versions,
            commands::assets_list_champions,
            commands::assets_sync_champions,
            commands::aram_get_balance_map,
            commands::aram_get_tier_list,
            commands::aram_get_champion_build,
            commands::champion_get_build,
            commands::aram_list_augments,
            commands::aram_sync_augments,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            logging::init(&handle)?;

            let state = Arc::new(state::AppState::init(&handle)?);
            app.manage(state.clone());
            supervisor::start(state.clone());

            // 英雄表在后台静默同步：失败不影响使用（本地已有上一份数据），下次启动再试
            let assets = state.assets.clone();
            tauri::async_runtime::spawn(async move {
                match assets.sync_champions().await {
                    Ok(report) => tracing::info!(
                        version = %report.to_version,
                        records = report.records,
                        updated = report.updated,
                        "champion assets checked"
                    ),
                    Err(e) => tracing::warn!(error = %e, "champion asset sync failed, will retry next start"),
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
