//! 游戏阶段，来自 LCU `/lol-gameflow/v1/gameflow-phase`。
//!
//! 客户端的正常生命周期是：
//! `None → Lobby → Matchmaking → ReadyCheck → ChampSelect → GameStart → InProgress →
//! WaitingForStats → PreEndOfGame → EndOfGame → Lobby`，断线重连时会出现 `Reconnect`。
//!
//! Riot 可能随时新增阶段，所以未知值保留原始字符串继续走流程，而不是让反序列化失败。

use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum GameflowPhase {
    None,
    Lobby,
    Matchmaking,
    ReadyCheck,
    ChampSelect,
    GameStart,
    InProgress,
    WaitingForStats,
    PreEndOfGame,
    EndOfGame,
    Reconnect,
    /// 本程序不认识的阶段，保留 LCU 原文供前端兜底展示。
    Unknown(String),
}

impl GameflowPhase {
    pub fn parse(raw: &str) -> Self {
        match raw {
            "None" => Self::None,
            "Lobby" => Self::Lobby,
            "Matchmaking" => Self::Matchmaking,
            "ReadyCheck" => Self::ReadyCheck,
            "ChampSelect" => Self::ChampSelect,
            "GameStart" => Self::GameStart,
            "InProgress" => Self::InProgress,
            "WaitingForStats" => Self::WaitingForStats,
            "PreEndOfGame" => Self::PreEndOfGame,
            "EndOfGame" => Self::EndOfGame,
            "Reconnect" => Self::Reconnect,
            other => Self::Unknown(other.to_owned()),
        }
    }

    pub fn as_str(&self) -> &str {
        match self {
            Self::None => "None",
            Self::Lobby => "Lobby",
            Self::Matchmaking => "Matchmaking",
            Self::ReadyCheck => "ReadyCheck",
            Self::ChampSelect => "ChampSelect",
            Self::GameStart => "GameStart",
            Self::InProgress => "InProgress",
            Self::WaitingForStats => "WaitingForStats",
            Self::PreEndOfGame => "PreEndOfGame",
            Self::EndOfGame => "EndOfGame",
            Self::Reconnect => "Reconnect",
            Self::Unknown(raw) => raw,
        }
    }

    /// 匹配成功、等待玩家确认。
    pub fn is_ready_check(&self) -> bool {
        matches!(self, Self::ReadyCheck)
    }

    /// 选人阶段（含即将进入对局的 `GameStart`）。
    pub fn is_champ_select(&self) -> bool {
        matches!(self, Self::ChampSelect | Self::GameStart)
    }

    /// 对局进行中（含断线重连），此时 Live Client (2999 端口) 可用。
    pub fn is_in_game(&self) -> bool {
        matches!(self, Self::InProgress | Self::Reconnect)
    }
}

impl fmt::Display for GameflowPhase {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// 跨 IPC 时始终用字符串表示（例如 `"ChampSelect"`），和 LCU 原始取值保持一致。
impl Serialize for GameflowPhase {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for GameflowPhase {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        Ok(Self::parse(&raw))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_phases_round_trip() {
        for raw in [
            "None",
            "Lobby",
            "Matchmaking",
            "ReadyCheck",
            "ChampSelect",
            "GameStart",
            "InProgress",
            "WaitingForStats",
            "PreEndOfGame",
            "EndOfGame",
            "Reconnect",
        ] {
            let phase = GameflowPhase::parse(raw);
            assert_eq!(phase.as_str(), raw);
            assert_eq!(serde_json::to_string(&phase).unwrap(), format!("\"{raw}\""));
        }
    }

    #[test]
    fn lcu_phase_endpoint_returns_a_bare_json_string() {
        let phase: GameflowPhase = serde_json::from_str("\"ChampSelect\"").unwrap();
        assert_eq!(phase, GameflowPhase::ChampSelect);
    }

    #[test]
    fn unknown_phase_keeps_raw_text() {
        let phase = GameflowPhase::parse("SomeFuturePhase");
        assert_eq!(phase, GameflowPhase::Unknown("SomeFuturePhase".into()));
        assert_eq!(
            serde_json::to_string(&phase).unwrap(),
            "\"SomeFuturePhase\""
        );
        assert!(!phase.is_in_game());
    }

    #[test]
    fn phase_predicates() {
        assert!(GameflowPhase::ReadyCheck.is_ready_check());
        assert!(GameflowPhase::GameStart.is_champ_select());
        assert!(GameflowPhase::Reconnect.is_in_game());
        assert!(!GameflowPhase::Lobby.is_in_game());
    }
}
