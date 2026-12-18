//! 应用共享状态：所有 crate 在这里组装（依赖注入），IPC 命令与后台任务共用同一份。

use std::sync::{Arc, RwLock};

use companion_assets::AssetManager;
use companion_automation::AutomationEngine;
use companion_lcu::{LcuClient, SharedLcu};
use companion_live::LiveClient;
use companion_model::{AppEvent, AppSettings, ClientSnapshot, Error, RankedStats, Result};
use companion_storage::Storage;
use tauri::Emitter;
use tokio::sync::watch;

use crate::snapshot::Snapshot;

/// 事件出口：负责把事件送到前端。抽成类型是为了测试时能换成收集器。
pub type EventSink = Arc<dyn Fn(&AppEvent) + Send + Sync>;

pub struct AppState {
    storage: Arc<Storage>,
    settings: Arc<RwLock<AppSettings>>,
    /// 当前可用的 LCU 连接；客户端未运行时为 `None`
    lcu: watch::Sender<Option<Arc<LcuClient>>>,
    /// 连接 LCU 用的 HTTP 客户端与 TLS 配置（WebSocket 也用这份配置）
    pub lcu_http: reqwest::Client,
    pub lcu_tls: Arc<rustls::ClientConfig>,
    pub live: Arc<LiveClient>,
    pub assets: Arc<AssetManager>,
    pub engine: Arc<AutomationEngine>,
    cache: RwLock<Snapshot>,
    sink: EventSink,
}

impl AppState {
    /// 由 Tauri 启动流程调用：决定数据目录，并把事件出口接到前端。
    pub fn init(app: &tauri::AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        use tauri::Manager;

        let data_dir = app.path().app_data_dir()?;
        let storage = Arc::new(Storage::open(data_dir.join("companion.sqlite"))?);

        let handle = app.clone();
        let sink: EventSink = Arc::new(move |event: &AppEvent| {
            let payload = match event.payload() {
                Ok(payload) => payload,
                Err(e) => {
                    tracing::error!(error = %e, "failed to serialize event payload");
                    return;
                }
            };
            if let Err(e) = handle.emit(event.name(), payload) {
                tracing::warn!(error = %e, event = event.name(), "failed to deliver event to frontend");
            }
        });

        Self::assemble(storage, sink)
    }

    fn assemble(
        storage: Arc<Storage>,
        sink: EventSink,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        let settings = Arc::new(RwLock::new(storage.load_settings()?));
        let automation = settings
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .automation
            .clone();

        let (lcu, lcu_rx) = watch::channel(None);
        let engine = Arc::new(AutomationEngine::new(
            Arc::new(RwLock::new(automation)),
            Arc::new(SharedLcu::new(lcu_rx)),
        ));

        Ok(Self {
            lcu,
            lcu_http: companion_http::loopback_client()?,
            lcu_tls: companion_http::loopback_tls_config(),
            live: Arc::new(LiveClient::new(companion_http::loopback_client()?)),
            assets: Arc::new(
                AssetManager::new(storage.clone(), companion_http::public_client()?)
                    .with_fallback(companion_http::public_direct_client()?),
            ),
            engine,
            storage,
            settings,
            cache: RwLock::new(Snapshot::default()),
            sink,
        })
    }

    // —— 事件 ——

    /// 更新快照缓存并推送给前端。所有面向前端的状态变化都必须经过这里，保证快照与事件一致。
    pub fn emit(&self, event: AppEvent) {
        let should_emit = self
            .cache
            .write()
            .unwrap_or_else(|p| p.into_inner())
            .apply(&event);
        if should_emit {
            (self.sink)(&event);
        }
    }

    pub fn snapshot(&self) -> ClientSnapshot {
        self.cache
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .to_client_snapshot()
    }

    /// 段位不通过事件推送（变化很少），只更新快照，前端刷新时取到。
    pub fn set_ranked(&self, ranked: RankedStats) {
        self.cache.write().unwrap_or_else(|p| p.into_inner()).ranked = Some(ranked);
    }

    // —— 连接 ——

    pub fn current_lcu(&self) -> Result<Arc<LcuClient>> {
        self.lcu.borrow().clone().ok_or(Error::ClientNotConnected)
    }

    pub fn set_lcu(&self, lcu: Option<Arc<LcuClient>>) {
        // 没有订阅者不算错误
        let _ = self.lcu.send(lcu);
    }

    // —— 设置 ——

    pub fn settings(&self) -> AppSettings {
        self.settings
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    /// 落盘后同步更新内存里的两份副本：设置界面读的那份、自动化引擎读的那份。
    pub fn save_settings(&self, mut settings: AppSettings) -> Result<AppSettings> {
        settings.mascot.ui_opacity = settings.mascot.ui_opacity.clamp(70, 100);
        self.storage.save_settings(&settings)?;
        self.engine.update_settings(settings.automation.clone());
        *self.settings.write().unwrap_or_else(|p| p.into_inner()) = settings.clone();
        Ok(settings)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_update_clamps_opacity_before_persisting_and_returning() {
        let storage = Arc::new(Storage::open_in_memory().unwrap());
        let state = AppState::assemble(storage.clone(), Arc::new(|_| {})).unwrap();
        for (input, expected) in [(0, 70), (70, 70), (85, 85), (100, 100), (255, 100)] {
            let mut settings = state.settings();
            settings.mascot.ui_opacity = input;
            settings.automation.live_assistant = true;
            let saved = state.save_settings(settings).unwrap();
            assert_eq!(saved.mascot.ui_opacity, expected);
            assert!(saved.automation.live_assistant);
            assert_eq!(state.settings(), saved);
            assert_eq!(storage.load_settings().unwrap(), saved);
        }
    }

    #[test]
    fn setup_assembles_state_without_tokio_runtime() {
        assert!(tokio::runtime::Handle::try_current().is_err());
        let storage = Arc::new(Storage::open_in_memory().unwrap());
        let state = AppState::assemble(storage, Arc::new(|_| {})).unwrap();
        assert_eq!(
            state.snapshot().status,
            companion_model::ClientStatus::Stopped
        );
        assert!(matches!(
            state.current_lcu(),
            Err(Error::ClientNotConnected)
        ));
    }
}
