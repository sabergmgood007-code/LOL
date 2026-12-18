//! IPC 命令。前端只经由 `src/lib/ipc/commands.ts` 调用这里。
//!
//! 命名规则：`资源_动作`；参数名在 JS 侧自动转成 camelCase。
//! 所有命令都返回 [`Result`]：异步命令借用 `State` 时必须返回 `Result`（Tauri 的要求），
//! 顺带保证错误以 `{ code, message }` 的形式到达前端。

use std::sync::Arc;

use companion_assets::SyncReport;
use companion_live::LiveSnapshot;
use companion_model::{
    AppEvent, AppSettings, AssetVersion, ChampionRecord, ClientSnapshot, MatchSummary, Result,
};
use tauri::State;

use crate::state::AppState;

// —— 客户端 ——

/// 当前已知状态的快照。纯读缓存，不访问客户端。
#[tauri::command]
pub async fn client_get_snapshot(state: State<'_, Arc<AppState>>) -> Result<ClientSnapshot> {
    Ok(state.snapshot())
}

/// 主动向客户端重新拉取阶段、召唤师与段位，并把变化推给前端。
#[tauri::command]
pub async fn client_refresh(state: State<'_, Arc<AppState>>) -> Result<ClientSnapshot> {
    let lcu = state.current_lcu()?;
    let phase = lcu.gameflow_phase().await?;
    let summoner = lcu.current_summoner().await?;
    let ranked = lcu.current_ranked_stats().await?;

    state.emit(AppEvent::summoner(summoner));
    state.emit(AppEvent::ranked(ranked));
    state.emit(AppEvent::phase(phase));
    Ok(state.snapshot())
}

#[tauri::command]
pub async fn client_get_match_history(
    state: State<'_, Arc<AppState>>,
    count: Option<u32>,
) -> Result<Vec<MatchSummary>> {
    let count = count.unwrap_or(20).clamp(1, 40);
    state
        .current_lcu()?
        .current_summoner_matches(0, count - 1)
        .await
}

/// 手动接受对局（界面上的"接受"按钮）。
#[tauri::command]
pub async fn client_accept_ready_check(state: State<'_, Arc<AppState>>) -> Result<()> {
    state.current_lcu()?.accept_ready_check().await
}

// —— 局内实时数据 ——

#[tauri::command]
pub async fn live_get_snapshot(state: State<'_, Arc<AppState>>) -> Result<LiveSnapshot> {
    state.live.snapshot().await
}

// —— 设置 ——

#[tauri::command]
pub async fn settings_get(state: State<'_, Arc<AppState>>) -> Result<AppSettings> {
    Ok(state.settings())
}

/// 整份保存。数据量很小，直接在异步命令里同步写 SQLite 即可。
#[tauri::command]
pub async fn settings_update(
    state: State<'_, Arc<AppState>>,
    settings: AppSettings,
) -> Result<AppSettings> {
    state.save_settings(settings)
}

// —— 静态资源 ——

#[tauri::command]
pub async fn assets_get_versions(state: State<'_, Arc<AppState>>) -> Result<Vec<AssetVersion>> {
    state.assets.versions()
}

#[tauri::command]
pub async fn assets_list_champions(state: State<'_, Arc<AppState>>) -> Result<Vec<ChampionRecord>> {
    state.assets.champions()
}

/// 手动触发一次英雄表同步（启动时后台也会自动同步）。
#[tauri::command]
pub async fn assets_sync_champions(state: State<'_, Arc<AppState>>) -> Result<SyncReport> {
    state.assets.sync_champions().await
}
