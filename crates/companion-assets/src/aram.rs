use super::{AssetManager, SyncReport};
use companion_model::{Error, Result, aram::*, now_ms};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

const OP: &str = "https://lol-api-champion.op.gg/api/global/champions";
const DRAGON: &str = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global";
const TTL: i64 = 6 * 3600 * 1000;

impl AssetManager {
    pub fn list_augments(&self, aram_only: bool) -> Result<Vec<AugmentRecord>> {
        self.storage.list_augments(aram_only)
    }

    pub async fn sync_augments(&self) -> Result<SyncReport> {
        let from_version = self.storage.asset_version("augment")?;
        let body = self
            .get_text(&format!("{DRAGON}/zh_cn/v1/cherry-augments.json"))
            .await?;
        let records = dictionary(&body)?;
        self.storage.replace_augments(&records)?;
        Ok(SyncReport {
            kind: "augment".into(),
            from_version,
            to_version: "latest".into(),
            records: records.len(),
            updated: true,
        })
    }

    async fn cached<T: DeserializeOwned + Serialize>(
        &self,
        key: &str,
        force: bool,
        fetch: impl Future<Output = Result<T>>,
    ) -> Result<T> {
        let mut cached = self.storage.get_meta_cache(key)?.and_then(|(body, time)| {
            serde_json::from_str::<T>(&body)
                .ok()
                .map(|value| (value, time))
        });
        if !force
            && let Some((_, time)) = cached.as_ref()
            && (0..TTL).contains(&(now_ms().saturating_sub(*time)))
            && let Some((value, _)) = cached.take()
        {
            return Ok(value);
        }
        match fetch.await {
            Ok(value) => {
                self.storage
                    .set_meta_cache(key, &serde_json::to_string(&value)?)?;
                Ok(value)
            }
            Err(err) => {
                tracing::warn!(%key,%err,"refresh failed");
                cached.map(|(v, _)| v).ok_or(err)
            }
        }
    }

    pub async fn aram_tier_list(&self, force_refresh: bool) -> Result<AramTierList> {
        self.cached("aram.tier_list", force_refresh, async {
            tier_list(&self.get_text(&format!("{OP}/aram")).await?)
        })
        .await
    }

    pub async fn aram_champion_build(
        &self,
        champion_id: i64,
        force_refresh: bool,
    ) -> Result<AramChampionBuild> {
        if champion_id <= 0 {
            return Err(Error::Asset("无效英雄 ID".into()));
        }
        self.cached(&format!("aram.build.{champion_id}"), force_refresh, async {
            let aram = format!("{OP}/aram/{champion_id}/none");
            let arena = format!("{OP}/arena/{champion_id}");
            let (main, reference, records) =
                tokio::join!(self.get_text(&aram), self.get_text(&arena), async {
                    let records = self.list_augments(false)?;
                    if records.is_empty() {
                        self.sync_augments().await?;
                        self.list_augments(false)
                    } else {
                        Ok(records)
                    }
                });
            let mut result = build(champion_id, &main?)?;
            if let (Ok(body), Ok(records)) = (reference, records)
                && let Ok(groups) = augment_groups(&body, &records)
                && groups != AramAugmentGroups::default()
            {
                result.augments = groups;
                result.augment_stats_source = "opgg-arena-ref".into();
            }
            Ok(result)
        })
        .await
    }
}

fn rows(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn string(v: &Value) -> &str {
    v.as_str().unwrap_or_default().trim()
}
fn number(v: &Value) -> f64 {
    v.as_f64().unwrap_or_default()
}
fn count(v: &Value) -> u64 {
    v["play"].as_u64().unwrap_or_default()
}
fn rate(v: &Value) -> f64 {
    v["win_rate"]
        .as_f64()
        .unwrap_or_else(|| number(&v["win"]) / count(v).max(1) as f64)
}
fn ids(v: &Value) -> Vec<i32> {
    rows(v)
        .iter()
        .filter_map(|x| i32::try_from(x.as_i64()?).ok())
        .collect()
}
fn rank(v: &Value) -> Option<AramChampionRank> {
    let s = &v["average_stats"];
    if !s.is_object() {
        return None;
    }
    let tier = &s["tier_data"];
    let field = |k: &str| {
        s[k].as_u64()
            .or_else(|| tier[k].as_u64())
            .unwrap_or_default()
    };
    Some(AramChampionRank {
        champion_id: v["id"].as_i64()?,
        tier: field("tier") as u8,
        rank: field("rank") as u32,
        rank_prev_patch: tier["rank_prev_patch"].as_u64().map(|n| n as u32),
        win_rate: rate(s),
        pick_rate: number(&s["pick_rate"]),
        kda: number(&s["kda"]),
        play_count: count(s),
        roles: rows(&v["roles"])
            .iter()
            .filter_map(|r| r["name"].as_str().map(String::from))
            .collect(),
    })
}

fn tier_list(body: &str) -> Result<AramTierList> {
    let json: Value = serde_json::from_str(body)?;
    let mut champions: Vec<_> = rows(&json["data"]).iter().filter_map(rank).collect();
    if champions.is_empty() {
        return Err(Error::Asset("大乱斗榜为空".into()));
    }
    champions.sort_by(|a, b| {
        (a.rank == 0, a.rank)
            .cmp(&(b.rank == 0, b.rank))
            .then_with(|| b.win_rate.total_cmp(&a.win_rate))
    });
    Ok(AramTierList {
        updated_at: now_ms(),
        source: "opgg-aram".into(),
        champions,
    })
}

fn build(champion_id: i64, body: &str) -> Result<AramChampionBuild> {
    let json: Value = serde_json::from_str(body)?;
    let d = &json["data"];
    let mut summary = d["summary"].clone();
    if summary["id"].is_null() && summary.is_object() {
        summary["id"] = champion_id.into()
    }
    let s = rank(&summary)
        .filter(|s| s.champion_id == champion_id)
        .ok_or_else(|| Error::Asset("构筑缺少英雄统计".into()))?;
    let items = |key: &str| {
        rows(&d[key])
            .iter()
            .map(|v| AramItemOption {
                ids: ids(&v["ids"]),
                win_rate: rate(v),
                pick_rate: number(&v["pick_rate"]),
                play_count: count(v),
            })
            .collect()
    };
    let rune_options = rows(&d["runes"])
        .iter()
        .filter_map(|v| {
            let selected_perk_ids: Vec<_> =
                ["primary_rune_ids", "secondary_rune_ids", "stat_mod_ids"]
                    .iter()
                    .flat_map(|k| ids(&v[*k]))
                    .collect();
            if selected_perk_ids.len() != 9 {
                return None;
            }
            Some(AramRuneOption {
                primary_style_id: v["primary_page_id"].as_i64()? as i32,
                sub_style_id: v["secondary_page_id"].as_i64()? as i32,
                selected_perk_ids,
                win_rate: rate(v),
                pick_rate: number(&v["pick_rate"]),
                play_count: count(v),
            })
        })
        .collect();
    Ok(AramChampionBuild {
        champion_id,
        updated_at: now_ms(),
        win_rate: s.win_rate,
        pick_rate: s.pick_rate,
        kda: s.kda,
        tier: s.tier,
        rank: s.rank,
        summoner_spells: items("summoner_spells"),
        starter_items: items("starter_items"),
        boots: items("boots"),
        core_items: items("core_items"),
        skill_order: rows(&d["skill_masteries"][0]["ids"])
            .iter()
            .map(|x| string(x).to_owned())
            .collect(),
        rune_options,
        augment_stats_source: "none".into(),
        ..Default::default()
    })
}

fn dictionary(body: &str) -> Result<Vec<AugmentRecord>> {
    let data: Vec<Value> = serde_json::from_str(body)?;
    let records: Vec<_> = data
        .iter()
        .filter_map(|v| {
            let name = string(&v["nameTRA"]);
            if name.is_empty() {
                return None;
            }
            let api = string(&v["augmentNameId"]);
            let path = string(&v["augmentSmallIconPath"])
                .trim_start_matches("/lol-game-data/assets/")
                .to_ascii_lowercase();
            Some(AugmentRecord {
                id: v["id"].as_i64()? as i32,
                api_name: api.into(),
                name: name.into(),
                description: string(&v["summaryDescription"]).into(),
                rarity: string(&v["rarity"])
                    .trim_start_matches('k')
                    .to_ascii_lowercase(),
                icon_url: format!("{DRAGON}/default/{path}"),
                is_aram: api.starts_with("ARAM_"),
                tags: rows(&v["augmentDisplayTags"])
                    .iter()
                    .map(|t| string(t).to_owned())
                    .collect(),
            })
        })
        .collect();
    if records.is_empty() {
        return Err(Error::Asset("强化符文词典为空".into()));
    }
    Ok(records)
}

fn augment_groups(body: &str, records: &[AugmentRecord]) -> Result<AramAugmentGroups> {
    let json: Value = serde_json::from_str(body)?;
    let by_id: HashMap<_, _> = records.iter().map(|a| (a.id, a)).collect();
    let key = |a: &AugmentRecord| a.api_name.trim_start_matches("ARAM_").to_ascii_lowercase();
    let pool: HashSet<_> = records
        .iter()
        .filter(|a| a.is_aram)
        .flat_map(|a| [a.name.clone(), key(a)])
        .collect();
    let mut groups = AramAugmentGroups::default();
    for g in rows(&json["data"]["augment_group"]) {
        let target = match g["rarity"].as_i64() {
            Some(1) => &mut groups.silver,
            Some(4) => &mut groups.gold,
            Some(8) => &mut groups.prismatic,
            _ => continue,
        };
        target.extend(rows(&g["augments"]).iter().filter_map(|v| {
            let a = *by_id.get(&(v["id"].as_i64()? as i32))?;
            Some(ChampionAugmentStat {
                augment: a.clone(),
                win_rate: rate(v),
                pick_rate: number(&v["pick_rate"]),
                play_count: count(v),
                in_aram_pool: pool.contains(&a.name) || pool.contains(&key(a)),
            })
        }));
        target.sort_by(|a, b| b.win_rate.total_cmp(&a.win_rate));
        target.truncate(12);
    }
    Ok(groups)
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranking_and_build() {
        let l=tier_list(r#"{"data":[{"id":2,"average_stats":{"win_rate":0.5}},{"id":103,"roles":[{"name":"MAGE"}],"average_stats":{"tier_data":{"rank":3,"tier":2,"rank_prev_patch":4}}},{"id":1,"average_stats":{"win_rate":0.6}}]}"#).unwrap();
        assert_eq!(
            l.champions
                .iter()
                .map(|x| x.champion_id)
                .collect::<Vec<_>>(),
            [103, 1, 2]
        );
        assert_eq!(l.champions[0].rank_prev_patch, Some(4));
        assert_eq!(l.champions[0].roles, ["MAGE"]);
        let b=build(103,r#"{"data":{"summary":{"average_stats":{"rank":23}},"core_items":[{"ids":[123],"win":3,"play":4}],"skill_masteries":[{"ids":["Q","W","E"]}],"runes":[{"primary_page_id":8100,"secondary_page_id":8000,"primary_rune_ids":[8128,8126,8140,8106],"secondary_rune_ids":[8009,8014],"stat_mod_ids":[5008,5008,5001]}]}}"#).unwrap();
        assert_eq!(b.rank, 23);
        assert_eq!(b.core_items[0].win_rate, 0.75);
        assert_eq!(b.skill_order, ["Q", "W", "E"]);
        assert_eq!(
            b.rune_options[0].selected_perk_ids,
            [8128, 8126, 8140, 8106, 8009, 8014, 5008, 5008, 5001]
        );
        assert_eq!(b.augment_stats_source, "none");
    }
    #[test]
    fn localized_pool_and_arena_reference() {
        let records=dictionary(r#"[{"id":1,"augmentNameId":"ARAM_Ping","nameTRA":"？？？","augmentSmallIconPath":"/lol-game-data/assets/ASSETS/X.PNG","rarity":"kPrismatic"},{"id":2,"augmentNameId":"PING","nameTRA":"信号"},{"id":3,"augmentNameId":"Other","nameTRA":"其他"},{"id":4,"nameTRA":""}]"#).unwrap();
        assert_eq!(records.len(), 3);
        assert_eq!(
            records[0].icon_url,
            format!("{DRAGON}/default/assets/x.png")
        );
        assert_eq!(records[0].rarity, "prismatic");
        let groups=augment_groups(r#"{"data":{"augment_group":[{"rarity":8,"augments":[{"id":3,"win_rate":0.4},{"id":2,"win_rate":0.6},{"id":99}]}]}}"#,&records).unwrap();
        assert_eq!(groups.prismatic.len(), 2);
        assert!(groups.prismatic[0].in_aram_pool);
        assert!(!groups.prismatic[1].in_aram_pool);
    }
    #[tokio::test]
    async fn cache_hit_refresh_and_fallback() {
        let m = manager();
        assert_eq!(m.cached("k", false, async { Ok(1) }).await.unwrap(), 1);
        assert_eq!(m.cached("k", false, async { Ok(2) }).await.unwrap(), 1);
        assert_eq!(m.cached("k", true, async { Ok(2) }).await.unwrap(), 2);
        assert_eq!(
            m.cached::<i32>("k", true, async { Err(Error::Asset("offline".into())) })
                .await
                .unwrap(),
            2
        );
    }
    fn manager() -> AssetManager {
        AssetManager::new(
            std::sync::Arc::new(companion_storage::Storage::open_in_memory().unwrap()),
            companion_http::public_client().unwrap(),
        )
        .with_fallback(companion_http::public_direct_client().unwrap())
    }
    #[tokio::test]
    #[ignore = "需要联网访问 OP.GG 和 CommunityDragon"]
    async fn live_aram() {
        let m = manager();
        let (list, b) = tokio::join!(m.aram_tier_list(true), m.aram_champion_build(103, true));
        let list = list.unwrap();
        let b = b.unwrap();
        let n = m.list_augments(true).unwrap().len();
        println!(
            "champions={} ARAM={} Ahri rank={} runes={} core={} skill={:?} groups={:?}",
            list.champions.len(),
            n,
            b.rank,
            b.rune_options.len(),
            b.core_items.len(),
            b.skill_order,
            [
                b.augments.silver.len(),
                b.augments.gold.len(),
                b.augments.prismatic.len()
            ]
        );
        assert!(list.champions.len() >= 170 && n >= 160);
        assert!(!b.rune_options.is_empty() && !b.core_items.is_empty());
        assert_eq!(b.augment_stats_source, "opgg-arena-ref");
    }
}
