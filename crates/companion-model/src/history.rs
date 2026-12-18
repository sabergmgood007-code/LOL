use crate::{CurrentSummoner, RankedStats};
use serde::{Deserialize, Serialize};

/// 当前召唤师的单场战绩。items 按装备栏 0 到 6 排列，空格为 0。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSummary {
    #[serde(default)]
    pub augments: Vec<i32>,
    pub game_id: i64,
    pub game_creation: i64,
    pub game_duration_secs: u64,
    pub queue_id: i32,
    pub game_mode: String,
    pub map_id: i32,
    pub champion_id: i64,
    pub spell1_id: i32,
    pub spell2_id: i32,
    pub win: bool,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub cs: u32,
    pub gold_earned: u32,
    pub damage_dealt_to_champions: u32,
    pub damage_taken: u32,
    pub vision_score: u32,
    pub cc_time_secs: u32,
    pub items: Vec<i32>,
    pub perk_primary_style: i32,
    pub perk_sub_style: i32,
    #[serde(default)]
    pub champ_level: u32,
    #[serde(default)]
    pub team_id: i32,
    #[serde(default)]
    pub game_ended_in_early_surrender: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MatchTeamDetail {
    pub team_id: i32,
    pub win: bool,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub gold_earned: u32,
    pub total_damage_to_champions: u32,
    pub tower_kills: u32,
    pub dragon_kills: u32,
    pub baron_kills: u32,
    pub inhibitor_kills: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MatchParticipantDetail {
    #[serde(default)]
    pub augments: Vec<i32>,
    pub participant_id: i32,
    pub team_id: i32,
    pub puuid: Option<String>,
    pub game_name: Option<String>,
    pub tag_line: Option<String>,
    pub summoner_name: Option<String>,
    pub profile_icon_id: u64,
    pub champion_id: i64,
    pub champ_level: u32,
    pub spell1_id: i32,
    pub spell2_id: i32,
    pub win: bool,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub cs: u32,
    pub gold_earned: u32,
    pub damage_dealt_to_champions: u32,
    pub damage_taken: u32,
    pub vision_score: u32,
    pub cc_time_secs: u32,
    pub items: Vec<i32>, // 固定 7 格 [item0..=item6]
    pub perk_primary_style: i32,
    pub perk_sub_style: i32,
    pub kill_participation: u8, // 0..=100（该队员 (kills+assists)/队总击杀，四舍五入）
    pub damage_share: u8,       // 0..=100（该队员对英雄伤害/队总伤害，四舍五入）
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MatchDetail {
    pub game_id: i64,
    pub game_creation: i64,
    pub game_duration_secs: u64,
    pub queue_id: i32,
    pub game_mode: String,
    pub map_id: i32,
    pub game_ended_in_early_surrender: bool,
    pub teams: Vec<MatchTeamDetail>,
    pub participants: Vec<MatchParticipantDetail>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SummonerProfile {
    pub summoner: CurrentSummoner,
    pub ranked: Option<RankedStats>,
}
