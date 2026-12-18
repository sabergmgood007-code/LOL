//! 应用配置。持久化在 SQLite 的 `settings` 表里（整份 JSON 存一个键），
//! 由 Rust 侧统一读写，前端通过 IPC 取舍，不各自落盘。

use serde::{Deserialize, Serialize};

/// 设置在 `settings` 表里的键名。
pub const SETTINGS_KEY: &str = "app.settings";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub automation: AutomationSettings,
    #[serde(default)]
    pub mascot: MascotSettings,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MascotSettings {
    pub avatar_id: String,
    pub interaction_frequency: String,
    pub ui_opacity: u8,
}

impl Default for MascotSettings {
    fn default() -> Self {
        Self {
            avatar_id: "default".into(),
            interaction_frequency: "normal".into(),
            ui_opacity: 100,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AutomationSettings {
    /// 匹配成功后自动接受对局。默认关闭：这是会替玩家做决定的操作，必须由用户显式打开。
    pub auto_accept: bool,
    /// 选人阶段自动预选 / 秒锁。
    pub auto_ban: AutoBanSettings,
    pub aram_bench: AramBenchSettings,
    pub post_game: PostGameSettings,
    pub auto_pick: AutoPickSettings,
    pub auto_runes: bool,
    pub jungle_timer: bool,
    pub auto_send_flash_time: bool,
    pub voice_broadcast: bool,
    pub live_assistant: bool,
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

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct PostGameSettings {
    pub auto_honor: bool,
    pub auto_play_again: bool,
    pub auto_requeue: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AutoBanSettings {
    pub enabled: bool,
    pub champion_ids: Vec<i64>,
    pub ban_delay_ms: u64,
}
impl Default for AutoBanSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            champion_ids: vec![],
            ban_delay_ms: 1000,
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AramBenchSettings {
    pub enabled: bool,
    pub wishlist_champion_ids: Vec<i64>,
    pub grab_delay_ms: u64,
}
impl Default for AramBenchSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            wishlist_champion_ids: vec![],
            grab_delay_ms: 300,
        }
    }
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
    fn legacy_settings_default_new_switches_and_mascot() {
        let settings: AppSettings =
            serde_json::from_str(r#"{"automation":{"autoAccept":true}}"#).unwrap();
        assert!(settings.automation.auto_accept);
        assert!(!settings.automation.auto_ban.enabled && !settings.automation.aram_bench.enabled);
        assert_eq!(settings.automation.post_game, PostGameSettings::default());
        assert!(!settings.automation.auto_runes);
        assert!(!settings.automation.jungle_timer);
        assert!(!settings.automation.auto_send_flash_time);
        assert!(!settings.automation.voice_broadcast);
        assert!(!settings.automation.live_assistant);
        assert_eq!(settings.mascot.avatar_id, "default");
        assert_eq!(settings.mascot.interaction_frequency, "normal");
        assert_eq!(settings.mascot.ui_opacity, 100);
    }

    #[test]
    fn partial_mascot_keeps_defaults_for_missing_fields() {
        let settings: AppSettings =
            serde_json::from_str(r#"{"mascot":{"avatarId":"ahri"}}"#).unwrap();
        assert_eq!(settings.mascot.avatar_id, "ahri");
        assert_eq!(settings.mascot.interaction_frequency, "normal");
        assert_eq!(settings.mascot.ui_opacity, 100);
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
                auto_runes: true,
                jungle_timer: true,
                auto_send_flash_time: true,
                voice_broadcast: true,
                live_assistant: true,
                ..Default::default()
            },
            mascot: MascotSettings {
                avatar_id: "ahri".into(),
                interaction_frequency: "high".into(),
                ui_opacity: 85,
            },
        };
        let json = serde_json::json!({
            "automation": {
                "autoAccept": true,
                "autoPick": {"enabled": false, "championIds": [103, 64], "lockDelayMs": 500},
                "autoBan":{"enabled":false,"championIds":[],"banDelayMs":1000},
        "aramBench":{"enabled":false,"wishlistChampionIds":[],"grabDelayMs":300},
        "postGame":{"autoHonor":false,"autoPlayAgain":false,"autoRequeue":false},
        "autoRunes": true,
                "jungleTimer": true,
                "autoSendFlashTime": true,
                "voiceBroadcast": true,
                "liveAssistant": true
            },
            "mascot": {"avatarId": "ahri", "interactionFrequency": "high", "uiOpacity": 85}
        });
        assert_eq!(serde_json::to_value(&settings).unwrap(), json);
        assert_eq!(
            serde_json::from_value::<AppSettings>(json).unwrap(),
            settings
        );
    }
}
