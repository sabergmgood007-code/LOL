//! `companion-automation` —— 自动化状态机。
//!
//! 以游戏阶段为驱动（`ReadyCheck ➔ ChampSelect ➔ InProgress`），根据用户配置决定是否替玩家执行动作。
//! 设计要点：
//!
//! * 引擎不直接依赖 `companion-lcu`，而是依赖 [`LcuActions`] 这个很窄的 trait，所以可以用 mock 做单元测试。
//! * 所有自动化默认关闭；每一次动作前都会重新读取最新配置，用户在界面上关掉开关后立即生效。
//! * 动作失败只记日志、不重试风暴 —— 重连由 supervisor 负责，阶段事件会再次到来。

use std::sync::{Arc, RwLock};

use async_trait::async_trait;
use companion_model::{AutomationSettings, ChampSelectSession, GameflowPhase, Result};

/// 自动化引擎对 LCU 的全部依赖。
#[async_trait]
pub trait LcuActions: Send + Sync {
    /// 接受已经弹出的对局确认。
    async fn accept_ready_check(&self) -> Result<()>;
    /// 当前选人会话；不在选人阶段时返回错误。
    async fn champ_select_session(&self) -> Result<ChampSelectSession>;
    /// 锁定英雄（`champion_id` 为 0 表示不预选直接确认）。
    async fn pick_champion(&self, champion_id: i64) -> Result<()>;
}

/// `/lol-matchmaking/v1/ready-check` 的状态字段。
pub const READY_CHECK_IN_PROGRESS: &str = "InProgress";

pub struct AutomationEngine {
    /// 与设置界面共享的同一份配置。
    settings: Arc<RwLock<AutomationSettings>>,
    actions: Arc<dyn LcuActions>,
}

impl AutomationEngine {
    pub fn new(settings: Arc<RwLock<AutomationSettings>>, actions: Arc<dyn LcuActions>) -> Self {
        Self { settings, actions }
    }

    /// 用户在界面上修改设置后调用，下一次动作立即按新设置执行。
    pub fn update_settings(&self, settings: AutomationSettings) {
        *self.settings.write().unwrap_or_else(|p| p.into_inner()) = settings;
    }

    /// 游戏阶段变化时调用。
    pub async fn on_phase_change(&self, phase: &GameflowPhase) {
        match phase {
            GameflowPhase::ReadyCheck => self.accept_if_enabled("阶段进入 ReadyCheck").await,
            GameflowPhase::ChampSelect => self.on_champ_select().await,
            _ => {}
        }
    }

    /// 收到 ready-check 事件时调用。确认框可能先于阶段事件出现，
    /// 重复调用 `accept` 是安全的（接口幂等），所以这里多兜一次。
    pub async fn on_ready_check(&self, state: &str) {
        if state == READY_CHECK_IN_PROGRESS {
            self.accept_if_enabled("ready-check 进入 InProgress").await;
        }
    }

    async fn accept_if_enabled(&self, trigger: &str) {
        if !self.settings().auto_accept {
            return;
        }
        match self.actions.accept_ready_check().await {
            Ok(()) => tracing::info!(trigger, "auto-accept: accepted"),
            Err(e) => tracing::warn!(trigger, error = %e, "auto-accept: failed"),
        }
    }

    async fn on_champ_select(&self) {
        let settings = self.settings();
        if !settings.auto_pick.enabled {
            return;
        }
        // TODO(automation): 进入选人后轮询 champ-select session，轮到自己时按 lock_delay_ms 锁定英雄。
        tracing::info!(
            champion_ids = ?settings.auto_pick.champion_ids,
            "auto-pick is enabled but not implemented yet"
        );
        match self.actions.champ_select_session().await {
            Ok(session) => {
                tracing::debug!(local_cell = ?session.local_player_cell_id, "champ select session loaded")
            }
            Err(e) => tracing::debug!(error = %e, "champ select session unavailable"),
        }
    }

    fn settings(&self) -> AutomationSettings {
        self.settings
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use companion_model::{AutoPickSettings, Error};
    use tokio::sync::Mutex as AsyncMutex;

    #[derive(Default)]
    struct RecordingActions {
        accepts: AsyncMutex<Vec<&'static str>>,
        picks: AsyncMutex<Vec<i64>>,
    }

    #[async_trait]
    impl LcuActions for RecordingActions {
        async fn accept_ready_check(&self) -> Result<()> {
            self.accepts.lock().await.push("accept");
            Ok(())
        }

        async fn champ_select_session(&self) -> Result<ChampSelectSession> {
            Ok(ChampSelectSession::default())
        }

        async fn pick_champion(&self, champion_id: i64) -> Result<()> {
            self.picks.lock().await.push(champion_id);
            Ok(())
        }
    }

    fn engine_with(settings: AutomationSettings) -> (AutomationEngine, Arc<RecordingActions>) {
        let actions = Arc::new(RecordingActions::default());
        let engine = AutomationEngine::new(Arc::new(RwLock::new(settings)), actions.clone());
        (engine, actions)
    }

    #[tokio::test]
    async fn auto_accept_is_off_by_default() {
        let (engine, actions) = engine_with(AutomationSettings::default());
        engine.on_phase_change(&GameflowPhase::ReadyCheck).await;
        engine.on_ready_check(READY_CHECK_IN_PROGRESS).await;
        assert!(actions.accepts.lock().await.is_empty());
    }

    #[tokio::test]
    async fn auto_accept_fires_on_ready_check_phase_and_event() {
        let (engine, actions) = engine_with(AutomationSettings {
            auto_accept: true,
            ..Default::default()
        });
        engine.on_phase_change(&GameflowPhase::ReadyCheck).await;
        engine.on_ready_check(READY_CHECK_IN_PROGRESS).await;
        // 已完成的确认不再重复接受
        engine.on_ready_check("Completed").await;
        assert_eq!(*actions.accepts.lock().await, vec!["accept", "accept"]);
    }

    #[tokio::test]
    async fn other_phases_never_accept() {
        let (engine, actions) = engine_with(AutomationSettings {
            auto_accept: true,
            ..Default::default()
        });
        for phase in [
            GameflowPhase::Lobby,
            GameflowPhase::ChampSelect,
            GameflowPhase::InProgress,
        ] {
            engine.on_phase_change(&phase).await;
        }
        assert!(actions.accepts.lock().await.is_empty());
    }

    #[tokio::test]
    async fn turning_the_switch_off_takes_effect_immediately() {
        let settings = Arc::new(RwLock::new(AutomationSettings {
            auto_accept: true,
            ..Default::default()
        }));
        let actions = Arc::new(RecordingActions::default());
        let engine = AutomationEngine::new(settings.clone(), actions.clone());

        engine.on_phase_change(&GameflowPhase::ReadyCheck).await;
        settings.write().unwrap().auto_accept = false;
        engine.on_phase_change(&GameflowPhase::ReadyCheck).await;

        assert_eq!(actions.accepts.lock().await.len(), 1);
    }

    #[tokio::test]
    async fn auto_pick_does_not_pick_until_implemented() {
        let (engine, actions) = engine_with(AutomationSettings {
            auto_pick: AutoPickSettings {
                enabled: true,
                champion_ids: vec![103],
                ..Default::default()
            },
            ..Default::default()
        });
        engine.on_phase_change(&GameflowPhase::ChampSelect).await;
        assert!(actions.picks.lock().await.is_empty());
    }

    #[tokio::test]
    async fn errors_from_lcu_are_reported_not_panicked() {
        struct Failing;
        #[async_trait]
        impl LcuActions for Failing {
            async fn accept_ready_check(&self) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
            async fn champ_select_session(&self) -> Result<ChampSelectSession> {
                Err(Error::ClientNotConnected)
            }
            async fn pick_champion(&self, _: i64) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
        }
        let settings = Arc::new(RwLock::new(AutomationSettings {
            auto_accept: true,
            auto_pick: AutoPickSettings {
                enabled: true,
                champion_ids: vec![103],
                lock_delay_ms: 0,
            },
            ..Default::default()
        }));
        let engine = AutomationEngine::new(settings, Arc::new(Failing));
        engine.on_phase_change(&GameflowPhase::ReadyCheck).await;
        engine.on_phase_change(&GameflowPhase::ChampSelect).await;
    }
}
