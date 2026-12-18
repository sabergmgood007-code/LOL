//! WebSocket 事件的解析。
//!
//! LCU 推送的文本消息是一个 JSON 数组：`[操作码, "OnJsonApiEvent", 载荷]`。
//! 操作码 8 表示事件，载荷里带着资源路径、变化类型和新数据。
//! 除此之外还有纯数字心跳、订阅确认等消息，一律忽略。

use companion_model::GameflowPhase;
use serde_json::Value;

use crate::paths;

pub const ON_JSON_API_EVENT: &str = "OnJsonApiEvent";
/// 订阅全部 REST 资源的变化通知
pub const SUBSCRIBE_MESSAGE: &str = r#"[5, "OnJsonApiEvent"]"#;

/// 一条 LCU 事件：某个 REST 资源发生了变化。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LcuEvent {
    /// 资源路径，例如 `/lol-gameflow/v1/gameflow-phase`
    pub uri: String,
    /// `Create` / `Update` / `Delete`
    pub event_type: String,
    /// 变化后的数据；部分事件不带
    pub data: Option<Value>,
}

impl LcuEvent {
    pub fn champ_select_session(&self) -> Option<Option<companion_model::ChampSelectSession>> {
        if self.uri != paths::CHAMP_SELECT_SESSION {
            return None;
        }
        if self.event_type == "Delete" {
            return Some(None);
        }
        serde_json::from_value(self.data.clone()?).ok().map(Some)
    }
    /// 这是"游戏阶段变化"事件时，返回新阶段。
    pub fn gameflow_phase(&self) -> Option<GameflowPhase> {
        if self.uri != paths::GAMEFLOW_PHASE {
            return None;
        }
        Some(GameflowPhase::parse(self.data.as_ref()?.as_str()?))
    }

    /// 这是"对局确认"事件时，返回它的状态（`InProgress` / `Completed` …）。
    pub fn ready_check_state(&self) -> Option<&str> {
        if self.uri != paths::READY_CHECK {
            return None;
        }
        self.data.as_ref()?.get("state")?.as_str()
    }

    /// 这是"当前召唤师"事件时，返回召唤师数据。
    pub fn current_summoner(&self) -> Option<&Value> {
        if self.uri != paths::CURRENT_SUMMONER {
            return None;
        }
        self.data.as_ref().filter(|data| data.is_object())
    }
}

/// 解析一条 WebSocket 文本消息；不是事件消息时返回 `None`。
pub fn parse(text: &str) -> Option<LcuEvent> {
    let value: Value = serde_json::from_str(text).ok()?;
    let envelope = value.as_array()?;
    if envelope.get(1)?.as_str()? != ON_JSON_API_EVENT {
        return None;
    }
    let payload = envelope.get(2)?.as_object()?;
    Some(LcuEvent {
        uri: payload.get("uri")?.as_str()?.to_owned(),
        event_type: payload
            .get("eventType")
            .and_then(Value::as_str)
            .unwrap_or("Update")
            .to_owned(),
        data: payload.get("data").cloned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gameflow_phase_event() {
        let event = parse(
            r#"[8,"OnJsonApiEvent",{"uri":"/lol-gameflow/v1/gameflow-phase","eventType":"Update","data":"ChampSelect"}]"#,
        )
        .unwrap();
        assert_eq!(event.uri, paths::GAMEFLOW_PHASE);
        assert_eq!(event.event_type, "Update");
        assert_eq!(event.gameflow_phase(), Some(GameflowPhase::ChampSelect));
        assert_eq!(event.ready_check_state(), None);
    }

    #[test]
    fn parses_ready_check_and_summoner_events() {
        let ready = parse(
            r#"[8,"OnJsonApiEvent",{"uri":"/lol-matchmaking/v1/ready-check","eventType":"Update","data":{"state":"InProgress","playerResponse":"None"}}]"#,
        )
        .unwrap();
        assert_eq!(ready.ready_check_state(), Some("InProgress"));

        let summoner = parse(
            r#"[8,"OnJsonApiEvent",{"uri":"/lol-summoner/v1/current-summoner","eventType":"Update","data":{"puuid":"p1","displayName":"峡谷旅人","summonerLevel":187,"profileIconId":29}}]"#,
        )
        .unwrap();
        let data: companion_model::CurrentSummoner =
            serde_json::from_value(summoner.current_summoner().unwrap().clone()).unwrap();
        assert_eq!(data.display_name.as_deref(), Some("峡谷旅人"));
    }

    #[test]
    fn ignores_heartbeats_acks_and_garbage() {
        assert!(parse("5647").is_none());
        assert!(parse(r#"[6,"OnJsonApiEvent"]"#).is_none());
        assert!(parse(r#"[8,"SomethingElse",{"uri":"/x"}]"#).is_none());
        assert!(parse("not json").is_none());
        assert!(
            parse(r#"[8,"OnJsonApiEvent",{"eventType":"Update"}]"#).is_none(),
            "uri is required"
        );
    }

    #[test]
    fn subscribe_message_is_valid_json() {
        let value: Value = serde_json::from_str(SUBSCRIBE_MESSAGE).unwrap();
        assert_eq!(value[0], 5);
        assert_eq!(value[1], ON_JSON_API_EVENT);
    }
}
