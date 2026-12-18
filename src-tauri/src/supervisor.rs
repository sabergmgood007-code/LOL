//! 连接守护：把 watcher 的"进程在不在"翻译成"LCU 连得上吗"，并驱动自动化与前端事件。
//!
//! 状态循环：`Stopped → Connecting → Connected → Disconnected → (客户端仍在运行则) Connecting …`
//! 所有重连决策都集中在这一个循环里；`LcuClient` 与 WebSocket 自身不重连。

use std::sync::Arc;
use std::time::Duration;

use companion_lcu::events::LcuEvent;
use companion_lcu::{LcuClient, ws};
use companion_model::{
    AppEvent, ClientState, ClientStatus, ConnParams, CurrentSummoner, GameflowPhase, Result,
};
use companion_voice::VoiceCue;
use companion_watcher::ClientWatcher;
use tokio::sync::{mpsc, watch};

use crate::state::AppState;

/// 连接断开后的重试间隔
const RECONNECT_DELAY: Duration = Duration::from_secs(1);
const PROFILE_RETRY: Duration = Duration::from_secs(3);
/// WebSocket 之外再定时核对一次阶段，防止丢事件造成状态漂移
const RECONCILE_INTERVAL: Duration = Duration::from_secs(15);

/// 启动守护任务，随应用运行到结束。
pub fn start(state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        // setup 主线程没有 Tokio 上下文。进入运行时后再启动探测，并持有句柄直到守护循环结束。
        let watcher = ClientWatcher::spawn();
        run(state, watcher.subscribe()).await;
    });
}

/// 一条已建立的 LCU 连接：REST 客户端 + 事件流。
struct Connection {
    lcu: Arc<LcuClient>,
    events: mpsc::Receiver<LcuEvent>,
}

async fn run(state: Arc<AppState>, mut client: watch::Receiver<ClientState>) {
    // 上一次推出去的阶段。断线重连后保留，避免同一阶段重复触发自动化
    let mut last_phase: Option<GameflowPhase> = None;

    loop {
        let Some(params) = wait_running(&mut client).await else {
            tracing::info!("client watcher stopped, supervisor exits");
            return;
        };

        state.emit(AppEvent::client_status(
            ClientStatus::Connecting,
            Some(params.port),
        ));
        let connection = match connect(&state, &params).await {
            Ok(connection) => connection,
            Err(e) => {
                tracing::warn!(error = %e, "failed to connect to league client, retrying");
                state.emit(AppEvent::client_status(
                    ClientStatus::Disconnected,
                    Some(params.port),
                ));
                tokio::time::sleep(RECONNECT_DELAY).await;
                continue;
            }
        };

        state.set_lcu(Some(connection.lcu.clone()));
        state.emit(AppEvent::client_status(
            ClientStatus::Connected,
            Some(params.port),
        ));
        tracing::info!(
            port = params.port,
            pid = params.pid,
            "connected to league client"
        );

        bootstrap(&state, &connection, &mut last_phase).await;
        let reason = event_loop(&state, &mut client, connection, &mut last_phase).await;

        state.set_lcu(None);
        last_phase = None;
        state.engine.on_phase_change(&GameflowPhase::None).await;
        state.emit(AppEvent::ChampSelect(None));
        state.emit(AppEvent::client_status(
            ClientStatus::Disconnected,
            Some(params.port),
        ));
        tracing::info!(reason, "disconnected from league client");
        tokio::time::sleep(RECONNECT_DELAY).await;
    }
}

/// 阻塞到客户端处于运行状态。守护任务停止时返回 `None`。
async fn wait_running(client: &mut watch::Receiver<ClientState>) -> Option<Arc<ConnParams>> {
    loop {
        if let ClientState::Running(params) = client.borrow_and_update().clone() {
            return Some(params);
        }
        client.changed().await.ok()?;
    }
}

async fn connect(state: &AppState, params: &ConnParams) -> Result<Connection> {
    let lcu = Arc::new(LcuClient::new(params, state.lcu_http.clone()));
    // 先用 REST 确认端口与 token 有效，再去建 WebSocket
    lcu.gameflow_phase().await?;
    let events = ws::open_event_stream(params, state.lcu_tls.clone(), lcu.auth_header()).await?;
    Ok(Connection { lcu, events })
}

/// 连上之后先把当前状态补齐：前端的画面不依赖"连接之后恰好发生了什么"。
async fn bootstrap(
    state: &Arc<AppState>,
    connection: &Connection,
    last_phase: &mut Option<GameflowPhase>,
) {
    let lcu = &connection.lcu;

    complete_profile(state, lcu).await;
    match lcu.gameflow_phase().await {
        Ok(phase) => publish_phase(state, lcu, phase, last_phase).await,
        Err(e) => tracing::warn!(error = %e, "failed to load gameflow phase"),
    }
}

async fn complete_profile(state: &AppState, lcu: &Arc<LcuClient>) {
    if state.snapshot().summoner.is_none() {
        match lcu.current_summoner().await {
            Ok(summoner) if state.snapshot().summoner.is_none() => {
                state.emit(AppEvent::summoner(summoner))
            }
            Ok(_) => (),
            Err(e) => tracing::warn!(error = %e, "failed to load current summoner"),
        }
    }
    if state.snapshot().ranked.is_none() {
        refresh_ranked(state, lcu).await;
    }
}

async fn refresh_ranked(state: &AppState, lcu: &Arc<LcuClient>) {
    let before = state.snapshot().summoner;
    if let Ok(ranked) = lcu.current_ranked_stats().await {
        // 请求期间可能已经换号或重连，不能写回旧段位。
        let same_player = match (before, state.snapshot().summoner) {
            (Some(old), Some(new)) => old.same_account(&new),
            (None, None) => true,
            _ => false,
        };
        if same_player
            && state
                .current_lcu()
                .is_ok_and(|current| Arc::ptr_eq(&current, lcu))
        {
            state.emit(AppEvent::ranked(ranked));
        }
    }
}

fn request_ranked(state: &Arc<AppState>, lcu: &Arc<LcuClient>) {
    let (state, lcu) = (state.clone(), lcu.clone());
    tokio::spawn(async move { refresh_ranked(&state, &lcu).await });
}

/// 持续处理事件，直到客户端进程变化或事件流断开。返回断开原因（用于日志）。
async fn event_loop(
    state: &Arc<AppState>,
    client: &mut watch::Receiver<ClientState>,
    mut connection: Connection,
    last_phase: &mut Option<GameflowPhase>,
) -> &'static str {
    let mut reconcile = tokio::time::interval(RECONCILE_INTERVAL);
    reconcile.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    reconcile.tick().await; // interval 的第一次 tick 立刻返回，跳过它
    // 保持一个连接内的补拉任务。慢请求不能阻塞 WS，断线时随事件循环一起取消。
    let retry_once = || async {
        tokio::time::sleep(PROFILE_RETRY).await;
        if state.needs_profile() {
            complete_profile(state, &connection.lcu).await;
        }
    };
    let retry = retry_once();
    tokio::pin!(retry);

    loop {
        tokio::select! {
            _ = &mut retry, if state.needs_profile() => retry.set(retry_once()),
            changed = client.changed() => {
                // 进程退出，或客户端重启（端口变了）：两种情况都要重走一遍连接流程
                return if changed.is_err() { "client watcher stopped" } else { "league client process changed" };
            }
            event = connection.events.recv() => {
                let Some(event) = event else { return "event stream closed" };
                handle_event(state, &connection.lcu, event, last_phase).await;
            }
            _ = reconcile.tick() => {
                match connection.lcu.gameflow_phase().await {
                    Ok(phase) => publish_phase(state, &connection.lcu, phase, last_phase).await,
                    Err(e) => tracing::debug!(error = %e, "phase reconcile failed"),
                }
            }
        }
    }
}

fn publish_session(state: &AppState, session: Option<companion_model::ChampSelectSession>) {
    state.emit(AppEvent::ChampSelect(session.as_ref().map(|s| s.summary())));
    if let Some(session) = session {
        let engine = state.engine.clone();
        tokio::spawn(async move { engine.on_champ_select_session(&session).await });
    } else {
        state.engine.clear_session();
    }
}
async fn handle_event(
    state: &Arc<AppState>,
    lcu: &Arc<LcuClient>,
    event: LcuEvent,
    last_phase: &mut Option<GameflowPhase>,
) {
    if let Some(phase) = event.gameflow_phase() {
        publish_phase(state, lcu, phase, last_phase).await;
    } else if let Some(session) = event.champ_select_session() {
        if *last_phase == Some(GameflowPhase::ChampSelect) {
            publish_session(state, session)
        }
    } else if let Some(ready_state) = event.ready_check_state() {
        // 自动化动作用后台任务跑：一次慢请求不能卡住事件循环
        let engine = state.engine.clone();
        let ready_state = ready_state.to_owned();
        tokio::spawn(async move { engine.on_ready_check(&ready_state).await });
    } else if let Some(data) = event.current_summoner() {
        match serde_json::from_value::<CurrentSummoner>(data.clone()) {
            Ok(summoner) => {
                state.emit(AppEvent::summoner(summoner));
                if state.needs_profile() {
                    request_ranked(state, lcu);
                }
            }
            Err(e) => tracing::debug!(error = %e, "malformed summoner event"),
        }
    }
}

/// 阶段变化是整个应用的"心跳"：前端、看板娘、语音、自动化都由它驱动。
async fn publish_phase(
    state: &Arc<AppState>,
    lcu: &Arc<LcuClient>,
    phase: GameflowPhase,
    last_phase: &mut Option<GameflowPhase>,
) {
    let previous = last_phase.replace(phase.clone());
    if previous == Some(phase.clone()) {
        return;
    }

    state.emit(AppEvent::phase(phase.clone()));

    if let Some(cue) = VoiceCue::from_phase_change(previous.as_ref(), &phase) {
        // 播放后端还没接入，先记日志确认映射正确
        tracing::info!(cue = cue.id(), "voice cue");
    }

    // 回到大厅意味着一局打完，段位可能变了
    if phase == GameflowPhase::Lobby && previous.is_some() {
        request_ranked(state, lcu);
    }

    // 阶段转换按到达顺序处理，确保再来一局成功后才消费排队标记。
    state.engine.on_phase_change(&phase).await;
    if previous == Some(GameflowPhase::ChampSelect) {
        publish_session(state, None)
    }
    if phase == GameflowPhase::ChampSelect
        && let Ok(session) = lcu.champ_select_session().await
    {
        publish_session(state, Some(session))
    }
}
