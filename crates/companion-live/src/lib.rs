//! `companion-live` —— 局内实时数据适配器（Live Client Data API）。
//!
//! 对局进行中，游戏进程会在 `https://127.0.0.1:2999` 暴露一组只读的 HTTPS 接口
//! （自签名证书、无需鉴权）。它和 LCU 是两个彼此独立的服务：
//! LCU 跟随客户端进程，而 2999 只在游戏进程存活期间可用，对局一结束连接就断。
//!
//! HTTP 客户端由调用方注入 —— 需要一个"接受本机自签名证书"的客户端，见 `companion-http`。

use std::time::Duration;

use companion_model::{Error, Result};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize, de::DeserializeOwned};

pub const LIVE_CLIENT_BASE_URL: &str = "https://127.0.0.1:2999";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(3);

/// 队伍标识。Live Client 沿用内部命名：`ORDER` 是蓝方，`CHAOS` 是红方。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Blue,
    Red,
}

impl Side {
    pub fn parse(team: &str) -> Option<Self> {
        match team {
            "ORDER" => Some(Self::Blue),
            "CHAOS" => Some(Self::Red),
            _ => None,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Blue => "蓝方",
            Self::Red => "红方",
        }
    }
}

/// `/liveclientdata/allgamedata` 中本程序用得到的字段。
///
/// 这个接口的字段会随版本增减，所以全部可缺省；不认识的字段直接忽略。
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AllGameData {
    pub game_id: u64,
    /// 对局已进行的秒数（含小数）。
    pub game_time: f64,
    pub map_name: String,
    pub map_number: u32,
    pub game_mode: String,
    pub players: Vec<LivePlayer>,
    pub teams: Vec<LiveTeam>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct LivePlayer {
    pub champion_name: String,
    pub is_bot: bool,
    pub is_dead: bool,
    pub respawns_in: f64,
    pub scores: PlayerScores,
    pub summoner_name: String,
    pub summoner_id: Option<String>,
    pub team: String,
    /// `top` / `jungle` / `middle` / `bottom` / `utility`，仅观战或回放时有值
    pub position: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct PlayerScores {
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub creep_score: u32,
    pub ward_score: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct LiveTeam {
    pub team: String,
    pub baron_kills: u32,
    pub champion_kills: u32,
    pub dragon_kills: u32,
    pub inhibitor_kills: u32,
    pub rift_herald_kills: u32,
    pub tower_kills: u32,
}

/// 给前端的精简快照：已换算好队伍归属和 KDA，前端拿到即可渲染。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSnapshot {
    pub game_time_secs: u64,
    pub map_name: String,
    pub game_mode: String,
    pub teams: Vec<TeamSnapshot>,
    /// 蓝方在前，红方在后。
    pub players: Vec<PlayerSnapshot>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamSnapshot {
    pub side: Side,
    pub kills: u32,
    pub baron_kills: u32,
    pub dragon_kills: u32,
    pub tower_kills: u32,
    pub inhibitor_kills: u32,
    pub rift_herald_kills: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSnapshot {
    pub side: Side,
    pub summoner_name: String,
    pub champion_name: String,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub creep_score: u32,
    pub ward_score: u32,
    pub is_dead: bool,
    /// 已死亡时距复活的剩余秒数。
    pub respawns_in_secs: Option<u64>,
    /// `(击杀 + 助攻) / max(死亡, 1)`
    pub kda: f32,
}

impl From<&AllGameData> for LiveSnapshot {
    fn from(data: &AllGameData) -> Self {
        let teams = [Side::Blue, Side::Red]
            .into_iter()
            .map(|side| {
                let team = data
                    .teams
                    .iter()
                    .find(|t| Side::parse(&t.team) == Some(side));
                TeamSnapshot {
                    side,
                    kills: team.map(|t| t.champion_kills).unwrap_or(0),
                    baron_kills: team.map(|t| t.baron_kills).unwrap_or(0),
                    dragon_kills: team.map(|t| t.dragon_kills).unwrap_or(0),
                    tower_kills: team.map(|t| t.tower_kills).unwrap_or(0),
                    inhibitor_kills: team.map(|t| t.inhibitor_kills).unwrap_or(0),
                    rift_herald_kills: team.map(|t| t.rift_herald_kills).unwrap_or(0),
                }
            })
            .collect();

        // 队伍标识无法识别的玩家直接丢弃，避免把数据记到错误的队伍上
        let mut players: Vec<PlayerSnapshot> = data
            .players
            .iter()
            .filter_map(|p| Some((Side::parse(&p.team)?, p)))
            .map(|(side, p)| PlayerSnapshot {
                side,
                summoner_name: p.summoner_name.clone(),
                champion_name: p.champion_name.clone(),
                kills: p.scores.kills,
                deaths: p.scores.deaths,
                assists: p.scores.assists,
                creep_score: p.scores.creep_score,
                ward_score: p.scores.ward_score,
                is_dead: p.is_dead,
                respawns_in_secs: p.is_dead.then_some(p.respawns_in.max(0.0) as u64),
                kda: (p.scores.kills + p.scores.assists) as f32 / p.scores.deaths.max(1) as f32,
            })
            .collect();
        players.sort_by_key(|p| p.side != Side::Blue);

        Self {
            game_time_secs: data.game_time.max(0.0) as u64,
            map_name: data.map_name.clone(),
            game_mode: data.game_mode.clone(),
            teams,
            players,
        }
    }
}

#[derive(Clone)]
pub struct LiveClient {
    http: reqwest::Client,
}

impl LiveClient {
    pub fn new(http: reqwest::Client) -> Self {
        Self { http }
    }

    pub async fn all_game_data(&self) -> Result<AllGameData> {
        self.get("allgamedata").await
    }

    pub async fn snapshot(&self) -> Result<LiveSnapshot> {
        let data = self.all_game_data().await?;
        Ok(LiveSnapshot::from(&data))
    }

    async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T> {
        let url = format!("{LIVE_CLIENT_BASE_URL}/liveclientdata/{path}");
        let response = self
            .http
            .get(url)
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            .map_err(|e| {
                Error::LiveRequest(format!("局内实时数据不可用（对局未开始或已结束）：{e}"))
            })?;
        let status = response.status();
        if status != StatusCode::OK {
            return Err(Error::LiveRequest(format!(
                "局内实时数据返回 HTTP {}",
                status.as_u16()
            )));
        }
        response
            .json::<T>()
            .await
            .map_err(|e| Error::LiveRequest(e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "gameId": 1234567890,
        "gameTime": 185.3,
        "mapName": "Map11",
        "mapNumber": 11,
        "gameMode": "CLASSIC",
        "playerChampionSelections": [],
        "players": [
            {
                "championName": "Ahri",
                "isBot": false,
                "isDead": false,
                "respawnsIn": 0,
                "scores": { "assists": 4, "creepScore": 61, "deaths": 0, "kills": 3, "wardScore": 12 },
                "summonerName": "峡谷旅人",
                "summonerId": "p1",
                "team": "ORDER"
            },
            {
                "championName": "LeeSin",
                "isBot": false,
                "isDead": true,
                "respawnsIn": 14.2,
                "scores": { "assists": 1, "creepScore": 38, "deaths": 2, "kills": 1, "wardScore": 5 },
                "summonerName": "敌方打野",
                "summonerId": "p2",
                "team": "CHAOS"
            },
            {
                "championName": "Unknown",
                "isBot": true,
                "scores": { "kills": 0, "deaths": 0, "assists": 0, "creepScore": 0, "wardScore": 0 },
                "summonerName": "无队伍标识的玩家",
                "team": "WHATEVER"
            }
        ],
        "teams": [
            { "team": "ORDER", "baronKills": 1, "championKills": 3, "dragonKills": 2, "inhibitorKills": 0, "riftHeraldKills": 0, "towerKills": 4 },
            { "team": "CHAOS", "baronKills": 0, "championKills": 2, "dragonKills": 1, "inhibitorKills": 0, "riftHeraldKills": 1, "towerKills": 1 }
        ],
        "events": { "events": [ { "eventID": 1, "EventName": "GameStart", "EventTime": 0.03125 } ] }
    }"#;

    #[test]
    fn parses_all_game_data_and_ignores_unknown_fields() {
        let data: AllGameData = serde_json::from_str(SAMPLE).unwrap();
        assert_eq!(data.game_id, 1234567890);
        assert_eq!(data.players.len(), 3);
        assert_eq!(data.players[0].scores.kills, 3);
    }

    #[test]
    fn snapshot_groups_players_and_teams_by_side() {
        let data: AllGameData = serde_json::from_str(SAMPLE).unwrap();
        let snapshot = LiveSnapshot::from(&data);

        assert_eq!(snapshot.game_time_secs, 185);
        assert_eq!(snapshot.teams.len(), 2);
        assert_eq!(snapshot.teams[0].tower_kills, 4);
        assert_eq!(snapshot.teams[1].side, Side::Red);

        // 蓝方排在前面；队伍标识无法识别的玩家被丢弃
        assert_eq!(snapshot.players.len(), 2);
        assert_eq!(snapshot.players[0].side, Side::Blue);
        assert_eq!(snapshot.players[0].kda, 7.0);
        assert_eq!(snapshot.players[0].respawns_in_secs, None);
        assert_eq!(snapshot.players[1].side, Side::Red);
        assert_eq!(snapshot.players[1].respawns_in_secs, Some(14));
        assert_eq!(snapshot.players[1].kda, 1.0);
    }

    #[test]
    fn empty_payload_does_not_panic() {
        let data: AllGameData = serde_json::from_str("{}").unwrap();
        let snapshot = LiveSnapshot::from(&data);
        assert!(snapshot.players.is_empty());
        assert_eq!(snapshot.teams.len(), 2);
        assert_eq!(snapshot.game_time_secs, 0);
    }

    #[test]
    fn side_labels() {
        assert_eq!(Side::parse("ORDER"), Some(Side::Blue));
        assert_eq!(Side::parse("CHAOS"), Some(Side::Red));
        assert_eq!(Side::parse("UNKNOWN"), None);
        assert_eq!(Side::Red.label(), "红方");
        assert_eq!(serde_json::to_string(&Side::Blue).unwrap(), "\"blue\"");
    }
}
