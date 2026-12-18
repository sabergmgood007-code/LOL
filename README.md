# lol-companion · 峡谷伴侣

峡谷伴侣（暂定名）是基于 Tauri 2、Vue 3 和 Rust Workspace 的英雄联盟桌面伴侣。它连接本机游戏客户端，跟踪从大厅到对局的阶段变化，并在游戏中展示双方实时数据。

## 当前功能

| 页面 | 可用功能 |
| --- | --- |
| 概览 | 监测 LCU 连接状态，显示当前召唤师、段位和游戏阶段 |
| 战绩 | 使用**示例数据**展示近期对局和 ECharts 图表，图表颜色随主题切换 |
| 局内对位 | 在对局中打开页面会立即读取 Live Client 快照，之后每 5 秒更新一次。离开页面或结束对局时停止轮询 |
| 自动化 | 可开启自动接受对局，设置保存在本机 |

自绘标题栏提供窗口控制和樱花粉、薄荷青、深色三套主题。应用启动时会在后台检查 Data Dragon 版本，按需同步英雄数据。

### 尚未接入

- 战绩页没有查询真实账号。SGP 目前仅实现双窗口令牌桶限流器。
- 自动选人尚不可用，LCU 选人接口返回 `NotImplemented`。
- 语音播报仅完成事件映射，尚未播放音频。PixiJS 和 Live2D 均未安装。

## 在 Windows 上运行

准备 Node.js（`^22.18.0 || >=24.12.0`）、pnpm 11.15.1、Rust 和 WebView2。项目已在 Rust 1.92 的 `x86_64-pc-windows-gnu` 工具链上编译通过。[Tauri 官方 Windows 环境说明](https://v2.tauri.app/start/prerequisites/)建议使用 MSVC 工具链以获得完整支持。

在项目根目录执行以下命令。桌面开发命令会自动启动 Vite，无需另开一个开发服务器。

```powershell
pnpm install
pnpm tauri dev
```

启动英雄联盟客户端并登录后，可在概览页查看连接状态。仅预览界面时可以使用 `pnpm dev`，普通浏览器没有 Tauri IPC 和原生窗口控制能力。

## 检查与构建

| 命令 | 用途 |
| --- | --- |
| `pnpm typecheck` | 检查 Vue 和 TypeScript 类型 |
| `pnpm lint:check` | 运行 ESLint，不自动修复 |
| `pnpm test` | 运行 Vitest 测试 |
| `pnpm check:contrast` | 运行 `scripts/contrast.mjs`，检查三套主题 WCAG 对比度 |
| `pnpm build` | 检查前端类型并构建到 dist/ |
| `cargo test --workspace` | 运行 Rust 工作区测试 |
| `cargo clippy --workspace --all-targets -- -D warnings` | 检查所有目标，警告视为错误 |
| `cargo fmt --all -- --check` | 检查 Rust 格式 |
| `pnpm tauri build` | 构建前端和桌面程序并打包 |

## 代码结构

- `src/` 包含 Vue 页面、Pinia 状态和图表组件。业务命令与事件统一经 `src/lib/ipc/` 访问，类型定义在 `src/types/ipc.ts`。
- `src-tauri/` 组装 Rust 服务，维护连接和快照，注册 IPC 命令，向前端推送状态变化。
- `crates/companion-*` 下的 11 个 Rust 包负责领域模型、进程发现、网络、游戏接口、自动化、分析、存储和资源同步等功能。

各包职责、事件载荷和主题对比度计算方法见[架构说明](docs/architecture.md)。

### 构建约束

为保持 Windows GNU 构建可用，`sysinfo` 固定在 0.38 系列，rustls 加密提供者仅使用 `ring`，不引入 `aws-lc-rs`。`src-tauri/Cargo.toml` 的 `[lib]` 保持 `crate-type = ["rlib"]`。

### 网络与本地文件

Rust 获取公网资源时优先使用系统代理，失败后直连重试。LCU 和 Live Client 请求始终走本机回环直连。页面头像由 WebView 直接从 CDN 加载。

以下路径可粘贴到 Windows 资源管理器地址栏。

| 用途 | 路径 |
| --- | --- |
| 应用数据，包含保存设置和英雄数据的 companion.sqlite | `%APPDATA%\com.lolcompanion.desktop` |
| 按天滚动的 companion.log 日志 | `%LOCALAPPDATA%\com.lolcompanion.desktop\logs` |
