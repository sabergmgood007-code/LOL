//! 玩家黑名单 / 备注的共享结构。由用户手动维护，分析结果出来时叠加展示。

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerNote {
    pub puuid: String,
    /// 一句话标签，例如 `"代练"`、`"高手"`。
    pub tag: String,
    pub note: String,
    pub updated_at: i64,
}
