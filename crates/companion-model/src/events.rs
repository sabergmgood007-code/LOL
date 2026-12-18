//! Rust → 前端的实时事件契约（Tauri Event）。
//!
//! 事件名和载荷结构在 `src/lib/ipc/events.ts` 里有一份镜像，两边必须一起改。

use crate::{ClientStatus, CurrentSummoner, GameflowPhase, RankedStats, now_ms};
use serde::{Deserialize, Serialize};

pub const EVT_CLIENT_STATUS: &str = "client://status";
pub const EVT_GAMEFLOW_PHASE: &str = "client://gameflow-phase";
pub const EVT_SUMMONER: &str = "client://summoner";
pub const EVT_CHAMP_SELECT: &str = "client:champ_select";
pub const EVT_RANKED: &str = "client:ranked";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientStatusEvent {
    pub status: ClientStatus,
    pub port: Option<u16>,
    pub changed_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameflowPhaseEvent {
    pub phase: GameflowPhase,
    pub changed_at: i64,
}

/// supervisor 推给前端（或任何事件接收方）的应用事件。
#[derive(Debug, Clone, PartialEq)]
pub enum AppEvent {
    ClientStatus(ClientStatusEvent),
    Phase(GameflowPhaseEvent),
    Summoner(CurrentSummoner),
    Ranked(RankedStats),
    ChampSelect(Option<crate::ChampSelectSummary>),
}

impl AppEvent {
    pub fn client_status(status: ClientStatus, port: Option<u16>) -> Self {
        Self::ClientStatus(ClientStatusEvent {
            status,
            port,
            changed_at: now_ms(),
        })
    }

    pub fn phase(phase: GameflowPhase) -> Self {
        Self::Phase(GameflowPhaseEvent {
            phase,
            changed_at: now_ms(),
        })
    }

    pub fn summoner(summoner: CurrentSummoner) -> Self {
        Self::Summoner(summoner)
    }

    pub fn ranked(ranked: RankedStats) -> Self {
        Self::Ranked(ranked)
    }

    /// Tauri 事件名。
    pub fn name(&self) -> &'static str {
        match self {
            Self::ClientStatus(_) => EVT_CLIENT_STATUS,
            Self::Phase(_) => EVT_GAMEFLOW_PHASE,
            Self::Summoner(_) => EVT_SUMMONER,
            Self::ChampSelect(_) => EVT_CHAMP_SELECT,
            Self::Ranked(_) => EVT_RANKED,
        }
    }

    /// Tauri 事件载荷。
    pub fn payload(&self) -> serde_json::Result<serde_json::Value> {
        match self {
            Self::ClientStatus(e) => serde_json::to_value(e),
            Self::Phase(e) => serde_json::to_value(e),
            Self::Summoner(s) => serde_json::to_value(s),
            Self::ChampSelect(s) => serde_json::to_value(s),
            Self::Ranked(r) => serde_json::to_value(r),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_names_only_use_tauri_allowed_characters() {
        // Tauri 只允许字母、数字以及 `-` `/` `:` `_`
        let event = AppEvent::client_status(ClientStatus::Connected, Some(1));
        let phase = AppEvent::phase(GameflowPhase::Lobby);
        let summoner = AppEvent::summoner(CurrentSummoner::default());
        for name in [event.name(), phase.name(), summoner.name()] {
            assert!(
                name.chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-/:_".contains(c)),
                "{name}"
            );
        }
    }

    #[test]
    fn phase_payload_is_camel_case_with_timestamp() {
        let json = AppEvent::phase(GameflowPhase::ChampSelect)
            .payload()
            .unwrap();
        assert_eq!(json["phase"], "ChampSelect");
        assert!(json["changedAt"].as_i64().unwrap() > 0);
    }
}
