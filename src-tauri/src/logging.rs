//! 日志：开发时打到控制台，同时按天滚动写到应用的日志目录。
//!
//! `RUST_LOG` 环境变量可以覆盖默认过滤级别，例如 `RUST_LOG=companion_lcu=debug`。

use std::sync::OnceLock;

use tauri::Manager;
use tracing_appender::non_blocking::WorkerGuard;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

fn default_filter() -> &'static str {
    // 第三方库的 info 级日志太吵，只保留自己代码的
    "info,hyper_util=warn,reqwest=warn,rustls=warn,tao=warn,naga=warn"
}

pub fn init(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let log_dir = app.path().app_log_dir()?;
    std::fs::create_dir_all(&log_dir)?;

    let file = tracing_appender::rolling::daily(&log_dir, "companion.log");
    let (file_writer, guard) = tracing_appender::non_blocking(file);
    // guard 被丢弃时后台写线程会停掉，所以放进静态变量让它活到进程结束
    static GUARD: OnceLock<WorkerGuard> = OnceLock::new();
    let _ = GUARD.set(guard);

    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(default_filter()));
    tracing_subscriber::registry()
        .with(filter)
        // release 构建没有控制台，这一路自然失效，不影响文件日志
        .with(tracing_subscriber::fmt::layer().with_writer(std::io::stdout))
        .with(
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(file_writer),
        )
        .try_init()?;

    tracing::info!(dir = %log_dir.display(), "logging initialized");
    Ok(())
}
