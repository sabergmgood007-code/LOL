//! IPC 命令。前端只经由 `src/lib/ipc/commands.ts` 调用这里。
//!
//! 命名规则：`资源_动作`；参数名在 JS 侧自动转成 camelCase。
//! 所有命令都返回 [`Result`]：异步命令借用 `State` 时必须返回 `Result`（Tauri 的要求），
//! 顺带保证错误以 `{ code, message }` 的形式到达前端。

use std::sync::Arc;

use companion_assets::SyncReport;
use companion_live::LiveSnapshot;
use companion_model::{
    AppEvent, AppSettings, AssetVersion, ChampionRecord, ClientSnapshot, Error, MatchDetail,
    MatchSummary, PlayerNote, Result, ScoutingSnapshot, SummonerProfile,
};
use companion_model::{
    AramBalanceMap, AramChampionBuild, AramTierList, AugmentRecord, ChampionBuild,
};
use tauri::State;

use crate::state::AppState;
use companion_automation::LcuActions;
use companion_model::{AppliedRunePage, ChampSelectSummary, RunePageInput};
#[tauri::command]
pub async fn client_apply_rune_page(
    state: State<'_, Arc<AppState>>,
    page: RunePageInput,
) -> Result<AppliedRunePage> {
    state.current_lcu()?.apply_rune_page(&page).await
}
#[tauri::command]
pub async fn client_get_champ_select(
    state: State<'_, Arc<AppState>>,
) -> Result<Option<ChampSelectSummary>> {
    Ok(state.champ_select())
}
#[tauri::command]
pub async fn client_swap_bench_champion(
    state: State<'_, Arc<AppState>>,
    champion_id: i64,
) -> Result<()> {
    state.current_lcu()?.swap_bench_champion(champion_id).await
}

#[tauri::command]
pub async fn notes_list(state: State<'_, Arc<AppState>>) -> Result<Vec<PlayerNote>> {
    state.list_notes()
}
#[tauri::command]
pub async fn notes_get_batch(
    state: State<'_, Arc<AppState>>,
    puuids: Vec<String>,
) -> Result<Vec<PlayerNote>> {
    state.get_notes_batch(&puuids)
}
#[tauri::command]
pub async fn notes_upsert(
    state: State<'_, Arc<AppState>>,
    puuid: String,
    tag: String,
    note: String,
) -> Result<PlayerNote> {
    state.upsert_note(&puuid, &tag, &note)
}
#[tauri::command]
pub async fn notes_delete(state: State<'_, Arc<AppState>>, puuid: String) -> Result<()> {
    state.delete_note(&puuid)
}

#[tauri::command]
pub async fn live_get_scouting(state: State<'_, Arc<AppState>>) -> Result<ScoutingSnapshot> {
    crate::scouting::snapshot(&state).await
}

#[tauri::command]
pub async fn client_send_champ_select_message(
    state: State<'_, Arc<AppState>>,
    message: String,
) -> Result<()> {
    if message.trim().is_empty() {
        return Err(Error::Parse("消息不能为空".into()));
    }
    state
        .current_lcu()?
        .send_champ_select_message(&message)
        .await
}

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

#[tauri::command]
pub async fn client_lookup_summoner(
    state: State<'_, Arc<AppState>>,
    query: String,
) -> Result<SummonerProfile> {
    let lcu = state.current_lcu()?;
    let summoner = lcu.lookup_summoner(&query).await?;
    let ranked = match summoner.puuid.as_deref() {
        Some(id) => lcu
            .ranked_stats_by_puuid(id)
            .await
            .inspect_err(|error| tracing::warn!(%error,"summoner ranked stats unavailable"))
            .ok(),
        None => None,
    };
    Ok(SummonerProfile { summoner, ranked })
}

fn page_bounds(beg_index: Option<u32>, end_index: Option<u32>) -> (u32, u32) {
    let beg = beg_index.unwrap_or(0);
    let end = end_index
        .unwrap_or_else(|| beg.saturating_add(19))
        .clamp(beg, beg.saturating_add(39));
    (beg, end)
}

#[tauri::command]
pub async fn client_get_summoner_matches(
    state: State<'_, Arc<AppState>>,
    puuid: Option<String>,
    beg_index: Option<u32>,
    end_index: Option<u32>,
) -> Result<Vec<MatchSummary>> {
    let lcu = state.current_lcu()?;
    let (beg, end) = page_bounds(beg_index, end_index);
    match puuid.as_deref().map(str::trim) {
        None | Some("") => lcu.current_summoner_matches(beg, end).await,
        Some(id) => lcu.matches_by_puuid(id, beg, end).await,
    }
}

#[tauri::command]
pub async fn client_get_match_detail(
    state: State<'_, Arc<AppState>>,
    game_id: i64,
) -> Result<MatchDetail> {
    state.current_lcu()?.match_detail(game_id).await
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

#[tauri::command]
pub async fn aram_get_balance_map(
    state: State<'_, Arc<AppState>>,
    force_refresh: Option<bool>,
) -> Result<AramBalanceMap> {
    state
        .assets
        .aram_balance_map(force_refresh.unwrap_or_default())
        .await
}

#[tauri::command]
pub async fn aram_get_tier_list(
    state: State<'_, Arc<AppState>>,
    force_refresh: Option<bool>,
) -> Result<AramTierList> {
    state
        .assets
        .aram_tier_list(force_refresh.unwrap_or_default())
        .await
}

#[tauri::command]
pub async fn champion_get_build(
    state: State<'_, Arc<AppState>>,
    champion_id: i64,
    mode: Option<String>,
    position: Option<String>,
    force_refresh: Option<bool>,
) -> Result<ChampionBuild> {
    state
        .assets
        .champion_build(
            champion_id,
            mode.as_deref().unwrap_or_default(),
            position.as_deref(),
            force_refresh.unwrap_or_default(),
        )
        .await
}

#[tauri::command]
pub async fn aram_get_champion_build(
    state: State<'_, Arc<AppState>>,
    champion_id: i64,
    force_refresh: Option<bool>,
) -> Result<AramChampionBuild> {
    state
        .assets
        .aram_champion_build(champion_id, force_refresh.unwrap_or_default())
        .await
}

#[tauri::command]
pub async fn aram_list_augments(
    state: State<'_, Arc<AppState>>,
    aram_only: Option<bool>,
) -> Result<Vec<AugmentRecord>> {
    state.assets.list_augments(aram_only.unwrap_or_default())
}

#[tauri::command]
pub async fn aram_sync_augments(state: State<'_, Arc<AppState>>) -> Result<SyncReport> {
    state.assets.sync_augments().await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn page_bounds_are_inclusive_and_never_overflow() {
        assert_eq!(page_bounds(None, None), (0, 19));
        assert_eq!(page_bounds(Some(20), Some(100)), (20, 59));
        assert_eq!(page_bounds(Some(20), Some(4)), (20, 20));
        assert_eq!(page_bounds(Some(u32::MAX), None), (u32::MAX, u32::MAX));
    }
}
