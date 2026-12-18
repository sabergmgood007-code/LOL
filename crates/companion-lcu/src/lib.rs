//! `companion-lcu` —— LCU（League Client Update API）适配器。
//!
//! LCU 是英雄联盟客户端进程（`LeagueClientUx`）在本机开放的接口：
//!
//! * REST：`https://127.0.0.1:{port}{path}`，Basic 鉴权，用户名固定为 `riot`、密码是 token
//! * WebSocket：`wss://127.0.0.1:{port}/`，带同一个鉴权头；发送 `[5, "OnJsonApiEvent"]` 订阅后，
//!   任何 REST 资源发生变化都会推送一条 `[8, "OnJsonApiEvent", { uri, eventType, data }]`
//!
//! 端口和 token 每次启动客户端都会变，由 `companion-watcher` 发现后交给这里。
//! 本 crate 只负责"发请求、收事件"，不负责重连 —— 重连策略集中在 supervisor 里。

pub mod events;
pub mod gameflow;
mod history;
mod perks;
pub mod ws;

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use base64::Engine;
use companion_automation::LcuActions;
use companion_model::{
    ChampSelectSession, ConnParams, CurrentSummoner, Error, GameflowPhase, MatchDetail,
    MatchSummary, RankedStats, Result,
};
use reqwest::{Client, Method, header};
use serde::{Serialize, de::DeserializeOwned};
use tokio::sync::watch;

/// 单次 REST 请求的超时。LCU 是本机服务，超过这个时间基本意味着客户端已经卡死或正在退出。
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
/// 错误信息里最多保留多少个字符的响应体
const MAX_ERROR_BODY_CHARS: usize = 200;

/// 本程序用到的 LCU 接口路径。WebSocket 事件的 `uri` 也用这些值匹配。
pub mod paths {
    pub const GAMEFLOW_PHASE: &str = "/lol-gameflow/v1/gameflow-phase";
    pub const CURRENT_SUMMONER: &str = "/lol-summoner/v1/current-summoner";
    pub const CURRENT_RANKED_STATS: &str = "/lol-ranked/v1/current-ranked-stats";
    pub const MATCH_HISTORY: &str = "/lol-match-history/v1/products/lol/current-summoner/matches";
    pub const MATCH_DETAIL: &str = "/lol-match-history/v1/games";
    pub const MATCHES_BY_PUUID: &str = "/lol-match-history/v1/products/lol";
    pub const SUMMONER_BY_PUUID: &str = "/lol-summoner/v2/summoners/puuid";
    pub const ALIAS: &str = "/lol-summoner/v1/alias/lookup";
    pub const SUMMONERS: &str = "/lol-summoner/v1/summoners";
    pub const RANKED_BY_PUUID: &str = "/lol-ranked/v1/ranked-stats";
    pub const CHAMP_SELECT_SESSION: &str = "/lol-champ-select/v1/session";
    pub const READY_CHECK: &str = "/lol-matchmaking/v1/ready-check";
    pub const READY_CHECK_ACCEPT: &str = "/lol-matchmaking/v1/ready-check/accept";
}

/// LCU 的 Basic 鉴权头：用户名固定为 `riot`，密码是 token。
fn basic_auth_header(token: &str) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(format!("riot:{token}"));
    format!("Basic {encoded}")
}

/// 一次 LCU 连接（REST 部分）。
#[derive(Clone)]
pub struct LcuClient {
    http: Client,
    base_url: String,
    auth_header: String,
}

fn checked_puuid(value: &str) -> Result<&str> {
    let id = value.trim();
    if id.is_empty()
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    {
        return Err(Error::Parse("无效的 PUUID".into()));
    }
    Ok(id)
}

#[derive(Debug, PartialEq)]
enum Lookup<'a> {
    Puuid(&'a str),
    Alias {
        path: String,
        name: &'a str,
        tag: &'a str,
    },
    Name(String),
}

fn lookup_route(query: &str) -> Result<Lookup<'_>> {
    let query = query.trim();
    if query.is_empty() {
        return Err(Error::Parse("召唤师名称不能为空".into()));
    }
    // 仅提取编码后的查询串，实际请求始终使用当前 LCU 的回环地址。
    let encoded = |params: &[(&str, &str)]| {
        let url = reqwest::Url::parse_with_params("https://127.0.0.1/", params)
            .expect("fixed loopback URL");
        url.query().unwrap_or_default().to_owned()
    };
    if let Some((name, tag)) = query.rsplit_once('#') {
        let (name, tag) = (name.trim(), tag.trim());
        if name.is_empty() || tag.is_empty() {
            return Err(Error::Parse("请输入完整的游戏名#标签".into()));
        }
        let params = encoded(&[("gameName", name), ("tagLine", tag)]);
        return Ok(Lookup::Alias {
            path: format!("{}?{params}", paths::ALIAS),
            name,
            tag,
        });
    }
    if query.len() == 36
        && query.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Ok(Lookup::Puuid(query));
    }
    Ok(Lookup::Name(format!(
        "{}?{}",
        paths::SUMMONERS,
        encoded(&[("name", query)])
    )))
}

impl LcuClient {
    pub async fn summoner_by_puuid(&self, puuid: &str) -> Result<CurrentSummoner> {
        self.get_json(&format!(
            "{}/{}",
            paths::SUMMONER_BY_PUUID,
            checked_puuid(puuid)?
        ))
        .await
    }

    pub async fn lookup_summoner(&self, query: &str) -> Result<CurrentSummoner> {
        match lookup_route(query)? {
            Lookup::Puuid(id) => self.summoner_by_puuid(id).await,
            Lookup::Name(path) => self.get_json(&path).await,
            Lookup::Alias { path, name, tag } => {
                #[derive(serde::Deserialize)]
                struct Alias {
                    puuid: String,
                }
                let alias: Alias = self.get_json(&path).await?;
                let id = checked_puuid(&alias.puuid)?;
                match self.summoner_by_puuid(id).await {
                    Ok(profile) => Ok(profile),
                    Err(_) => {
                        tracing::warn!("summoner profile unavailable, using verified alias");
                        Ok(CurrentSummoner {
                            puuid: Some(id.into()),
                            game_name: Some(name.into()),
                            tag_line: Some(tag.into()),
                            ..Default::default()
                        })
                    }
                }
            }
        }
    }

    pub async fn ranked_stats_by_puuid(&self, puuid: &str) -> Result<RankedStats> {
        self.get_json(&format!(
            "{}/{}",
            paths::RANKED_BY_PUUID,
            checked_puuid(puuid)?
        ))
        .await
    }

    pub async fn matches_by_puuid(
        &self,
        puuid: &str,
        beg_index: u32,
        end_index: u32,
    ) -> Result<Vec<MatchSummary>> {
        let path = format!(
            "{}/{}/matches?begIndex={beg_index}&endIndex={end_index}",
            paths::MATCHES_BY_PUUID,
            checked_puuid(puuid)?
        );
        Ok(self.get_json::<history::History>(&path).await?.summaries())
    }

    pub async fn match_detail(&self, game_id: i64) -> Result<MatchDetail> {
        let path = format!("{}/{game_id}", paths::MATCH_DETAIL);
        Ok(self.get_json::<history::Game>(&path).await?.detail())
    }
    pub fn new(params: &ConnParams, http: Client) -> Self {
        Self {
            http,
            base_url: params.base_url(),
            auth_header: basic_auth_header(params.token.expose()),
        }
    }

    /// WebSocket 握手要带同一个鉴权头
    pub fn auth_header(&self) -> &str {
        &self.auth_header
    }

    // —— 类型化的常用接口 ——

    /// 当前游戏阶段，例如 `"ChampSelect"`
    pub async fn gameflow_phase(&self) -> Result<GameflowPhase> {
        self.get_json(paths::GAMEFLOW_PHASE).await
    }

    /// 当前登录的召唤师
    pub async fn current_summoner(&self) -> Result<CurrentSummoner> {
        self.get_json(paths::CURRENT_SUMMONER).await
    }

    /// 当前召唤师的段位
    pub async fn current_ranked_stats(&self) -> Result<RankedStats> {
        self.get_json(paths::CURRENT_RANKED_STATS)
            .await
            .inspect_err(|error| tracing::warn!(%error, "failed to load ranked stats"))
    }

    pub async fn current_summoner_matches(
        &self,
        beg_index: u32,
        end_index: u32,
    ) -> Result<Vec<MatchSummary>> {
        let path = format!(
            "{}?begIndex={beg_index}&endIndex={end_index}",
            paths::MATCH_HISTORY
        );
        Ok(self.get_json::<history::History>(&path).await?.summaries())
    }

    /// 选人会话。不在选人阶段时接口返回 404。
    pub async fn champ_select_session(&self) -> Result<ChampSelectSession> {
        self.get_json(paths::CHAMP_SELECT_SESSION).await
    }

    /// 接受已弹出的对局确认。接口幂等，重复调用没有副作用。
    pub async fn accept_ready_check(&self) -> Result<()> {
        self.send(Method::POST, paths::READY_CHECK_ACCEPT, None)
            .await
            .map(|_| ())
    }

    // —— 通用请求 ——

    pub async fn get_json<T: DeserializeOwned>(&self, path: &str) -> Result<T> {
        let body = self.send(Method::GET, path, None).await?;
        serde_json::from_str(&body).map_err(|e| Error::Parse(format!("{path}: {e}")))
    }

    pub async fn put_json<B: Serialize + ?Sized>(&self, path: &str, body: &B) -> Result<()> {
        self.send_with_json(Method::PUT, path, body)
            .await
            .map(|_| ())
    }

    pub async fn post_json<B: Serialize + ?Sized>(&self, path: &str, body: &B) -> Result<()> {
        self.send_with_json(Method::POST, path, body)
            .await
            .map(|_| ())
    }

    pub async fn delete(&self, path: &str) -> Result<()> {
        self.send(Method::DELETE, path, None).await.map(|_| ())
    }

    async fn send_with_json<B: Serialize + ?Sized>(
        &self,
        method: Method,
        path: &str,
        body: &B,
    ) -> Result<String> {
        let bytes = serde_json::to_vec(body)?;
        self.send(method, path, Some(bytes)).await
    }

    /// 发请求并以字符串返回响应体。
    ///
    /// 连接层面的失败（拒连、超时）归为 [`Error::ConnectionLost`]， supervisor 据此重连；
    /// 其余失败保留状态码和截断后的响应体，方便排查。
    async fn send(&self, method: Method, path: &str, body: Option<Vec<u8>>) -> Result<String> {
        let url = format!("{}{path}", self.base_url);
        let mut request = self
            .http
            .request(method, &url)
            .header(header::AUTHORIZATION, &self.auth_header)
            .timeout(REQUEST_TIMEOUT);
        if let Some(bytes) = body {
            request = request
                .header(header::CONTENT_TYPE, "application/json")
                .body(bytes);
        }

        let response = request.send().await.map_err(|e| {
            if e.is_connect() || e.is_request() {
                Error::ConnectionLost(format!("无法连接到客户端接口 {path}：{e}"))
            } else {
                Error::LcuRequest(format!("{path}: {e}"))
            }
        })?;

        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(Error::LcuStatus {
                status: status.as_u16(),
                body: truncate(&text, MAX_ERROR_BODY_CHARS),
            });
        }
        Ok(text)
    }
}

/// 自动化引擎看到的 LCU：连接可能随时建立或断开，所以经由 `watch` 通道取"当前那一个"。
pub struct SharedLcu(watch::Receiver<Option<Arc<LcuClient>>>);

impl SharedLcu {
    pub fn new(current: watch::Receiver<Option<Arc<LcuClient>>>) -> Self {
        Self(current)
    }

    fn client(&self) -> Result<Arc<LcuClient>> {
        self.0.borrow().clone().ok_or(Error::ClientNotConnected)
    }
}

#[async_trait]
impl LcuActions for SharedLcu {
    async fn accept_ready_check(&self) -> Result<()> {
        self.client()?.accept_ready_check().await
    }

    async fn champ_select_session(&self) -> Result<ChampSelectSession> {
        self.client()?.champ_select_session().await
    }

    async fn pick_champion(&self, champion_id: i64) -> Result<()> {
        self.client()?.pick_champion(champion_id).await
    }
    async fn complete_champ_select_action(
        &self,
        action_id: i64,
        champion_id: i64,
        completed: bool,
    ) -> Result<()> {
        self.client()?
            .complete_champ_select_action(action_id, champion_id, completed)
            .await
    }
    async fn swap_bench_champion(&self, champion_id: i64) -> Result<()> {
        self.client()?.swap_bench_champion(champion_id).await
    }
    async fn honor_first_eligible(&self) -> Result<bool> {
        self.client()?.honor_first_eligible().await
    }
    async fn play_again(&self) -> Result<()> {
        self.client()?.play_again().await
    }
    async fn start_matchmaking(&self) -> Result<()> {
        self.client()?.start_matchmaking().await
    }
}

#[async_trait]
impl LcuActions for LcuClient {
    async fn accept_ready_check(&self) -> Result<()> {
        LcuClient::accept_ready_check(self).await
    }

    async fn champ_select_session(&self) -> Result<ChampSelectSession> {
        LcuClient::champ_select_session(self).await
    }

    async fn pick_champion(&self, champion_id: i64) -> Result<()> {
        let session = self.champ_select_session().await?;
        let action = session
            .active_action("pick")
            .ok_or_else(|| Error::LcuRequest("尚未轮到本人选人".into()))?;
        self.complete_champ_select_action(action.id, champion_id, true)
            .await
    }
    async fn complete_champ_select_action(
        &self,
        action_id: i64,
        champion_id: i64,
        completed: bool,
    ) -> Result<()> {
        self.send_with_json(
            Method::PATCH,
            &format!("{}/actions/{action_id}", paths::CHAMP_SELECT_SESSION),
            &serde_json::json!({"championId":champion_id,"completed":completed}),
        )
        .await
        .map(|_| ())
    }
    async fn swap_bench_champion(&self, champion_id: i64) -> Result<()> {
        if champion_id <= 0 {
            return Err(Error::Parse("无效英雄 ID".into()));
        }
        self.send(
            Method::POST,
            &format!("{}/bench/swap/{champion_id}", paths::CHAMP_SELECT_SESSION),
            None,
        )
        .await
        .map(|_| ())
    }
    async fn honor_first_eligible(&self) -> Result<bool> {
        let ballot: serde_json::Value = self.get_json("/lol-honor-v2/v1/ballot").await?;
        let Some(body) = honor_payload(&ballot) else {
            return Ok(false);
        };
        self.post_json("/lol-honor-v2/v1/honor-player", &body)
            .await?;
        Ok(true)
    }
    async fn play_again(&self) -> Result<()> {
        self.send(Method::POST, "/lol-lobby/v2/play-again", None)
            .await
            .map(|_| ())
    }
    async fn start_matchmaking(&self) -> Result<()> {
        self.send(Method::POST, "/lol-lobby/v2/matchmaking/search", None)
            .await
            .map(|_| ())
    }
}
fn honor_payload(ballot: &serde_json::Value) -> Option<serde_json::Value> {
    let game = ballot.get("gameId").filter(|v| !v.is_null())?;
    for key in ["eligibleAllies", "eligiblePlayers"] {
        for player in ballot[key].as_array().into_iter().flatten() {
            if player["isAlly"] == false
                || player["isEligible"] == false
                || player["isEnemy"] == true
            {
                continue;
            }
            let mut body = serde_json::json!({"gameId":game,"honorCategory":"HEART"});
            if let Some(id) = player["summonerId"].as_u64().filter(|n| *n > 0) {
                body["summonerId"] = id.into();
            }
            if let Some(id) = player["puuid"].as_str().filter(|s| !s.is_empty()) {
                body["puuid"] = id.into();
            }
            if body.get("summonerId").is_some() || body.get("puuid").is_some() {
                return Some(body);
            }
        }
    }
    None
}

fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_owned();
    }
    let mut cut: String = text.chars().take(max_chars).collect();
    cut.push('…');
    cut
}

#[cfg(test)]
mod tests {
    #[test]
    fn honor_skips_enemies_and_supports_both_ids() {
        use serde_json::json;
        assert_eq!(
            super::honor_payload(&json!({"gameId":9,"eligibleAllies":[]})),
            None
        );
        let ballot = json!({"gameId":9,"eligiblePlayers":[{"isEnemy":true,"summonerId":1},{"summonerId":2}]});
        assert_eq!(
            super::honor_payload(&ballot),
            Some(json!({"gameId":9,"honorCategory":"HEART","summonerId":2}))
        );
        let ballot = json!({"gameId":9,"eligibleAllies":[{"puuid":"ally"}]});
        assert_eq!(super::honor_payload(&ballot).unwrap()["puuid"], "ally");
    }
    use super::*;

    #[test]
    fn lookup_routes_encode_names_and_reject_unsafe_paths() {
        let uuid = "12345678-1234-1234-1234-123456789abc";
        assert_eq!(lookup_route(uuid).unwrap(), Lookup::Puuid(uuid));
        let Lookup::Alias { path, .. } = lookup_route(" 阿 &+#狸 # 国/服? ").unwrap() else {
            panic!()
        };
        assert_eq!(
            path,
            "/lol-summoner/v1/alias/lookup?gameName=%E9%98%BF+%26%2B%23%E7%8B%B8&tagLine=%E5%9B%BD%2F%E6%9C%8D%3F"
        );
        assert_eq!(
            lookup_route(" A&B ").unwrap(),
            Lookup::Name("/lol-summoner/v1/summoners?name=A%26B".into())
        );
        for invalid in [" ", "#abc", "abc#"] {
            assert!(lookup_route(invalid).is_err());
        }
        for invalid in ["", "..", "a/b", "a?b", "a#b", "%2f"] {
            assert!(checked_puuid(invalid).is_err());
        }
    }

    #[test]
    fn error_body_is_truncated_by_characters_not_bytes() {
        let long = "峡谷".repeat(300);
        let cut = truncate(&long, 200);
        assert_eq!(cut.chars().count(), 201);
        assert!(cut.ends_with('…'));
        assert_eq!(truncate("short", 200), "short");
    }

    #[test]
    fn basic_auth_header_is_riot_colon_token() {
        let params = ConnParams::new(1, 51515, "AbC123");
        let header = basic_auth_header(params.token.expose());
        let encoded = header.strip_prefix("Basic ").unwrap();
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .unwrap();
        assert_eq!(decoded, b"riot:AbC123");
        assert_eq!(params.base_url(), "https://127.0.0.1:51515");
        // Debug 输出不能带出 token
        let debug = format!("{params:?}");
        assert!(!debug.contains("AbC123"));
    }
}
