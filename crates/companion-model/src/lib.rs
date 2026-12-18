//! `companion-model` —— 全 workspace 共享的领域模型层。
//!
//! 这里只放数据结构、事件契约、错误码和纯函数，不做任何 I/O，
//! 所以任何 crate 都可以依赖它而不会形成循环依赖。
//!
//! 与前端的约定：凡是跨 IPC 传递的结构体都用 `serde` 序列化成 `camelCase`，
//! 对应的 TypeScript 类型写在 `src/types/` 下，两边必须同步修改。

pub mod analysis;
pub mod aram;
pub use aram::*;
pub mod assets;
pub mod champion;
pub mod client;
pub mod error;
pub mod events;
pub mod history;
pub mod notes;
pub mod perks;
pub use perks::{AppliedRunePage, RunePageInput};
pub mod phase;
pub mod settings;
pub mod summoner;

pub use analysis::{
    ChampionPick, MatchSummaryInput, PlayerAnalysis, PlayerTag, RadarScores, ScoutedPlayer,
    ScoutingSnapshot, TagKind, TeamAnalysis,
};
pub use assets::{AssetVersion, asset_kind};
pub use champion::{
    BenchChampion, ChampSelectAction, ChampSelectBans, ChampSelectPlayer, ChampSelectSession,
    ChampSelectSummary, ChampSelectTimer, ChampionRecord,
};
pub use client::{
    AuthToken, CLIENT_PROCESS_NAME, ClientSnapshot, ClientState, ClientStatus, ConnParams,
};
pub use error::{Error, Result};
pub use events::{
    AppEvent, ClientStatusEvent, EVT_CHAMP_SELECT, EVT_CLIENT_STATUS, EVT_GAMEFLOW_PHASE,
    EVT_RANKED, EVT_SUMMONER, GameflowPhaseEvent,
};
pub use history::{
    MatchDetail, MatchParticipantDetail, MatchSummary, MatchTeamDetail, SummonerProfile,
};
pub use notes::PlayerNote;
pub use phase::GameflowPhase;
pub use settings::{
    AppSettings, AramBenchSettings, AutoBanSettings, AutoPickSettings, AutomationSettings,
    MascotSettings, PostGameSettings, SETTINGS_KEY,
};
pub use summoner::{CurrentSummoner, RankedQueue, RankedStats, Tier, queue_type};

/// 当前 Unix 时间戳（毫秒）。事件里的 `changedAt` 用它，由前端转成地时间显示。
pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
