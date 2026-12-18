//! 英雄静态数据与选人会话。

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// 英雄静态表里的一条记录，来自 DDragon `champion.json`。
///
/// `id` 是各接口返回的 championId；`alias` 是资源文件名，例如 `"Aatrox"`，
/// 拼头像地址时用的是它而不是中文名。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionRecord {
    pub id: i64,
    pub alias: String,
    pub name: String,
}

/// 选人阶段一名玩家在选人界面里的格子信息，来自 `/lol-champ-select/v1/session`。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ChampSelectPlayer {
    pub cell_id: i64,
    pub team: Option<i32>,
    pub puuid: Option<String>,
    pub summoner_id: Option<Value>,
    /// 未选时 LCU 给 0 或负数，读取请用 [`ChampSelectPlayer::picked_champion_id`]。
    pub champion_id: Option<i64>,
    /// `top` / `jungle` / `middle` / `bottom` / `utility` / `''`（自动分配）
    pub assigned_position: Option<String>,
}

impl ChampSelectPlayer {
    pub fn picked_champion_id(&self) -> Option<i64> {
        self.champion_id.filter(|id| *id > 0)
    }
}

/// 选人计时器。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ChampSelectTimer {
    /// `BAN_PICK` / `FINALIZATION` / `GAME_STARTING` …
    pub phase: Option<String>,
    pub total_time_in_phase: Option<i64>,
    /// 当前阶段剩余毫秒数。
    pub time_left_in_phase: Option<i64>,
}

/// `/lol-champ-select/v1/session`，不在选人阶段时该接口返回 404。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ChampSelectSession {
    pub local_player_cell_id: Option<i64>,
    pub my_team: Vec<ChampSelectPlayer>,
    /// 注意：对方队伍通常只在前排可见信息时才有内容。
    pub their_team: Vec<ChampSelectPlayer>,
    pub timer: Option<ChampSelectTimer>,
}

impl ChampSelectSession {
    pub fn local_player(&self) -> Option<&ChampSelectPlayer> {
        let cell = self.local_player_cell_id?;
        self.my_team.iter().find(|p| p.cell_id == cell)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_finds_local_player_by_cell() {
        let session: ChampSelectSession = serde_json::from_str(
            r#"{"localPlayerCellId":3,"myTeam":[{"cellId":0,"championId":0},{"cellId":3,"puuid":"me","championId":103,"assignedPosition":"middle"}],"theirTeam":[]}"#,
        )
        .unwrap();
        let me = session.local_player().unwrap();
        assert_eq!(me.picked_champion_id(), Some(103));
        assert!(session.my_team[0].picked_champion_id().is_none());
    }
}
