use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramChampionRank {
    pub champion_id: i64,
    pub tier: u8, // 1..=5，0 表示暂无梯队
    pub rank: u32,
    pub rank_prev_patch: Option<u32>,
    pub win_rate: f64,  // 0.0..=1.0
    pub pick_rate: f64, // 0.0..=1.0
    pub kda: f64,
    pub play_count: u64,
    pub roles: Vec<String>, // 如 ["MAGE", "ASSASSIN"]
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramTierList {
    pub updated_at: i64,
    pub source: String, // "opgg-aram"
    pub champions: Vec<AramChampionRank>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AugmentRecord {
    pub id: i32,
    pub api_name: String,
    pub name: String,
    pub description: String,
    pub rarity: String, // "silver" | "gold" | "prismatic"
    pub icon_url: String,
    pub is_aram: bool,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramItemOption {
    pub ids: Vec<i32>,
    pub win_rate: f64,
    pub pick_rate: f64,
    pub play_count: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramRuneOption {
    pub primary_style_id: i32,
    pub sub_style_id: i32,
    pub selected_perk_ids: Vec<i32>, // 6 符文 + 3 属性碎片 = 9 个真实 Riot Perk ID
    pub win_rate: f64,
    pub pick_rate: f64,
    pub play_count: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ChampionAugmentStat {
    pub augment: AugmentRecord,
    pub win_rate: f64,
    pub pick_rate: f64,
    pub play_count: u64,
    /// 该强化符文在海克斯大乱斗（ARAM_* 171 枚官方池）中是否也有对应条目
    pub in_aram_pool: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramAugmentGroups {
    pub silver: Vec<ChampionAugmentStat>,
    pub gold: Vec<ChampionAugmentStat>,
    pub prismatic: Vec<ChampionAugmentStat>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramChampionBuild {
    pub champion_id: i64,
    pub updated_at: i64,
    pub win_rate: f64,
    pub pick_rate: f64,
    pub kda: f64,
    pub tier: u8,
    pub rank: u32,
    pub summoner_spells: Vec<AramItemOption>,
    pub starter_items: Vec<AramItemOption>,
    pub boots: Vec<AramItemOption>,
    pub core_items: Vec<AramItemOption>,
    pub skill_order: Vec<String>,
    pub rune_options: Vec<AramRuneOption>,
    pub augments: AramAugmentGroups,
    pub augment_stats_source: String, // "opgg-arena-ref" 或 "none"
}
