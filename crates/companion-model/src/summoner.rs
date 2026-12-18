//! 召唤师与段位数据，对应 LCU 的
//! `/lol-summoner/v1/current-summoner` 与 `/lol-ranked/v1/current-ranked-stats`。

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::borrow::Cow;

/// `/lol-summoner/v1/current-summoner`。
///
/// 各大区、各版本之间字段并不整齐：id 可能是数字也可能是字符串，国服没有 `tagLine`，
/// 所以 id 类字段用 [`Value`] 原样透传，其余一律可缺省。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct CurrentSummoner {
    pub puuid: Option<String>,
    pub game_name: Option<String>,
    pub tag_line: Option<String>,
    pub display_name: Option<String>,
    pub summoner_id: Option<Value>,
    pub account_id: Option<Value>,
    pub summoner_level: u64,
    pub profile_icon_id: u64,
    pub xp_since_last_level: Option<f64>,
    pub xp_until_next_level: Option<f64>,
}

impl CurrentSummoner {
    /// 优先使用稳定标识，避免头像或经验变化触发换号。
    pub fn same_account(&self, other: &Self) -> bool {
        if let (Some(a), Some(b)) = (&self.puuid, &other.puuid)
            && !a.is_empty()
            && !b.is_empty()
        {
            return a == b;
        }
        if let (Some(a), Some(b)) = (&self.summoner_id, &other.summoner_id) {
            return a == b;
        }
        if let (Some(a), Some(b)) = (&self.account_id, &other.account_id) {
            return a == b;
        }
        self.effective_name() == other.effective_name()
    }

    /// 展示名：优先 `gameName#tagLine`（新架构大区），否则退回 `displayName`（国服）。
    pub fn effective_name(&self) -> Cow<'_, str> {
        match (&self.game_name, &self.tag_line) {
            (Some(game), Some(tag)) if !game.is_empty() && !tag.is_empty() => {
                Cow::Owned(format!("{game}#{tag}"))
            }
            (Some(game), _) if !game.is_empty() => Cow::Borrowed(game),
            _ => self.display_name.as_deref().unwrap_or("").into(),
        }
    }
}

/// 段位。LCU 用大写英文表示，例如 `"EMERALD"`；未定级时为空或不存在对应队列。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tier(pub String);

impl Tier {
    pub const IRON: &str = "IRON";
    pub const BRONZE: &str = "BRONZE";
    pub const SILVER: &str = "SILVER";
    pub const GOLD: &str = "GOLD";
    pub const PLATINUM: &str = "PLATINUM";
    pub const EMERALD: &str = "EMERALD";
    pub const DIAMOND: &str = "DIAMOND";
    pub const MASTER: &str = "MASTER";
    pub const GRANDMASTER: &str = "GRANDMASTER";
    pub const CHALLENGER: &str = "CHALLENGER";

    /// 大师及以上没有小段位，展示方式不同。
    pub fn is_apex(&self) -> bool {
        matches!(
            self.0.as_str(),
            Self::MASTER | Self::GRANDMASTER | Self::CHALLENGER
        )
    }

    pub fn is_unranked(&self) -> bool {
        self.0.is_empty() || self.0.eq_ignore_ascii_case("UNRANKED")
    }
}

/// 排位队列类型常量，对应 `queueMap[].queueType`。
pub mod queue_type {
    pub const SOLO_DUO: &str = "RANKED_SOLO_5x5";
    pub const FLEX: &str = "RANKED_FLEX_SR";
}

/// 单个排位队列的段位与胜场。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct RankedQueue {
    pub queue_type: String,
    pub tier: Tier,
    /// `I` ~ `IV`，大师及以上为空。
    pub division: Option<String>,
    pub league_points: u32,
    pub wins: u32,
    pub losses: u32,
}

impl RankedQueue {
    /// 例如 `翡翠 II`、`最强王者` 由前端按语言拼，这里只给出稳定的排序键。
    pub fn is_apex(&self) -> bool {
        self.tier.is_apex()
    }
}

/// `/lol-ranked/v1/current-ranked-stats`。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "RankedResponse", rename_all = "camelCase")]
pub struct RankedStats {
    pub queue_map: Vec<RankedQueue>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RankedResponse {
    #[serde(default)]
    queues: Vec<RankedQueue>,
    queue_map: Option<Value>,
}

impl TryFrom<RankedResponse> for RankedStats {
    type Error = serde_json::Error;

    fn try_from(raw: RankedResponse) -> Result<Self, Self::Error> {
        let mut queues = raw.queues;
        if queues.is_empty() {
            queues = match raw.queue_map {
                Some(Value::Object(map)) => map
                    .into_values()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()?,
                Some(value) => serde_json::from_value(value)?,
                None => Vec::new(),
            };
        }
        for queue in &mut queues {
            if matches!(queue.division.as_deref(), Some("NA" | "")) {
                queue.division = None;
            }
        }
        Ok(Self { queue_map: queues })
    }
}

impl RankedStats {
    pub fn queue(&self, queue_type: &str) -> Option<&RankedQueue> {
        self.queue_map.iter().find(|q| q.queue_type == queue_type)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tencent_summoner_without_tag_line_falls_back_to_display_name() {
        let s: CurrentSummoner = serde_json::from_str(
            r#"{"puuid":"p1","displayName":"峡谷旅人","summonerId":123456,"summonerLevel":187,"profileIconId":29}"#,
        )
        .unwrap();
        assert_eq!(s.effective_name(), "峡谷旅人");
        assert_eq!(s.summoner_id, Some(Value::from(123456)));
    }

    #[test]
    fn riot_summoner_prefers_game_name_and_tag() {
        let s: CurrentSummoner = serde_json::from_str(
            r#"{"puuid":"p1","gameName":"Summoner","tagLine":"EUW","displayName":"x","summonerId":"abc","summonerLevel":30}"#,
        )
        .unwrap();
        assert_eq!(s.effective_name(), "Summoner#EUW");
        assert_eq!(s.profile_icon_id, 0);
    }

    #[test]
    fn ranked_prefers_lcu_queues_and_emits_only_an_array() {
        let stats: RankedStats = serde_json::from_value(serde_json::json!({
            "queues":[
                {"queueType":"RANKED_SOLO_5x5","tier":"EMERALD","division":"IV","leaguePoints":81,"wins":302,"losses":291},
                {"queueType":"JADE_RANKED_SOLO_5x5","tier":"","division":"NA"}
            ],
            "queueMap":{"RANKED_SOLO_5x5":{"leaguePoints":0}}
        })).unwrap();
        let solo = stats.queue(queue_type::SOLO_DUO).unwrap();
        assert_eq!((solo.league_points, solo.wins, solo.losses), (81, 302, 291));
        assert_eq!(solo.division.as_deref(), Some("IV"));
        assert_eq!(stats.queue_map[1].division, None);
        let json = serde_json::to_value(&stats).unwrap();
        assert!(json.get("queues").is_none());
        assert!(json["queueMap"].is_array());
        assert_eq!(serde_json::from_value::<RankedStats>(json).unwrap(), stats);
    }

    #[test]
    fn ranked_reads_map_when_queues_empty() {
        let stats: RankedStats = serde_json::from_str(
            r#"{"queues":[],"queueMap":{"A":{"queueType":"A","division":""}}}"#,
        )
        .unwrap();
        assert_eq!(stats.queue("A").unwrap().division, None);
    }

    #[test]
    fn ranked_stats_reads_queue_map() {
        let stats: RankedStats = serde_json::from_str(
            r#"{"queueMap":[{"queueType":"RANKED_SOLO_5x5","tier":"EMERALD","division":"II","leaguePoints":37,"wins":31,"losses":28}]}"#,
        )
        .unwrap();
        let solo = stats.queue(queue_type::SOLO_DUO).unwrap();
        assert_eq!(solo.tier.0, "EMERALD");
        assert!(!solo.is_apex());
        assert!(stats.queue(queue_type::FLEX).is_none());
    }
}
