//! `companion-watcher` —— 进程与连接守护。
//!
//! 职责：发现 `LeagueClientUx` 进程，从它的启动参数里解出 LCU 的端口与 token，
//! 并在进程启停时通过 `watch` 通道通知订阅者。
//!
//! 为什么要守护：端口和 token 每次启动客户端都会变，不能配置一次用到底。
//!
//! 取不到启动参数时的退路：客户端以管理员身份运行、而本程序没有时，系统不允许读它的命令行。
//! 这时改读客户端目录下的 `lockfile`（同样记录着端口与密码）。

use std::ffi::OsString;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use companion_model::{CLIENT_PROCESS_NAME, ClientState, ConnParams};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tokio::sync::watch;
use tokio::task::JoinHandle;

/// 轮询间隔。进程启停不需要秒级响应，2 秒足够，且几乎不占 CPU。
pub const DEFAULT_POLL_INTERVAL: Duration = Duration::from_secs(2);

const LOCKFILE_NAME: &str = "lockfile";

/// 守护句柄。克隆 `subscribe()` 得到的接收端即可观察状态；最后一个句柄被丢弃时后台任务停止。
pub struct ClientWatcher {
    state: watch::Receiver<ClientState>,
    task: JoinHandle<()>,
}

impl ClientWatcher {
    /// 以默认间隔启动后台探测。
    pub fn spawn() -> Self {
        Self::spawn_with_interval(DEFAULT_POLL_INTERVAL)
    }

    pub fn spawn_with_interval(interval: Duration) -> Self {
        let (tx, rx) = watch::channel(detect());
        let task = tokio::spawn(async move {
            loop {
                tokio::time::sleep(interval).await;
                let next = detect();
                if next != *tx.borrow() {
                    match &next {
                        ClientState::Running(params) => {
                            tracing::info!(
                                pid = params.pid,
                                port = params.port,
                                "league client detected"
                            );
                        }
                        ClientState::Stopped => tracing::info!("league client exited"),
                    }
                    // 没有订阅者不算错误
                    let _ = tx.send(next);
                }
            }
        });
        Self { state: rx, task }
    }

    /// 订阅状态变化。初始值是启动那一刻的探测结果。
    pub fn subscribe(&self) -> watch::Receiver<ClientState> {
        self.state.clone()
    }

    /// 等到客户端处于运行状态，返回连接参数。守护任务已停止时返回 `None`。
    pub async fn wait_running(&self) -> Option<Arc<ConnParams>> {
        let mut rx = self.state.clone();
        loop {
            if let ClientState::Running(params) = rx.borrow_and_update().clone() {
                return Some(params);
            }
            rx.changed().await.ok()?;
        }
    }
}

impl Drop for ClientWatcher {
    fn drop(&mut self) {
        self.task.abort();
    }
}

/// 同步探测一次。
pub fn detect() -> ClientState {
    let mut system = System::new();
    // refresh_processes 默认不读命令行，必须显式要求
    system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_cmd(UpdateKind::Always)
            .with_exe(UpdateKind::Always),
    );

    let mut saw_process = false;
    for (pid, process) in system.processes() {
        if !is_client_process(process.name()) {
            continue;
        }
        saw_process = true;
        let pid = pid.as_u32();
        if let Some(params) = parse_conn_args(pid, process.cmd()) {
            return ClientState::Running(Arc::new(params));
        }
        if let Some(params) = process.exe().and_then(|exe| read_lockfile(pid, exe)) {
            tracing::info!(pid, "connection params read from lockfile");
            return ClientState::Running(Arc::new(params));
        }
    }

    if saw_process {
        warn_once(
            "发现 LeagueClientUx，但读不到它的启动参数。若客户端以管理员身份运行，本程序也需要同样的权限。",
        );
    }
    ClientState::Stopped
}

/// 进程名比较不区分大小写，并忽略 `.exe` 后缀。
fn is_client_process(name: &std::ffi::OsStr) -> bool {
    let name = name.to_string_lossy().to_ascii_lowercase();
    name.trim_end_matches(".exe") == CLIENT_PROCESS_NAME
}

/// 从启动参数里找 `--app-port` 和 `--remoting-auth-token`。
pub fn parse_conn_args(pid: u32, args: &[OsString]) -> Option<ConnParams> {
    let mut port = None;
    let mut token = None;
    for arg in args {
        let text = arg.to_string_lossy();
        if let Some(value) = text.strip_prefix("--app-port=") {
            port = value.parse().ok();
        } else if let Some(value) = text.strip_prefix("--remoting-auth-token=") {
            token = Some(value.to_owned());
        }
    }
    Some(ConnParams::new(pid, port?, token?))
}

/// `lockfile` 的内容形如 `LeagueClient:<pid>:<port>:<password>:https`，密码就是 LCU 的 token。
pub fn parse_lockfile(content: &str) -> Option<(u16, String)> {
    let mut parts = content.trim().split(':');
    let _name = parts.next()?;
    let _pid = parts.next()?;
    let port = parts.next()?.parse().ok()?;
    let token = parts.next()?.to_owned();
    Some((port, token))
}

/// 读取可执行文件所在目录下的 `lockfile`。
fn read_lockfile(pid: u32, exe: &Path) -> Option<ConnParams> {
    let content = std::fs::read_to_string(exe.parent()?.join(LOCKFILE_NAME)).ok()?;
    let (port, token) = parse_lockfile(&content)?;
    Some(ConnParams::new(pid, port, token))
}

fn warn_once(message: &'static str) {
    static WARNED: AtomicBool = AtomicBool::new(false);
    if !WARNED.swap(true, Ordering::Relaxed) {
        tracing::warn!(message);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsStr;

    fn args(list: &[&str]) -> Vec<OsString> {
        list.iter().map(OsString::from).collect()
    }

    #[test]
    fn parses_port_and_token_from_command_line() {
        // 取自真实客户端的启动参数（token 已替换）
        let params = parse_conn_args(
            4242,
            &args(&[
                r"D:\WeGameApps\英雄联盟\LeagueClient\LeagueClientUx.exe",
                "--riotclient-auth-token=riot-client-token",
                "--riotclient-app-port=63561",
                "--app-port=61146",
                "--remoting-auth-token=AbC123-xyz_789",
                "--locale=zh_CN",
                "--disable-renderscript-access-to-riotevents",
            ]),
        )
        .unwrap();
        assert_eq!(params.pid, 4242);
        assert_eq!(params.port, 61146);
        // 注意不能误取成 Riot Client 的端口和 token
        assert_eq!(params.token.expose(), "AbC123-xyz_789");
    }

    #[test]
    fn missing_or_malformed_arguments_yield_none() {
        assert!(parse_conn_args(1, &args(&["--app-port=1234"])).is_none());
        assert!(parse_conn_args(1, &args(&["--remoting-auth-token=t"])).is_none());
        assert!(
            parse_conn_args(
                1,
                &args(&["--app-port=not-a-number", "--remoting-auth-token=t"])
            )
            .is_none()
        );
        assert!(parse_conn_args(1, &[]).is_none());
    }

    #[test]
    fn parses_lockfile() {
        let (port, token) = parse_lockfile("LeagueClient:1234:51515:K1x2-yZ3_:https").unwrap();
        assert_eq!(port, 51515);
        assert_eq!(token, "K1x2-yZ3_");
        assert_eq!(parse_lockfile("garbage"), None);
        assert_eq!(parse_lockfile("LeagueClient:1:abc:p:https"), None);
    }

    #[test]
    fn client_process_name_is_case_insensitive() {
        assert!(is_client_process(OsStr::new("LeagueClientUx.exe")));
        assert!(is_client_process(OsStr::new("leagueclientux")));
        assert!(!is_client_process(OsStr::new("LeagueClientUxRender.exe")));
        assert!(!is_client_process(OsStr::new("LeagueClient.exe")));
    }

    /// 真实调用 sysinfo：验证"能枚举进程、能读到命令行"这件事在本机成立。
    #[test]
    fn own_process_is_enumerated_with_its_command_line() {
        let mut system = System::new();
        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cmd(UpdateKind::Always),
        );
        let me = system
            .process(sysinfo::Pid::from_u32(std::process::id()))
            .expect("current process should be listed");
        assert!(
            !me.cmd().is_empty(),
            "command line should be readable for own process"
        );
    }

    #[test]
    fn detect_does_not_panic() {
        let _ = detect();
    }
}
