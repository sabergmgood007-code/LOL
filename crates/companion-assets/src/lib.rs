//! `companion-assets` —— 版本资产管理。
//!
//! 对应设计里的"版本资产流"：
//! `助手启动 → 比对本地 SQLite 与官方版本号 → 只在版本变化时下载并整表替换`。
//!
//! 当前数据源是 Data Dragon（Riot 官方静态数据；国服与国际服的英雄 id、alias 一致）。
//! 图片不落盘：前端直接从 CDN 加载，地址由 [`image_url`] 统一拼装。

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use companion_model::{AssetVersion, ChampionRecord, Error, Result, asset_kind};
use companion_storage::Storage;
use serde::{Deserialize, Serialize};

mod aram;
pub mod image_url;

/// Data Dragon 的接口根地址（版本列表）。
pub const DDRAGON_API: &str = "https://ddragon.leagueoflegends.com/api";
/// Data Dragon 的 CDN 根地址（带版本号的数据与图片）。
pub const DDRAGON_CDN: &str = "https://ddragon.leagueoflegends.com/cdn";
/// 国服图片 CDN；不需要版本号即可使用
pub const TENCENT_IMAGE_CDN: &str = "https://game.gtimg.cn/images/lol/act/img";
/// 静态数据语言版本：客户端是国服，所以用国服译名。
pub const LOCALE: &str = "zh_CN";

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

/// 一次同步的结果。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub kind: String,
    pub from_version: Option<String>,
    pub to_version: String,
    pub records: usize,
    /// `false` 表示本地已是最新，什么都没下载。
    pub updated: bool,
}

pub struct AssetManager {
    storage: Arc<Storage>,
    http: reqwest::Client,
    /// 主线路失败时使用的备用客户端（例如不经代理的直连）
    fallback: Option<reqwest::Client>,
    api_base: String,
    cdn_base: String,
}

impl AssetManager {
    pub fn new(storage: Arc<Storage>, http: reqwest::Client) -> Self {
        Self {
            storage,
            http,
            fallback: None,
            api_base: DDRAGON_API.to_owned(),
            cdn_base: DDRAGON_CDN.to_owned(),
        }
    }

    /// 指定备用线路。
    pub fn with_fallback(mut self, fallback: reqwest::Client) -> Self {
        self.fallback = Some(fallback);
        self
    }

    /// 换数据源（自建镜像、测试）。两个地址都不带末尾斜杠。
    pub fn with_sources(
        mut self,
        api_base: impl Into<String>,
        cdn_base: impl Into<String>,
    ) -> Self {
        self.api_base = api_base.into();
        self.cdn_base = cdn_base.into();
        self
    }

    pub fn versions(&self) -> Result<Vec<AssetVersion>> {
        self.storage.asset_versions()
    }

    /// 仅读取本地英雄表，首次同步前返回空列表。
    pub fn champions(&self) -> Result<Vec<ChampionRecord>> {
        self.storage.champions()
    }

    pub fn champion_version(&self) -> Result<Option<String>> {
        self.storage.asset_version(asset_kind::CHAMPION)
    }

    /// 官方当前的最新版本号，例如 `"15.24.1"`。
    pub async fn latest_version(&self) -> Result<String> {
        let url = format!("{}/versions.json", self.api_base);
        let body = self.get_text(&url).await?;
        let versions: Vec<String> = serde_json::from_str(&body)
            .map_err(|e| Error::Asset(format!("解析 {url} 失败：{e}")))?;
        versions
            .into_iter()
            .next()
            .ok_or_else(|| Error::Asset("versions.json 为空".into()))
    }

    /// 同步英雄静态表。本地版本已是最新时直接返回，不产生任何下载。
    pub async fn sync_champions(&self) -> Result<SyncReport> {
        let to_version = self.latest_version().await?;
        let from_version = self.champion_version()?;
        let records_now = self.storage.champions()?.len();
        if from_version.as_deref() == Some(to_version.as_str()) {
            return Ok(SyncReport {
                kind: asset_kind::CHAMPION.into(),
                from_version,
                to_version,
                records: records_now,
                updated: false,
            });
        }

        let url = format!("{}/{to_version}/data/{LOCALE}/champion.json", self.cdn_base);
        let records = parse_champions(&self.get_text(&url).await?)?;
        let count = records.len();
        self.storage.replace_champions(&to_version, &records)?;

        tracing::info!(version = %to_version, champions = count, "champion table updated");
        Ok(SyncReport {
            kind: asset_kind::CHAMPION.into(),
            from_version,
            to_version,
            records: count,
            updated: true,
        })
    }

    /// 先走主线路；失败且有备用线路时再试一次。
    async fn get_text(&self, url: &str) -> Result<String> {
        match Self::fetch(&self.http, url).await {
            Ok(body) => Ok(body),
            Err(primary) => match &self.fallback {
                Some(fallback) => {
                    tracing::warn!(error = %primary, "primary route failed, retrying on the fallback route");
                    Self::fetch(fallback, url).await.map_err(|secondary| {
                        Error::Asset(format!(
                            "主线路与备用线路都失败了。主线路：{primary}；备用线路：{secondary}"
                        ))
                    })
                }
                None => Err(primary),
            },
        }
    }

    async fn fetch(http: &reqwest::Client, url: &str) -> Result<String> {
        let response = http
            .get(url)
            .header(reqwest::header::USER_AGENT, "LoL-Companion/1.0")
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            .map_err(|e| Error::Asset(format!("请求 {url} 失败：{e}")))?;
        let status = response.status();
        if !status.is_success() {
            return Err(Error::Asset(format!(
                "请求 {url} 返回 HTTP {}",
                status.as_u16()
            )));
        }
        response
            .text()
            .await
            .map_err(|e| Error::Asset(format!("读取 {url} 响应失败：{e}")))
    }
}

/// 解析 Data Dragon 的 `champion.json`，按英雄 id 升序返回。
pub fn parse_champions(json: &str) -> Result<Vec<ChampionRecord>> {
    #[derive(Deserialize)]
    struct ChampionList {
        #[serde(default)]
        data: HashMap<String, ChampionEntry>,
    }

    #[derive(Deserialize)]
    struct ChampionEntry {
        key: String,
        id: String,
        name: String,
    }

    let list: ChampionList = serde_json::from_str(json)?;
    let mut records = Vec::with_capacity(list.data.len());
    for entry in list.data.into_values() {
        let id = entry
            .key
            .trim()
            .parse::<i64>()
            .map_err(|e| Error::Asset(format!("英雄 `{}` 的 key 不是数字：{e}", entry.id)))?;
        records.push(ChampionRecord {
            id,
            alias: entry.id,
            name: entry.name,
        });
    }
    records.sort_by_key(|r| r.id);
    Ok(records)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "type": "champion",
        "format": "standAloneComplex",
        "version": "15.24.1",
        "data": {
            "LeeSin": { "version": "15.24.1", "id": "LeeSin", "key": "64", "name": "盲僧", "title": "盲僧", "blurb": "..." },
            "Ahri": { "version": "15.24.1", "id": "Ahri", "key": "103", "name": "阿狸", "title": "九尾妖狐", "blurb": "..." }
        }
    }"#;

    #[test]
    fn champions_reads_local_storage_without_sync() {
        let storage = Arc::new(Storage::open_in_memory().unwrap());
        let manager = AssetManager::new(storage.clone(), companion_http::public_client().unwrap());
        assert!(manager.champions().unwrap().is_empty());
        let records = parse_champions(SAMPLE).unwrap();
        storage.replace_champions("15.24.1", &records).unwrap();
        assert_eq!(manager.champions().unwrap(), records);
    }

    #[test]
    fn parses_champion_json_sorted_by_id() {
        let records = parse_champions(SAMPLE).unwrap();
        assert_eq!(records.len(), 2);
        assert_eq!(
            records[0],
            ChampionRecord {
                id: 64,
                alias: "LeeSin".into(),
                name: "盲僧".into()
            }
        );
        assert_eq!(records[1].alias, "Ahri");
    }

    #[test]
    fn non_numeric_key_is_a_clear_error() {
        let err =
            parse_champions(r#"{"data":{"X":{"key":"abc","id":"X","name":"x"}}}"#).unwrap_err();
        assert_eq!(err.code(), "ASSET_ERROR");
    }

    #[test]
    fn image_urls_use_alias_and_version() {
        assert_eq!(
            image_url::champion_square("Ahri", "15.24.1"),
            "https://ddragon.leagueoflegends.com/cdn/15.24.1/img/champion/Ahri.png"
        );
        assert_eq!(
            image_url::profile_icon(29, "15.24.1"),
            "https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/29.png"
        );
        assert_eq!(
            image_url::tencent_champion_square("Ahri"),
            "https://game.gtimg.cn/images/lol/act/img/champion/Ahri.png"
        );
        assert_eq!(
            image_url::tencent_profile_icon(29),
            "https://game.gtimg.cn/images/lol/act/img/profileicon/29.png"
        );
    }

    /// 需要联网访问 Data Dragon，平时不跑：`cargo test -p companion-assets -- --ignored`
    #[tokio::test]
    #[ignore = "需要访问 Data Dragon"]
    async fn syncs_champions_from_real_ddragon() {
        let storage = Arc::new(Storage::open_in_memory().unwrap());
        // 与应用里的装配方式一致：系统代理为主线路，直连为备用线路
        let manager = AssetManager::new(storage.clone(), companion_http::public_client().unwrap())
            .with_fallback(companion_http::public_direct_client().unwrap());

        let first = manager.sync_champions().await.unwrap();
        println!(
            "synced {} champions to version {}",
            first.records, first.to_version
        );
        assert!(first.updated);
        assert!(first.records > 150, "only {} champions", first.records);
        assert_eq!(storage.champions().unwrap().len(), first.records);

        // 第二次：版本未变，不重复下载
        let second = manager.sync_champions().await.unwrap();
        assert!(!second.updated);
        assert_eq!(second.records, first.records);
    }
}
