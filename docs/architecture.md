# 峡谷伴侣架构

桌面端由 Vue 3 WebView 和 Tauri 2 Rust 进程组成。前端负责展示和交互，Rust 负责发现客户端、维护连接、执行自动化和持久化。LCU 令牌只在 Rust 内使用。

## 从启动到进入对局

1. `src-tauri/src/lib.rs` 注册单实例和窗口状态插件、IPC 命令，初始化日志和共享的 `Arc<AppState>`。设置从应用数据目录下的 `companion.sqlite` 加载。英雄表在后台同步，失败时保留本地数据。
2. `supervisor.rs` 监听进程变化，建立 LCU 连接，拉取初始信息并消费 WebSocket 事件。连接中断后，进程仍在就重试。进入 `connecting` 时清空上次连接的阶段、召唤师和段位。
3. `state.rs` 先更新 `snapshot.rs` 中的缓存，再向 WebView 发事件。同一阶段不重复广播，避免大厅事件触发刷新后再次触发自己。自动化和语音映射由 supervisor 驱动。
4. 局内数据来自独立的 Live Client 服务。前端按需请求，LCU 已连接并不保证局内接口可用。

## Rust 工作区

| crates/ 下的包 | 职责与边界 |
| --- | --- |
| companion-model | 共享模型、阶段、事件和错误码，无 I/O |
| companion-watcher | 用 sysinfo 发现 LeagueClientUx，从启动参数提取端口和令牌，通过 Tokio watch 通知变化 |
| companion-http | 构造本机与公网 HTTP 客户端及 TLS 配置 |
| companion-lcu | 认证、REST 查询、接受对局和 WebSocket 事件解析 |
| companion-live | 从本机 2999 端口读取对局数据，整理双方队伍和玩家快照 |
| companion-storage | SQLite 迁移、设置、玩家备注与版本资产读写 |
| companion-assets | 比对 Data Dragon 版本，按需更新英雄表及版本记录 |
| companion-automation | 根据阶段和设置自动接受对局，自动选人仅预留配置与流程 |
| companion-analyzer | 从输入的战绩摘要计算玩家标签、常用英雄和雷达评分，未暴露分析命令 |
| companion-sgp | 已实现双窗口限流，尚未接入战绩查询 |
| companion-voice | 将阶段变化映射为语音提示，目前仅记录日志，未播放音频 |

## 前端与 IPC

`src/main.ts` 挂载 Vue、Pinia 和 Vue Router。路由使用 hash 模式，首页静态导入，其余页面按需加载。客户端、自动化、主题分别由 `src/stores/` 管理。客户端 store 先订阅事件再读取初始快照，销毁时解除订阅。

业务命令经 `src/lib/ipc/commands.ts` 调用，对应 `src-tauri/src/commands.rs` 和 `lib.rs` 中的注册表。除整份更新设置外，前端无需传参。Rust 的 State 由 Tauri 注入。

| 命令 | 成功结果 |
| --- | --- |
| `client_get_snapshot` / `client_refresh` | `ClientSnapshot`，分别读缓存和主动查询 LCU |
| `client_accept_ready_check` | Rust 单元值，前端用 void 忽略 |
| `settings_get` / `settings_update({ settings })` | `AppSettings` |
| `live_get_snapshot` | `LiveSnapshot` |
| `assets_get_versions` / `assets_sync_champions` | 分别返回 `AssetVersion[]` 和 `SyncReport` |

事件由 `companion-model/src/events.rs` 定义，`src/lib/ipc/events.ts` 解包 payload。下面的路径以 `crates/` 为 Rust 包根目录。

| 事件 | payload |
| --- | --- |
| `client://status` | `ClientStatusEvent`，含状态、端口和时间戳 |
| `client://gameflow-phase` | `GameflowPhaseEvent`，含阶段和时间戳 |
| `client://summoner` | `CurrentSummoner` 本身 |

段位仅随快照返回。字段采用 camelCase，可空值用 null，未知阶段按原字符串透传。命令失败返回 `{ code, message }`。更改结构时同步核对 `src/types/ipc.ts`。主窗口的拖动、最小化、切换最大化和关闭由 `src-tauri/capabilities/` 授权。

## 网络与构建

- LCU 和 Live Client 只走回环直连，不用代理。本机 TLS 允许回环服务自签名证书，不能复用于公网。
- Rust 公网资源请求校验证书，先走系统代理，获取失败后用无代理客户端直连重试。WebView 直接加载的头像由 `src/lib/assets.ts` 拼接 CDN 地址，不经过 Rust 重试逻辑。
- Windows 使用 Rust 1.92、`x86_64-pc-windows-gnu` 和 edition 2024。保持 sysinfo 0.38 系列，rustls 仅用 ring，不引入 aws-lc-rs。Tauri 的 lib 仅生成 rlib。
- 在根目录运行 `cargo test --workspace` 和 `cargo clippy --workspace --all-targets -- -D warnings`。真实资源同步单独运行 `cargo test -p companion-assets -- --ignored`。

## 主题对比度复核

`src/assets/styles/main.css` 使用 Tailwind CSS 和根元素 CSS 变量。脚本可依次切换默认、mint、dark 三套主题，用 getComputedStyle 读取正文、控件边界及相邻背景色。按实际层次把半透明颜色合成到背景上，渐变区域取对比度最低的采样点。

将每个 sRGB 通道归一化为 c。若 c ≤ 0.04045，线性值为 c / 12.92，否则为 ((c + 0.055) / 1.055)^2.4。相对亮度 L = 0.2126R + 0.7152G + 0.0722B。用 (较亮 L + 0.05) / (较暗 L + 0.05) 计算比值，正文至少 4.5，控件边界至少 3。输出不达标的主题、元素和状态。
