use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramBalanceModifier {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dmg_dealt: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dmg_taken: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub healing: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shielding: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ability_haste: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tenacity: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attack_speed: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub movement_speed: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub energy_regen: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mana_regen: Option<f64>,
}

impl AramBalanceModifier {
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramBalanceMap {
    pub patch: Option<String>,
    pub updated_at: i64,
    pub source: String,
    pub champions: std::collections::BTreeMap<i64, AramBalanceModifier>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramChampionRank {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub balance: Option<AramBalanceModifier>,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub balance_patch: Option<String>,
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
    /// 该强化符文在海克斯大乱斗（KIWI 官方池）中是否也有对应条目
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub balance: Option<AramBalanceModifier>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub balance_patch: Option<String>,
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

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ChampionBuild {
    pub champion_id: i64,
    /// "ranked" | "aram"
    pub mode: String,
    /// "TOP" | "JUNGLE" | "MID" | "ADC" | "SUPPORT" | "ARAM"
    pub position: String,
    /// 该英雄在排位模式有数据的分路（如 ["MID", "SUPPORT"]）；ARAM 固定 ["ARAM"]
    pub available_positions: Vec<String>,
    pub updated_at: i64,
    /// "opgg-ranked" | "opgg-aram"
    pub source: String,
    pub win_rate: f64,
    pub pick_rate: f64,
    pub kda: f64,
    pub tier: u8,
    pub rank: u32,
    pub summoner_spells: Vec<AramItemOption>,
    pub starter_items: Vec<AramItemOption>,
    pub boots: Vec<AramItemOption>,
    pub core_items: Vec<AramItemOption>,
    /// 主副加点顺序，如 ["Q", "W", "E"]
    pub skill_order: Vec<String>,
    /// 1..15 级逐级加点顺序（取 skill_masteries[0].builds[0].order），如 ["W","Q","E","Q","Q","R",...]
    pub skill_level_order: Vec<String>,
    /// 真实 OP.GG 推荐符文页列表（每套含 9 个真实 Riot Perk ID），按选取率/胜率排序
    pub rune_options: Vec<AramRuneOption>,
}
