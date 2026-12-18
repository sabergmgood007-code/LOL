//! 客户端连接参数与连接状态。
//!
//! `ConnParams` 里带着 LCU 的鉴权 token。它只允许留在 Rust 侧：
//! 不实现 `Serialize`，`Debug` 输出打码，永远不通过 IPC 或日志泄露到前端。

use crate::{CurrentSummoner, GameflowPhase, RankedStats};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::sync::Arc;

/// LeagueClientUx 进程名（不含扩展名），比较时统一小写。
pub const CLIENT_PROCESS_NAME: &str = "leagueclientux";

/// LCU 鉴权 token。
#[derive(Clone, PartialEq, Eq)]
pub struct AuthToken(String);

impl AuthToken {
    pub fn new(raw: impl Into<String>) -> Self {
        Self(raw.into())
    }

    /// 仅在拼 `Authorization` 头时调用。
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for AuthToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AuthToken").field("value", &"****").finish()
    }
}

/// 连接一次 LeagueClientUx 所需的全部信息。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ConnParams {
    pub pid: u32,
    /// LCU 的 HTTPS/WSS 端口，每次启动客户端都会变。
    pub port: u16,
    pub token: AuthToken,
}

impl ConnParams {
    pub fn new(pid: u32, port: u16, token: impl Into<String>) -> Self {
        Self {
            pid,
            port,
            token: AuthToken::new(token),
        }
    }

    /// REST 与 WebSocket 共用的基地址。
    pub fn base_url(&self) -> String {
        format!("https://127.0.0.1:{}", self.port)
    }
}

/// Watcher 观测到的客户端进程状态。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum ClientState {
    #[default]
    Stopped,
    Running(Arc<ConnParams>),
}

/// 暴露给前端的连接状态：`Stopped → Connecting → Connected ⇄ Disconnected`。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClientStatus {
    #[default]
    Stopped,
    Connecting,
    Connected,
    Disconnected,
}

/// 应用启动或主动刷新时给前端的完整快照，前端不用靠回放事件来拼初始状态。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientSnapshot {
    pub status: ClientStatus,
    /// 只给端口用于展示；鉴权 token 永不下发。
    pub port: Option<u16>,
    pub phase: Option<GameflowPhase>,
    pub summoner: Option<CurrentSummoner>,
    pub ranked: Option<RankedStats>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_redacted_in_debug_output() {
        let params = ConnParams::new(4242, 51515, "s3cr3t-token");
        let debug = format!("{params:?}");
        assert!(!debug.contains("s3cr3t"), "token leaked: {debug}");
        assert!(debug.contains("****"));
        assert_eq!(params.token.expose(), "s3cr3t-token");
        assert_eq!(params.base_url(), "https://127.0.0.1:51515");
    }

    #[test]
    fn snapshot_never_carries_a_token() {
        let snapshot = ClientSnapshot {
            status: ClientStatus::Connected,
            port: Some(51515),
            phase: Some(GameflowPhase::Lobby),
            summoner: Some(CurrentSummoner {
                display_name: Some("测试".into()),
                profile_icon_id: 29,
                ..CurrentSummoner::default()
            }),
            ranked: None,
        };
        let json = serde_json::to_string(&snapshot).unwrap();
        assert!(json.contains("\"status\":\"connected\""));
        assert!(json.contains("\"profileIconId\":29"));
        assert!(!json.contains("token"));
    }
}
