use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunePageInput {
    pub name: String,
    pub primary_style_id: i32,
    pub sub_style_id: i32,
    /// 6 个符文 ID（主系4 + 副系2）+ 3 个属性碎片 ID（共 6..=9 个）
    pub selected_perk_ids: Vec<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedRunePage {
    pub id: i64,
    pub name: String,
    pub primary_style_id: i32,
    pub sub_style_id: i32,
    pub selected_perk_ids: Vec<i32>,
    pub replaced_page_id: Option<i64>,
}
