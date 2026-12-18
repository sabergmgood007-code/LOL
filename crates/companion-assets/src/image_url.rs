//! 图片地址拼装。图片不经过后端下载，前端直接用这些地址加载。
//!
//! 两套 CDN 二选一：国服用腾讯的（无需知道版本号），国际服用 Data Dragon（按版本号缓存）。

use super::{DDRAGON_CDN, TENCENT_IMAGE_CDN};

/// 国际服英雄头像。
pub fn champion_square(champion_alias: &str, version: &str) -> String {
    format!("{DDRAGON_CDN}/{version}/img/champion/{champion_alias}.png")
}

/// 国际服召唤师头像。
pub fn profile_icon(icon_id: u64, version: &str) -> String {
    format!("{DDRAGON_CDN}/{version}/img/profileicon/{icon_id}.png")
}

/// 国服英雄头像。
pub fn tencent_champion_square(champion_alias: &str) -> String {
    format!("{TENCENT_IMAGE_CDN}/champion/{champion_alias}.png")
}

/// 国服召唤师头像。
pub fn tencent_profile_icon(icon_id: u64) -> String {
    format!("{TENCENT_IMAGE_CDN}/profileicon/{icon_id}.png")
}
