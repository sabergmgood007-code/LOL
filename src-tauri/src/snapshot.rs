//! 最近一次已知状态的快照。`client_get_snapshot` 命令直接从这里回答，不用再问客户端。
//!
//! 它是 supervisor 推送出去的事件在 Rust 侧的镜像：每emit一条事件，先在这里更新，再发给前端。

use companion_model::{
    AppEvent, ClientSnapshot, ClientStatus, CurrentSummoner, GameflowPhase, RankedStats,
};

#[derive(Debug, Clone)]
pub struct Snapshot {
    pub status: ClientStatus,
    pub port: Option<u16>,
    pub phase: Option<GameflowPhase>,
    pub summoner: Option<CurrentSummoner>,
    pub ranked: Option<RankedStats>,
    pub champ_select: Option<companion_model::ChampSelectSummary>,
}

impl Default for Snapshot {
    fn default() -> Self {
        Self {
            status: ClientStatus::Stopped,
            port: None,
            phase: None,
            summoner: None,
            ranked: None,
            champ_select: None,
        }
    }
}

impl Snapshot {
    /// 返回是否应推送。前端收到 Lobby 会调用 client_refresh，重复推送会触发循环刷新。
    pub fn apply(&mut self, event: &AppEvent) -> bool {
        match event {
            AppEvent::ChampSelect(summary) => {
                if &self.champ_select == summary {
                    return false;
                }
                self.champ_select = summary.clone();
            }
            AppEvent::ClientStatus(e) => {
                self.status = e.status;
                self.port = e.port;
                // 新的一次连接可能登录的是另一个账号：旧数据不能留到新连接里
                if e.status == ClientStatus::Connecting {
                    self.phase = None;
                    self.champ_select = None;
                    self.summoner = None;
                    self.ranked = None;
                }
            }
            AppEvent::Phase(e) if self.phase.as_ref() == Some(&e.phase) => return false,
            AppEvent::Phase(e) => self.phase = Some(e.phase.clone()),
            AppEvent::Summoner(s) => {
                // 登录前也可能拿到空段位响应，首次确认身份后需要重新拉取。
                if self
                    .summoner
                    .as_ref()
                    .is_none_or(|old| !old.same_account(s))
                {
                    self.ranked = None;
                }
                self.summoner = Some(s.clone());
            }
            AppEvent::Ranked(r) if self.ranked.as_ref() == Some(r) => return false,
            AppEvent::Ranked(r) => self.ranked = Some(r.clone()),
        }
        true
    }

    pub fn to_client_snapshot(&self) -> ClientSnapshot {
        ClientSnapshot {
            status: self.status,
            port: self.port,
            phase: self.phase.clone(),
            summoner: self.summoner.clone(),
            ranked: self.ranked.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use companion_model::{RankedQueue, Tier};

    #[test]
    fn champ_select_updates_and_clears_once() {
        let mut snapshot = Snapshot::default();
        let event = AppEvent::ChampSelect(Some(Default::default()));
        assert_eq!(event.name(), "client:champ_select");
        assert_eq!(event.payload().unwrap()["localChampionId"], 0);
        assert!(snapshot.apply(&event));
        assert!(!snapshot.apply(&event));
        let clear = AppEvent::ChampSelect(None);
        assert!(clear.payload().unwrap().is_null());
        assert!(snapshot.apply(&clear));
        assert!(!snapshot.apply(&clear));
    }

    #[test]
    fn refresh_does_not_echo_lobby_but_reentry_and_reconnect_do() {
        let mut snapshot = Snapshot::default();
        let lobby = AppEvent::phase(GameflowPhase::Lobby);
        assert!(snapshot.apply(&lobby));
        assert!(!snapshot.apply(&AppEvent::phase(GameflowPhase::Lobby)));
        assert_eq!(snapshot.phase, Some(GameflowPhase::Lobby));
        assert!(snapshot.apply(&AppEvent::phase(GameflowPhase::Matchmaking)));
        assert!(snapshot.apply(&lobby));
        assert!(snapshot.apply(&AppEvent::client_status(ClientStatus::Connecting, None)));
        assert!(snapshot.apply(&lobby));
    }

    #[test]
    fn events_are_mirrored_into_the_snapshot() {
        let mut snapshot = Snapshot::default();
        snapshot.apply(&AppEvent::client_status(
            ClientStatus::Connected,
            Some(51515),
        ));
        snapshot.apply(&AppEvent::phase(GameflowPhase::ChampSelect));
        snapshot.apply(&AppEvent::summoner(CurrentSummoner {
            display_name: Some("峡谷旅人".into()),
            ..CurrentSummoner::default()
        }));

        let out = snapshot.to_client_snapshot();
        assert_eq!(out.status, ClientStatus::Connected);
        assert_eq!(out.port, Some(51515));
        assert_eq!(out.phase, Some(GameflowPhase::ChampSelect));
        assert_eq!(
            out.summoner.unwrap().display_name.as_deref(),
            Some("峡谷旅人")
        );
    }

    #[test]
    fn reconnecting_clears_stale_account_data() {
        let mut snapshot = Snapshot::default();
        snapshot.apply(&AppEvent::summoner(CurrentSummoner::default()));
        snapshot.ranked = Some(RankedStats {
            queue_map: vec![RankedQueue {
                tier: Tier("GOLD".into()),
                ..RankedQueue::default()
            }],
        });

        // 断线时保留数据，前端可以继续显示上一次的画面
        snapshot.apply(&AppEvent::client_status(ClientStatus::Disconnected, None));
        assert!(snapshot.summoner.is_some());

        // 重新连接时清空
        snapshot.apply(&AppEvent::client_status(
            ClientStatus::Connecting,
            Some(60000),
        ));
        let out = snapshot.to_client_snapshot();
        assert_eq!(out.status, ClientStatus::Connecting);
        assert_eq!(out.port, Some(60000));
        assert!(out.phase.is_none() && out.summoner.is_none() && out.ranked.is_none());
    }
}
