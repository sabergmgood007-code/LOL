use crate::state::AppState;
use companion_analyzer::{analyze_player, compute_player_score, detect_premade_groups};
use companion_lcu::{
    LcuClient,
    gameflow::{GameData, Member},
};
use companion_model::{
    ChampSelectPlayer, Error, GameflowPhase, MatchSummary, MatchSummaryInput, Result,
    ScoutedPlayer, ScoutingSnapshot,
};
use std::{sync::Arc, time::Instant};

fn selected(p: ChampSelectPlayer) -> Member {
    Member {
        champion_id: p.picked_champion_id().unwrap_or_default(),
        puuid: p.puuid.unwrap_or_default(),
        selected_position: p.assigned_position,
        ..Default::default()
    }
}

fn inputs(games: &[MatchSummary]) -> Vec<MatchSummaryInput> {
    games
        .iter()
        .filter(|g| g.game_duration_secs >= 300 && !g.game_ended_in_early_surrender)
        .map(|g| MatchSummaryInput {
            champion_id: g.champion_id,
            win: g.win,
            kills: g.kills,
            deaths: g.deaths,
            assists: g.assists,
            creep_score: g.cs,
            duration_secs: g.game_duration_secs as u32,
            vision_score: Some(g.vision_score),
            game_creation_ms: g.game_creation,
        })
        .collect()
}

async fn scout(
    lcu: Arc<LcuClient>,
    m: Member,
    side: &'static str,
    is_self: bool,
) -> (ScoutedPlayer, Vec<i64>) {
    let puuid = m.puuid;
    let history = lcu.matches_by_puuid(&puuid, 0, 14).await;
    let history_unavailable = history.is_err();
    let games = history.unwrap_or_default();
    let ranked = lcu.ranked_stats_by_puuid(&puuid).await.ok();
    let mut name = match (m.riot_id_game_name.trim(), m.riot_id_tag_line.trim()) {
        ("", _) => m.summoner_name,
        (game, "") => game.to_owned(),
        (game, tag) => format!("{game}#{tag}"),
    };
    let mut icon = m.profile_icon_id;
    if (name.trim().is_empty() || icon == 0)
        && let Ok(profile) = lcu.summoner_by_puuid(&puuid).await
    {
        if name.trim().is_empty() {
            name = profile.effective_name().into_owned();
        }
        if icon == 0 {
            icon = profile.profile_icon_id;
        }
    }
    let analysis = analyze_player(
        &puuid,
        (!name.is_empty()).then(|| name.clone()),
        &inputs(&games),
    );
    let (score, tier) = compute_player_score(&analysis);
    (
        ScoutedPlayer {
            puuid,
            summoner_name: name,
            profile_icon_id: icon,
            side: side.into(),
            champion_id: m.champion_id,
            assigned_position: m.selected_position,
            is_self,
            ranked,
            analysis,
            score,
            tier_label: tier.into(),
            premade_group: None,
            note: None,
            history_unavailable,
        },
        games.iter().map(|g| g.game_id).collect(),
    )
}

fn is_red(data: &GameData, me: &str) -> bool {
    data.team_two.iter().any(|m| m.puuid == me)
}

pub async fn snapshot(state: &AppState) -> Result<ScoutingSnapshot> {
    let start = Instant::now();
    let lcu = state.current_lcu()?;
    let phase = lcu.gameflow_phase().await?;
    let mut out = ScoutingSnapshot {
        stage: "idle".into(),
        self_side: "blue".into(),
        ..Default::default()
    };
    if !matches!(
        phase,
        GameflowPhase::ChampSelect
            | GameflowPhase::GameStart
            | GameflowPhase::InProgress
            | GameflowPhase::Reconnect
    ) {
        out.computed_in_ms = start.elapsed().as_millis() as u64;
        return Ok(out);
    }
    let me = lcu
        .current_summoner()
        .await?
        .puuid
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| Error::Parse("当前玩家缺少 PUUID".into()))?;
    let (queue, blue, red, on_red) = if phase == GameflowPhase::ChampSelect {
        out.stage = "champ_select".into();
        let session = lcu.champ_select_session().await?;
        let data = lcu.gameflow_session().await.unwrap_or_default().game_data;
        let on_red = session
            .my_team
            .iter()
            .find_map(|p| p.team)
            .map_or_else(|| is_red(&data, &me), |team| matches!(team, 2 | 200));
        let ours = session.my_team.into_iter().map(selected).collect();
        let theirs = session.their_team.into_iter().map(selected).collect();
        if on_red {
            (data.queue, theirs, ours, true)
        } else {
            (data.queue, ours, theirs, false)
        }
    } else {
        out.stage = "in_game".into();
        let data = lcu.gameflow_session().await?.game_data;
        let on_red = is_red(&data, &me);
        (data.queue, data.team_one, data.team_two, on_red)
    };
    out.queue_id = queue.id;
    out.game_mode = queue.game_mode;
    if on_red {
        out.self_side = "red".into();
    }

    // 最多四名玩家并发，每名玩家的请求串行。按原始槽位恢复顺序。
    let mut roster = blue
        .into_iter()
        .map(|m| ("blue", m))
        .chain(red.into_iter().map(|m| ("red", m)))
        .filter(|(_, m)| !m.puuid.trim().is_empty())
        .enumerate();
    let mut tasks = tokio::task::JoinSet::new();
    let mut results = Vec::new();
    loop {
        while tasks.len() < 4 {
            let Some((index, (side, m))) = roster.next() else {
                break;
            };
            let is_self = m.puuid == me;
            let request = scout(lcu.clone(), m, side, is_self);
            tasks.spawn(async move { (index, request.await) });
        }
        let Some(result) = tasks.join_next().await else {
            break;
        };
        results.push(result.map_err(|e| Error::LcuRequest(e.to_string()))?);
    }
    results.sort_by_key(|(index, _)| *index);
    let mut blue_ids = vec![];
    let mut red_ids = vec![];
    let mut ids = vec![];
    for (_, (player, games)) in results {
        ids.push(player.puuid.clone());
        let history = (player.puuid.clone(), games);
        if player.side == "blue" {
            blue_ids.push(history);
            out.blue_team.push(player);
        } else {
            red_ids.push(history);
            out.red_team.push(player);
        }
    }
    let notes = state.get_notes_batch(&ids)?;
    for (team, histories) in [(&mut out.blue_team, blue_ids), (&mut out.red_team, red_ids)] {
        let mut groups = detect_premade_groups(&histories);
        for player in team {
            player.premade_group = groups.remove(&player.puuid);
            player.note = notes.iter().find(|n| n.puuid == player.puuid).cloned();
        }
    }
    out.computed_in_ms = start.elapsed().as_millis() as u64;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn failed_lookups_preserve_player() {
        let client = LcuClient::new(
            &companion_model::ConnParams::new(0, 0, "test"),
            companion_http::loopback_client().unwrap(),
        );
        // 非法路径字符触发 LCU 本地校验失败，不发网络请求。
        let member = Member {
            puuid: "bad/id".into(),
            riot_id_game_name: "玩家".into(),
            riot_id_tag_line: "国服".into(),
            ..Default::default()
        };
        let (player, ids) = scout(Arc::new(client), member, "red", false).await;
        assert!(player.history_unavailable);
        assert!(player.ranked.is_none());
        assert!(ids.is_empty());
        assert_eq!(player.summoner_name, "玩家#国服");
        assert_eq!(player.tier_label, "样本不足");
    }
    #[test]
    fn excludes_remakes_at_duration_boundary() {
        let game = MatchSummary {
            game_duration_secs: 300,
            champion_id: 99,
            ..Default::default()
        };
        let games = [
            MatchSummary {
                game_duration_secs: 299,
                ..game.clone()
            },
            MatchSummary {
                game_ended_in_early_surrender: true,
                ..game.clone()
            },
            game,
        ];
        let valid = inputs(&games);
        assert_eq!(valid.len(), 1);
        assert_eq!(valid[0].champion_id, 99);
    }
}
