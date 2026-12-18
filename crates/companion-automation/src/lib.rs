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
use std::{
    collections::HashSet,
    sync::Mutex,
    time::{Duration, Instant},
};

/// 自动化引擎对 LCU 的全部依赖。
#[async_trait]
pub trait LcuActions: Send + Sync {
    /// 接受已经弹出的对局确认。
    async fn accept_ready_check(&self) -> Result<()>;
    /// 当前选人会话；不在选人阶段时返回错误。
    async fn champ_select_session(&self) -> Result<ChampSelectSession>;
    /// 锁定英雄（`champion_id` 为 0 表示不预选直接确认）。
    async fn pick_champion(&self, champion_id: i64) -> Result<()>;
    async fn complete_champ_select_action(
        &self,
        action_id: i64,
        champion_id: i64,
        completed: bool,
    ) -> Result<()>;
    async fn swap_bench_champion(&self, champion_id: i64) -> Result<()>;
    async fn honor_first_eligible(&self) -> Result<bool>;
    async fn play_again(&self) -> Result<()>;
    async fn start_matchmaking(&self) -> Result<()>;
}

/// `/lol-matchmaking/v1/ready-check` 的状态字段。
pub const READY_CHECK_IN_PROGRESS: &str = "InProgress";

#[derive(Default)]
struct Flow {
    phase: Option<GameflowPhase>,
    armed: Option<Instant>,
    generation: u64,
    seen: HashSet<Key>,
    bench_at: Option<Instant>,
}
#[derive(Clone, Copy, Hash, PartialEq, Eq)]
enum Key {
    Action(i64),
    Bench(i64),
}
fn plan(session: &ChampSelectSession, cfg: &AutomationSettings) -> Option<(Key, i64, u64)> {
    let cell = session.local_player_cell_id?;
    for (kind, enabled, ids, delay) in [
        (
            "ban",
            cfg.auto_ban.enabled,
            &cfg.auto_ban.champion_ids,
            cfg.auto_ban.ban_delay_ms,
        ),
        (
            "pick",
            cfg.auto_pick.enabled,
            &cfg.auto_pick.champion_ids,
            cfg.auto_pick.lock_delay_ms,
        ),
    ] {
        if !enabled {
            continue;
        }
        let Some(action) = session.active_action(kind) else {
            continue;
        };
        let target = ids.iter().copied().find(|&id| {
            id > 0
                && !session.bans.my_team_bans.contains(&id)
                && !session.bans.their_team_bans.contains(&id)
                && !session.actions.iter().flatten().any(|a| {
                    a.completed
                        && a.champion_id == id
                        && matches!(a.action_type.as_str(), "ban" | "pick")
                })
                && !session
                    .my_team
                    .iter()
                    .chain(&session.their_team)
                    .any(|p| p.cell_id != cell && p.champion_id == Some(id))
                && (kind != "ban"
                    || !session
                        .my_team
                        .iter()
                        .any(|p| p.champion_pick_intent == Some(id) || p.champion_id == Some(id)))
        });
        if let Some(id) = target {
            return Some((Key::Action(action.id), id, delay));
        }
    }
    if !session.bench_enabled || !cfg.aram_bench.enabled {
        return None;
    }
    let held = session.local_player()?.picked_champion_id()?;
    let id = cfg
        .aram_bench
        .wishlist_champion_ids
        .iter()
        .copied()
        .take_while(|id| *id != held)
        .find(|id| *id > 0 && session.bench_champions.iter().any(|b| b.champion_id == *id))?;
    Some((Key::Bench(id), id, cfg.aram_bench.grab_delay_ms))
}
pub struct AutomationEngine {
    flow: Mutex<Flow>,
    /// 与设置界面共享的同一份配置。
    settings: Arc<RwLock<AutomationSettings>>,
    actions: Arc<dyn LcuActions>,
}

impl AutomationEngine {
    pub fn new(settings: Arc<RwLock<AutomationSettings>>, actions: Arc<dyn LcuActions>) -> Self {
        Self {
            settings,
            actions,
            flow: Mutex::default(),
        }
    }

    /// 用户在界面上修改设置后调用，下一次动作立即按新设置执行。
    pub fn update_settings(&self, settings: AutomationSettings) {
        *self.settings.write().unwrap_or_else(|p| p.into_inner()) = settings;
    }

    /// 游戏阶段变化时调用。
    pub async fn on_phase_change(&self, phase: &GameflowPhase) {
        let cfg = self.settings().post_game;
        let armed = {
            let mut flow = self.flow.lock().unwrap();
            if flow.phase.as_ref() == Some(phase) {
                return;
            }
            let previous = flow.phase.replace(phase.clone());
            flow.generation += 1;
            flow.seen.clear();
            flow.bench_at = None;
            flow.armed
                .take()
                .is_some_and(|t| t.elapsed() < Duration::from_secs(30))
                && previous == Some(GameflowPhase::EndOfGame)
        };
        let result = match phase {
            GameflowPhase::ReadyCheck => return self.accept_if_enabled("ReadyCheck").await,
            GameflowPhase::PreEndOfGame if cfg.auto_honor => {
                self.actions.honor_first_eligible().await.map(|_| ())
            }
            GameflowPhase::EndOfGame if cfg.auto_play_again => {
                let result = self.actions.play_again().await;
                if result.is_ok() && cfg.auto_requeue {
                    self.flow.lock().unwrap().armed = Some(Instant::now());
                }
                result
            }
            GameflowPhase::Lobby if armed && cfg.auto_requeue => {
                tokio::time::sleep(Duration::from_millis(350)).await;
                if !self.settings().post_game.auto_requeue
                    || self.flow.lock().unwrap().phase.as_ref() != Some(phase)
                {
                    return;
                }
                self.actions.start_matchmaking().await
            }
            _ => return,
        };
        if let Err(error) = result {
            tracing::warn!(%error,?phase,"post-game failed")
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

    pub fn clear_session(&self) {
        let mut flow = self.flow.lock().unwrap();
        flow.generation += 1;
        flow.seen.clear();
        flow.bench_at = None;
    }
    pub async fn on_champ_select_session(&self, session: &ChampSelectSession) {
        let Some((key, _, delay)) = plan(session, &self.settings()) else {
            return;
        };
        let (generation, delay) = {
            let mut flow = self.flow.lock().unwrap();
            if flow
                .phase
                .as_ref()
                .is_some_and(|p| *p != GameflowPhase::ChampSelect)
                || !flow.seen.insert(key)
            {
                return;
            }
            let mut wait = Duration::from_millis(delay.min(15000));
            if matches!(key, Key::Bench(_))
                && let Some(t) = flow.bench_at
            {
                wait = wait.max(Duration::from_secs(1).saturating_sub(t.elapsed()));
            }
            (flow.generation, wait)
        };
        tokio::time::sleep(delay).await;
        // 只依据最新会话执行，避免延迟期间队友改变预选或本人已锁定。
        let fresh = self.actions.champ_select_session().await;
        let next = fresh.as_ref().ok().and_then(|s| plan(s, &self.settings()));
        let id = {
            let mut flow = self.flow.lock().unwrap();
            if flow.generation != generation {
                return;
            }
            let Some((_, id, _)) = next.filter(|(k, _, _)| *k == key) else {
                flow.seen.remove(&key);
                return;
            };
            if matches!(key, Key::Bench(_)) {
                if flow
                    .bench_at
                    .is_some_and(|t| t.elapsed() < Duration::from_secs(1))
                {
                    flow.seen.remove(&key);
                    return;
                }
                flow.bench_at = Some(Instant::now());
            }
            id
        };
        let result = match key {
            Key::Action(action) => {
                self.actions
                    .complete_champ_select_action(action, id, true)
                    .await
            }
            Key::Bench(_) => self.actions.swap_bench_champion(id).await,
        };
        if let Err(error) = result {
            tracing::warn!(%error,id,"champ select action failed")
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
        session: AsyncMutex<ChampSelectSession>,
        picks: AsyncMutex<Vec<i64>>,
    }

    #[async_trait]
    impl LcuActions for RecordingActions {
        async fn complete_champ_select_action(
            &self,
            _action_id: i64,
            champion_id: i64,
            _completed: bool,
        ) -> Result<()> {
            self.picks.lock().await.push(champion_id);
            Ok(())
        }
        async fn swap_bench_champion(&self, champion_id: i64) -> Result<()> {
            self.picks.lock().await.push(champion_id);
            Ok(())
        }
        async fn honor_first_eligible(&self) -> Result<bool> {
            self.accepts.lock().await.push("honor");
            Ok(true)
        }
        async fn play_again(&self) -> Result<()> {
            self.accepts.lock().await.push("again");
            Ok(())
        }
        async fn start_matchmaking(&self) -> Result<()> {
            self.accepts.lock().await.push("queue");
            Ok(())
        }
        async fn accept_ready_check(&self) -> Result<()> {
            self.accepts.lock().await.push("accept");
            Ok(())
        }

        async fn champ_select_session(&self) -> Result<ChampSelectSession> {
            Ok(self.session.lock().await.clone())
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

    fn selection(kind: &str) -> ChampSelectSession {
        use companion_model::{ChampSelectAction, ChampSelectPlayer};
        ChampSelectSession {
            local_player_cell_id: Some(1),
            my_team: vec![
                ChampSelectPlayer {
                    cell_id: 1,
                    ..Default::default()
                },
                ChampSelectPlayer {
                    cell_id: 2,
                    champion_id: Some(2),
                    ..Default::default()
                },
            ],
            actions: vec![vec![
                ChampSelectAction {
                    id: 7,
                    actor_cell_id: 1,
                    action_type: kind.into(),
                    is_in_progress: true,
                    ..Default::default()
                },
                ChampSelectAction {
                    action_type: "ban".into(),
                    completed: true,
                    champion_id: 1,
                    ..Default::default()
                },
            ]],
            ..Default::default()
        }
    }
    #[tokio::test]
    async fn pick_skips_bans_and_picks_once_per_session() {
        let (engine, actions) = engine_with(AutomationSettings {
            auto_pick: AutoPickSettings {
                enabled: true,
                champion_ids: vec![1, 2, 3],
                lock_delay_ms: 0,
            },
            ..Default::default()
        });
        let s = selection("pick");
        *actions.session.lock().await = s.clone();
        engine.on_champ_select_session(&s).await;
        engine.on_champ_select_session(&s).await;
        assert_eq!(*actions.picks.lock().await, vec![3]);
        engine.on_phase_change(&GameflowPhase::Lobby).await;
        engine.on_phase_change(&GameflowPhase::ChampSelect).await;
        engine.on_champ_select_session(&s).await;
        assert_eq!(*actions.picks.lock().await, vec![3, 3]);
    }
    #[tokio::test]
    async fn ban_rechecks_new_intent_and_switch() {
        let (engine, actions) = engine_with(AutomationSettings {
            auto_ban: companion_model::AutoBanSettings {
                enabled: true,
                champion_ids: vec![1, 2, 3, 4],
                ban_delay_ms: 5,
            },
            ..Default::default()
        });
        let s = selection("ban");
        let mut fresh = s.clone();
        fresh.my_team[1].champion_pick_intent = Some(3);
        *actions.session.lock().await = fresh;
        engine.on_champ_select_session(&s).await;
        engine.clear_session();
        tokio::join!(engine.on_champ_select_session(&s), async {
            tokio::task::yield_now().await;
            engine.update_settings(Default::default())
        });
        assert_eq!(*actions.picks.lock().await, vec![4]);
    }
    #[tokio::test]
    async fn bench_only_upgrades_once() {
        let (engine, actions) = engine_with(AutomationSettings {
            aram_bench: companion_model::AramBenchSettings {
                enabled: true,
                wishlist_champion_ids: vec![5, 3, 4],
                grab_delay_ms: 0,
            },
            ..Default::default()
        });
        let mut s = selection("");
        s.bench_enabled = true;
        s.my_team[0].champion_id = Some(5);
        s.bench_champions = vec![companion_model::BenchChampion { champion_id: 3 }];
        *actions.session.lock().await = s.clone();
        engine.on_champ_select_session(&s).await;
        assert!(actions.picks.lock().await.is_empty());
        s.my_team[0].champion_id = Some(4);
        *actions.session.lock().await = s.clone();
        engine.on_champ_select_session(&s).await;
        engine.on_champ_select_session(&s).await;
        assert_eq!(*actions.picks.lock().await, vec![3]);
    }
    #[tokio::test]
    async fn only_requeue_after_play_again_once() {
        use GameflowPhase::{EndOfGame, Lobby, None, PreEndOfGame};
        let (engine, actions) = engine_with(AutomationSettings {
            post_game: companion_model::PostGameSettings {
                auto_honor: true,
                auto_play_again: true,
                auto_requeue: true,
            },
            ..Default::default()
        });
        for phase in [
            Lobby,
            PreEndOfGame,
            PreEndOfGame,
            EndOfGame,
            EndOfGame,
            Lobby,
            Lobby,
            None,
            Lobby,
            EndOfGame,
            None,
            Lobby,
        ] {
            engine.on_phase_change(&phase).await;
        }
        assert_eq!(
            *actions.accepts.lock().await,
            vec!["honor", "again", "queue", "again"]
        );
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
    async fn phase_alone_never_picks() {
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
            async fn complete_champ_select_action(
                &self,
                _action_id: i64,
                _champion_id: i64,
                _completed: bool,
            ) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
            async fn swap_bench_champion(&self, _champion_id: i64) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
            async fn honor_first_eligible(&self) -> Result<bool> {
                Err(Error::ClientNotConnected)
            }
            async fn play_again(&self) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
            async fn start_matchmaking(&self) -> Result<()> {
                Err(Error::ClientNotConnected)
            }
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
