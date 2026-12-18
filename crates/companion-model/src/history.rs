use serde::{Deserialize, Serialize};

/// 当前召唤师的单场战绩。items 按装备栏 0 到 6 排列，空格为 0。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSummary {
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
}
