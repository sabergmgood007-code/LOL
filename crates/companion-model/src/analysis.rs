//! 分析与打标引擎的数据结构。规则本身在 `companion-analyzer` 里实现。

use crate::{PlayerNote, RankedStats};
use serde::{Deserialize, Serialize};

/// 单场对局的最小输入。
///
/// 战绩适配器把接口原始数据整理成这个形状后再交给分析器，
/// 这样分析器不必关心任何具体接口（LCU / SGP / 缓存）的字段格式。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSummaryInput {
    pub champion_id: i64,
    pub win: bool,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub creep_score: u32,
    pub duration_secs: u32,
    pub vision_score: Option<u32>,
    /// 对局创建时间（Unix 毫秒），分析器按它倒序排列。
    pub game_creation_ms: i64,
}

/// 玩家标签种类。前端据此选颜色和文案，新增种类时同步更新前端枚举。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TagKind {
    /// 连胜中
    HotStreak,
    /// 连败中
    LosingStreak,
    /// 绝活哥：英雄池极窄
    OneTrick,
    /// 击杀、死亡都多，对线激进
    Aggressive,
    /// 死亡少，打法稳健
    Steady,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerTag {
    pub kind: TagKind,
    /// 仅 `OneTrick` 携带，指向绝活英雄。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub champion_id: Option<i64>,
}

impl PlayerTag {
    pub fn simple(kind: TagKind) -> Self {
        Self {
            kind,
            champion_id: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionPick {
    pub champion_id: i64,
    pub games: u32,
    pub wins: u32,
}

/// 六维雷达图得分，每项 0 ~ 100。
///
/// 归一化公式与基准值是经验起步值，集中在 `companion-analyzer::thresholds` 里，等有真实数据后再校准。
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RadarScores {
    /// 进攻：平均击杀
    pub offense: f32,
    /// 生存：平均死亡越少越高
    pub survival: f32,
    /// 发育：每分钟补刀
    pub farm: f32,
    /// 视野：平均视野得分
    pub vision: f32,
    /// 团队：平均助攻
    pub teamwork: f32,
    /// 稳定：逐场 KDA 的波动越小越高
    pub consistency: f32,
}

/// 单个玩家的分析结果。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAnalysis {
    pub puuid: String,
    pub display_name: Option<String>,
    pub games: u32,
    pub wins: u32,
    /// 0.0 ~ 1.0
    pub win_rate: f32,
    pub kda: f32,
    /// 正数表示连胜场次，负数表示连败场次，0 表示没有对局。
    pub current_streak: i32,
    pub tags: Vec<PlayerTag>,
    /// 按使用场次降序。
    pub champion_picks: Vec<ChampionPick>,
    pub radar: RadarScores,
    /// 最近对局胜负，最新的一场在前。
    pub recent_results: Vec<bool>,
}

/// 一局游戏里双方 10 名玩家的分析结果。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamAnalysis {
    pub allies: Vec<PlayerAnalysis>,
    pub enemies: Vec<PlayerAnalysis>,
    /// 战绩没取到的玩家 PUUID（接口报错或超时），前端据此提示"数据不完整"。
    pub unavailable: Vec<String>,
    pub computed_in_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedPlayer {
    pub puuid: String,
    pub summoner_name: String,
    pub profile_icon_id: u64,
    pub side: String, // "blue" | "red"
    pub champion_id: i64,
    pub assigned_position: Option<String>,
    pub is_self: bool,
    pub ranked: Option<RankedStats>,
    pub analysis: PlayerAnalysis,
    pub score: u32,
    pub tier_label: String,
    pub premade_group: Option<String>,
    pub note: Option<PlayerNote>,
    pub history_unavailable: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutingSnapshot {
    pub stage: String, // "champ_select" | "in_game" | "idle"
    pub queue_id: i32,
    pub game_mode: String,
    pub self_side: String, // "blue" | "red"
    pub blue_team: Vec<ScoutedPlayer>,
    pub red_team: Vec<ScoutedPlayer>,
    pub computed_in_ms: u64,
}
