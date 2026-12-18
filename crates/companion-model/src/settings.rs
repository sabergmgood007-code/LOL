//! 应用配置。持久化在 SQLite 的 `settings` 表里（整份 JSON 存一个键），
//! 由 Rust 侧统一读写，前端通过 IPC 取舍，不各自落盘。

use serde::{Deserialize, Serialize};

/// 设置在 `settings` 表里的键名。
pub const SETTINGS_KEY: &str = "app.settings";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub automation: AutomationSettings,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AutomationSettings {
    /// 匹配成功后自动接受对局。默认关闭：这是会替玩家做决定的操作，必须由用户显式打开。
    pub auto_accept: bool,
    /// 选人阶段自动预选 / 秒锁。
    pub auto_pick: AutoPickSettings,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AutoPickSettings {
    pub enabled: bool,
    /// 想玩的英雄，按优先级排列。
    pub champion_ids: Vec<i64>,
    /// 轮到自己后等待多少毫秒再锁定，留出反悔的时间。
    pub lock_delay_ms: u64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_keep_every_automation_off() {
        let settings = AppSettings::default();
        assert!(!settings.automation.auto_accept);
        assert!(!settings.automation.auto_pick.enabled);
    }

    #[test]
    fn settings_written_by_an_older_version_still_load() {
        // 只认识已知字段：缺失的字段取默认值，未知字段忽略（向前兼容）。
        let settings: AppSettings = serde_json::from_str(
            r#"{"automation":{"autoAccept":true,"somethingNew":1},"theme":"sakura"}"#,
        )
        .unwrap();
        assert!(settings.automation.auto_accept);
        assert_eq!(settings.automation.auto_pick, AutoPickSettings::default());
    }

    #[test]
    fn settings_round_trip_in_camel_case() {
        let settings = AppSettings {
            automation: AutomationSettings {
                auto_accept: true,
                auto_pick: AutoPickSettings {
                    enabled: false,
                    champion_ids: vec![103, 64],
                    lock_delay_ms: 500,
                },
            },
        };
        let json = serde_json::to_string(&settings).unwrap();
        assert!(json.contains("\"autoAccept\":true"));
        assert!(json.contains("\"championIds\":[103,64]"));
        assert_eq!(
            serde_json::from_str::<AppSettings>(&json).unwrap(),
            settings
        );
    }
}
