//! 资源版本记录的共享结构。

use serde::{Deserialize, Serialize};

/// 一类静态资源的本地版本记录，用于判断是否需要增量更新。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetVersion {
    /// `champion` / `item` / `rune` / `spell`，见 [`asset_kind`]。
    pub kind: String,
    pub version: String,
    pub updated_at: i64,
}

/// 资源种类常量。
pub mod asset_kind {
    pub const CHAMPION: &str = "champion";
    pub const ITEM: &str = "item";
    pub const RUNE: &str = "rune";
    pub const SPELL: &str = "spell";
}
