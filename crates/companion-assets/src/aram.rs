use super::{AssetManager, SyncReport};
use companion_model::{Error, Result, aram::*, now_ms};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};

const OP: &str = "https://lol-api-champion.op.gg/api/global/champions";
const DRAGON: &str = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global";
const TTL: i64 = 6 * 3600 * 1000;

impl AssetManager {
    pub fn list_augments(&self, aram_only: bool) -> Result<Vec<AugmentRecord>> {
        self.storage.list_augments(aram_only)
    }

    pub async fn sync_augments(&self) -> Result<SyncReport> {
        let from_version = self.storage.asset_version("augment")?;
        let cherry = format!("{DRAGON}/zh_cn/v1/cherry-augments.json");
        let lists = format!("{DRAGON}/zh_cn/v1/augment-lists.json");
        let (body, lists, arena) = tokio::join!(
            self.get_text(&cherry),
            self.get_text(&lists),
            self.get_text("https://raw.communitydragon.org/latest/cdragon/arena/zh_cn.json")
        );
        let records = dictionary(&body?, lists.as_deref().ok(), arena.as_deref().ok())?;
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

    pub async fn aram_balance_map(&self, force_refresh: bool) -> Result<AramBalanceMap> {
        self.cached("aram.balance_map", force_refresh, async {
            let primary =
                "https://cdn.jsdelivr.net/npm/balance-buff-viewer-plugin@latest/dist/balance.json";
            let fallback = "https://unpkg.com/balance-buff-viewer-plugin@latest/dist/balance.json";
            match self
                .get_text(primary)
                .await
                .and_then(|body| parse_balance_map(&body))
            {
                Ok(map) => Ok(map),
                Err(_) => parse_balance_map(&self.get_text(fallback).await?),
            }
        })
        .await
    }

    pub async fn aram_tier_list(&self, force_refresh: bool) -> Result<AramTierList> {
        let mut list = self
            .cached("aram.tier_list", force_refresh, async {
                tier_list(&self.get_text(&format!("{OP}/aram")).await?)
            })
            .await?;
        if let Ok(map) = self.aram_balance_map(force_refresh).await {
            list.balance_patch = map.patch;
            for c in &mut list.champions {
                c.balance = map.champions.get(&c.champion_id).cloned();
            }
        }
        Ok(list)
    }

    async fn build_augments(&self) -> Result<Vec<AugmentRecord>> {
        let records = self.list_augments(false)?;
        if records.iter().all(|r| r.description.trim().is_empty())
            && self.sync_augments().await.is_ok()
        {
            return self.list_augments(false);
        }
        Ok(records)
    }

    pub async fn champion_build(
        &self,
        champion_id: i64,
        mode: &str,
        position: Option<&str>,
        force_refresh: bool,
    ) -> Result<ChampionBuild> {
        if champion_id <= 0 {
            return Err(Error::Asset("无效英雄 ID".into()));
        }
        let (mode, target, available) = if mode.trim().eq_ignore_ascii_case("aram") {
            ("aram", String::from("ARAM"), vec![String::from("ARAM")])
        } else {
            let positions = self
                .cached("opgg.ranked.positions", force_refresh, async {
                    ranked_positions(&self.get_text(&format!("{OP}/ranked")).await?)
                })
                .await
                .unwrap_or_default()
                .remove(&champion_id)
                .unwrap_or_default();
            let target = position
                .and_then(normalize_position)
                .filter(|p| positions.is_empty() || positions.iter().any(|v| v == p))
                .or_else(|| positions.first().map(String::as_str))
                .unwrap_or("MID")
                .to_owned();
            ("ranked", target, positions)
        };
        let path = if mode == "aram" {
            "none".into()
        } else {
            target.to_ascii_lowercase()
        };
        let key = format!("opgg.{mode}.build.{champion_id}.{path}");
        let mut result = self
            .cached(&key, force_refresh, async {
                let body = self
                    .get_text(&format!("{OP}/{mode}/{champion_id}/{path}"))
                    .await?;
                parse_champion_build(champion_id, mode, &target, &body)
            })
            .await?;
        if !available.is_empty() {
            result.available_positions = available;
        }
        Ok(result)
    }

    pub async fn aram_champion_build(
        &self,
        champion_id: i64,
        force_refresh: bool,
    ) -> Result<AramChampionBuild> {
        if champion_id <= 0 {
            return Err(Error::Asset("无效英雄 ID".into()));
        }
        let mut cache_hit = true;
        let mut fallback_records = None;
        let mut result = self
            .cached(&format!("aram.build.{champion_id}"), force_refresh, async {
                cache_hit = false;
                let aram = format!("{OP}/aram/{champion_id}/none");
                let arena = format!("{OP}/arena/{champion_id}");
                let (main, reference, records) = tokio::join!(
                    self.get_text(&aram),
                    self.get_text(&arena),
                    self.build_augments()
                );
                let mut result = match main.and_then(|body| build(champion_id, &body)) {
                    Ok(result) => result,
                    Err(err) => {
                        fallback_records = Some(records);
                        return Err(err);
                    }
                };
                if let (Ok(body), Ok(records)) = (reference, records)
                    && let Ok(groups) = augment_groups(&body, &records)
                    && groups != AramAugmentGroups::default()
                {
                    result.augments = groups;
                    result.augment_stats_source = "opgg-arena-ref".into();
                }
                Ok(result)
            })
            .await?;
        // Older cache entries predate the ranking and option limits.
        if cache_hit || fallback_records.is_some() {
            normalize_build_options(&mut result);
            rank_augments(&mut result.augments);
        }
        // Cached builds embed a snapshot of the old dictionary.
        if cache_hit {
            fallback_records = Some(self.build_augments().await);
        }
        if let Some(Ok(records)) = fallback_records {
            let pool = augment_pool(&records);
            let groups = &mut result.augments;
            for stat in groups
                .silver
                .iter_mut()
                .chain(&mut groups.gold)
                .chain(&mut groups.prismatic)
            {
                if let Some(record) = records.iter().find(|r| r.id == stat.augment.id) {
                    stat.augment = record.clone();
                    stat.in_aram_pool =
                        pool.contains(&record.name) || pool.contains(&pool_key(record));
                }
            }
        }
        if let Ok(map) = self.aram_balance_map(force_refresh).await {
            result.balance_patch = map.patch;
            result.balance = map.champions.get(&champion_id).cloned();
        }
        Ok(result)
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
        balance: None,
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
        balance_patch: None,
        updated_at: now_ms(),
        source: "opgg-aram".into(),
        champions,
    })
}

fn build(champion_id: i64, body: &str) -> Result<AramChampionBuild> {
    let json: Value = serde_json::from_str(body)?;
    build_data(champion_id, &json["data"])
}

fn normalize_position(value: &str) -> Option<&'static str> {
    match value.trim().to_ascii_uppercase().as_str() {
        "TOP" => Some("TOP"),
        "JUNGLE" => Some("JUNGLE"),
        "MID" | "MIDDLE" => Some("MID"),
        "ADC" | "BOTTOM" | "BOT" => Some("ADC"),
        "SUPPORT" | "UTILITY" => Some("SUPPORT"),
        _ => None,
    }
}

fn ranked_positions(body: &str) -> Result<BTreeMap<i64, Vec<String>>> {
    let json: Value = serde_json::from_str(body)?;
    let mut map = BTreeMap::new();
    for row in rows(&json["data"]) {
        let Some(id) = row["id"].as_i64().filter(|id| *id > 0) else {
            continue;
        };
        let mut positions = Vec::new();
        for name in rows(&row["positions"])
            .iter()
            .filter_map(|p| normalize_position(string(&p["name"])))
        {
            if !positions.iter().any(|p| p == name) {
                positions.push(name.to_owned());
            }
        }
        if !positions.is_empty() {
            map.insert(id, positions);
        }
    }
    if map.is_empty() {
        return Err(Error::Asset("排位分路列表为空".into()));
    }
    Ok(map)
}

fn parse_champion_build(
    champion_id: i64,
    mode: &str,
    position: &str,
    body: &str,
) -> Result<ChampionBuild> {
    let json: Value = serde_json::from_str(body)?;
    let d = &json["data"];
    let b = build_data(champion_id, d)?;
    Ok(ChampionBuild {
        champion_id,
        mode: mode.into(),
        position: position.into(),
        available_positions: vec![position.into()],
        source: format!("opgg-{mode}"),
        updated_at: b.updated_at,
        win_rate: b.win_rate,
        pick_rate: b.pick_rate,
        kda: b.kda,
        tier: b.tier,
        rank: b.rank,
        summoner_spells: b.summoner_spells,
        starter_items: b.starter_items,
        boots: b.boots,
        core_items: b.core_items,
        skill_order: b.skill_order,
        skill_level_order: rows(&d["skill_masteries"][0]["builds"][0]["order"])
            .iter()
            .take(15)
            .map(|v| string(v).to_owned())
            .collect(),
        rune_options: b.rune_options,
    })
}

fn build_data(champion_id: i64, d: &Value) -> Result<AramChampionBuild> {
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
    let mut build = AramChampionBuild {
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
    };
    normalize_build_options(&mut build);
    Ok(build)
}

fn normalize_build_options(b: &mut AramChampionBuild) {
    b.rune_options.sort_by(|a, b| {
        b.pick_rate
            .total_cmp(&a.pick_rate)
            .then_with(|| b.win_rate.total_cmp(&a.win_rate))
    });
    for options in [
        &mut b.summoner_spells,
        &mut b.starter_items,
        &mut b.boots,
        &mut b.core_items,
    ] {
        options.truncate(4);
    }
}

fn parse_balance_map(body: &str) -> Result<AramBalanceMap> {
    let data: Value = serde_json::from_str(body)?;
    let mut map = AramBalanceMap {
        patch: data["_patch"].as_str().map(String::from),
        updated_at: now_ms(),
        source: "balance-buff-viewer".into(),
        ..Default::default()
    };
    let mut found = false;
    for (key, champion) in data.as_object().into_iter().flatten() {
        let Ok(id) = key.parse::<i64>() else { continue };
        let stats = &champion["stats"]["aram"];
        if !stats.is_object() {
            continue;
        }
        let field =
            |key: &str, neutral: f64| stats[key].as_f64().filter(|v| (v - neutral).abs() >= 1e-6);
        let modifier = AramBalanceModifier {
            dmg_dealt: field("dmg_dealt", 1.0),
            dmg_taken: field("dmg_taken", 1.0),
            healing: field("healing", 1.0),
            shielding: field("shielding", 1.0),
            ability_haste: field("ability_haste", 0.0),
            tenacity: field("tenacity", 1.0),
            attack_speed: field("attack_speed", 1.0),
            movement_speed: field("movement_speed", 0.0),
            energy_regen: field("energy_regen", 1.0),
            mana_regen: field("mana_regen", 1.0),
        };
        found = true;
        if !modifier.is_empty() {
            map.champions.insert(id, modifier);
        }
    }
    if !found {
        return Err(Error::Asset("缺少大乱斗平衡数据".into()));
    }
    Ok(map)
}

fn evaluate_placeholder(expr: &str, values: &Value) -> Option<String> {
    let (key, scale) = if let Some((key, factor)) = expr.split_once('*') {
        (key, factor.parse::<f64>().ok()?)
    } else if let Some((key, divisor)) = expr.split_once('/') {
        (key, 1.0 / divisor.parse::<f64>().ok()?)
    } else {
        (expr, 1.0)
    };
    let (_, value) = values
        .as_object()?
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(key))?;
    let n = value.as_f64().or_else(|| {
        rows(value)
            .iter()
            .filter_map(Value::as_f64)
            .find(|n| n.is_finite())
    })? * scale;
    if !n.is_finite() {
        return None;
    }
    let formatted = format!("{n:.1}");
    Some(
        if formatted == "-0.0" {
            "0"
        } else {
            formatted.trim_end_matches(".0")
        }
        .to_owned(),
    )
}

fn render_augment_description(mut raw: &str, data_values: &Value) -> String {
    let mut out = String::new();
    while let Some(index) = raw.find(['<', '@', '%']) {
        out.push_str(&raw[..index]);
        raw = &raw[index..];
        if let Some((tag, rest)) = raw.strip_prefix('<').and_then(|s| s.split_once('>')) {
            if tag.trim_end_matches([' ', '/']).eq_ignore_ascii_case("br") {
                out.push(' ');
            }
            raw = rest;
        } else if let Some((expr, rest)) = raw.strip_prefix('@').and_then(|s| s.split_once('@')) {
            if let Some(value) = evaluate_placeholder(expr, data_values) {
                out.push_str(&value);
            }
            raw = rest;
        } else if let Some((_, rest)) = raw.strip_prefix("%i:").and_then(|s| s.split_once('%')) {
            raw = rest;
        } else {
            out.push(raw.as_bytes()[0] as char);
            raw = &raw[1..];
        }
    }
    out.push_str(raw);
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn dictionary(body: &str, lists: Option<&str>, arena: Option<&str>) -> Result<Vec<AugmentRecord>> {
    let optional_json = |body: Option<&str>| {
        body.and_then(|s| serde_json::from_str::<Value>(s).ok())
            .unwrap_or_default()
    };
    let lists = optional_json(lists);
    let kiwi: HashSet<_> = rows(&lists)
        .iter()
        .filter(|v| v["modeName"] == "KIWI")
        .flat_map(|v| rows(&v["augmentList"]))
        .filter_map(|path| string(path).rsplit('/').next().filter(|s| !s.is_empty()))
        .map(str::to_ascii_lowercase)
        .collect();
    #[cfg(test)]
    println!("KIWI entries={}", kiwi.len());
    let arena = optional_json(arena);
    let mut by_id = HashMap::new();
    let mut by_api = HashMap::new();
    let mut by_name = HashMap::new();
    for a in rows(&arena["augments"]) {
        if let Some(id) = a["id"].as_i64() {
            by_id.insert(id, a);
        }
        let api = string(&a["apiName"]);
        if !api.is_empty() {
            by_api.insert(api.to_ascii_lowercase(), a);
        }
        by_name.insert(string(&a["name"]), a);
    }
    let data: Vec<Value> = serde_json::from_str(body)?;
    let records: Vec<_> = data
        .iter()
        .filter_map(|v| {
            let name = string(&v["nameTRA"]);
            if name.is_empty() {
                return None;
            }
            let api = string(&v["augmentNameId"]);
            let id = v["id"].as_i64()?;
            let lower = api.to_ascii_lowercase();
            let matched = by_id
                .get(&id)
                .or_else(|| by_api.get(&lower))
                .or_else(|| by_api.get(lower.strip_prefix("aram_")?))
                .or_else(|| by_name.get(name));
            let description = matched
                .and_then(|a| {
                    ["desc", "tooltip"]
                        .into_iter()
                        .map(|k| string(&a[k]))
                        .find(|s| !s.is_empty())
                        .map(|raw| render_augment_description(raw, &a["dataValues"]))
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| {
                    render_augment_description(string(&v["summaryDescription"]), &Value::Null)
                });
            let path = string(&v["augmentSmallIconPath"])
                .trim_start_matches("/lol-game-data/assets/")
                .to_ascii_lowercase();
            Some(AugmentRecord {
                id: id as i32,
                api_name: api.into(),
                name: name.into(),
                description,
                rarity: string(&v["rarity"])
                    .trim_start_matches('k')
                    .to_ascii_lowercase(),
                icon_url: format!("{DRAGON}/default/{path}"),
                is_aram: kiwi.contains(&lower) || api.starts_with("ARAM_"),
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

fn pool_key(a: &AugmentRecord) -> String {
    a.api_name.trim_start_matches("ARAM_").to_ascii_lowercase()
}

fn augment_pool(records: &[AugmentRecord]) -> HashSet<String> {
    records
        .iter()
        .filter(|a| a.is_aram)
        .flat_map(|a| [a.name.clone(), pool_key(a)])
        .collect()
}

fn augment_groups(body: &str, records: &[AugmentRecord]) -> Result<AramAugmentGroups> {
    let json: Value = serde_json::from_str(body)?;
    let by_id: HashMap<_, _> = records.iter().map(|a| (a.id, a)).collect();
    let pool = augment_pool(records);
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
                in_aram_pool: pool.contains(&a.name) || pool.contains(&pool_key(a)),
            })
        }));
    }
    rank_augments(&mut groups);
    Ok(groups)
}

fn rank_augments(groups: &mut AramAugmentGroups) {
    for target in [&mut groups.silver, &mut groups.gold, &mut groups.prismatic] {
        target.sort_by(|a, b| {
            (b.play_count >= 100)
                .cmp(&(a.play_count >= 100))
                .then_with(|| b.win_rate.total_cmp(&a.win_rate))
        });
        target.truncate(12);
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]

    fn position_aliases() {
        for (input, expected) in [
            ("middle", "MID"),
            ("bottom", "ADC"),
            ("bot", "ADC"),
            ("utility", "SUPPORT"),
            ("jungle", "JUNGLE"),
            (" Top ", "TOP"),
        ] {
            assert_eq!(normalize_position(input), Some(expected));
        }
        assert_eq!(normalize_position("none"), None);
    }

    #[test]
    fn parses_ranked_positions() {
        let map=ranked_positions(r#"{"data":[{"id":103,"positions":[{"name":"middle"},{"name":"MID"},{"name":"support"},{"name":"unknown"}]}]}"#).unwrap();
        assert_eq!(map[&103], ["MID", "SUPPORT"]);
        assert!(ranked_positions(r#"{"data":[]}"#).is_err());
    }

    #[test]
    fn parses_champion_build() {
        use serde_json::json;
        let rune = |pick, win| json!({"primary_page_id":8100,"secondary_page_id":8000,"primary_rune_ids":[8128,8126,8140,8106],"secondary_rune_ids":[8009,8014],"stat_mod_ids":[5008,5008,5001],"pick_rate":pick,"win":win,"play":10});
        let mut invalid = rune(0.9, 10);
        invalid["stat_mod_ids"] = json!([5008]);
        let body = json!({"data":{
        "summary":{"average_stats":{"win_rate":0.51,"pick_rate":0.1,"kda":2.5,"tier_data":{"tier":2,"rank":7}}},
        "runes":[rune(0.1,9),invalid,rune(0.3,4),rune(0.3,6)],
        "skill_masteries":[{"ids":["Q","W","E"],"builds":[{"order":["W","Q","E","Q","Q","R"]}]}],
        "core_items":[{"ids":[3118,3020]}],"summoner_spells":[{"ids":[4,14]}]
        }});
        let mut data = body["data"].clone();
        for key in ["summoner_spells", "starter_items", "boots", "core_items"] {
            data[key] = json!(vec![json!({"ids":[4]}); 15]);
        }
        let aram = build_data(103, &data).unwrap();
        for options in [
            aram.summoner_spells,
            aram.starter_items,
            aram.boots,
            aram.core_items,
        ] {
            assert_eq!(options.len(), 4);
        }
        let b = parse_champion_build(103, "ranked", "MID", &body.to_string()).unwrap();
        assert_eq!(
            (b.win_rate, b.pick_rate, b.kda, b.tier, b.rank),
            (0.51, 0.1, 2.5, 2, 7)
        );
        assert_eq!(aram.rune_options, b.rune_options);
        assert_eq!(b.skill_order, ["Q", "W", "E"]);
        assert_eq!(b.skill_level_order, ["W", "Q", "E", "Q", "Q", "R"]);
        assert_eq!(b.core_items[0].ids, [3118, 3020]);
        assert_eq!(b.summoner_spells[0].ids, [4, 14]);
        assert_eq!(
            b.rune_options
                .iter()
                .map(|r| r.win_rate)
                .collect::<Vec<_>>(),
            [0.6, 0.4, 0.9]
        );
        assert_eq!(
            b.rune_options[0].selected_perk_ids,
            [8128, 8126, 8140, 8106, 8009, 8014, 5008, 5008, 5001]
        );
    }

    #[tokio::test]
    async fn cached_ranked_position_selection() {
        let m = manager();
        m.storage
            .set_meta_cache("opgg.ranked.positions", r#"{"103":["MID","SUPPORT"]}"#)
            .unwrap();
        for (input, pos) in [("top", "MID"), ("utility", "SUPPORT")] {
            let key = format!("opgg.ranked.build.103.{}", pos.to_ascii_lowercase());
            m.storage
                .set_meta_cache(&key, &serde_json::json!({"position":pos}).to_string())
                .unwrap();
            let b = m.champion_build(103, "", Some(input), false).await.unwrap();
            assert_eq!(b.position, pos);
            assert_eq!(b.available_positions, ["MID", "SUPPORT"]);
        }
    }

    #[tokio::test]
    #[ignore = "requires OP.GG"]
    async fn live_ranked_build() {
        let m = manager();
        for (id, mode) in [(103, "ranked"), (64, "ranked"), (103, "aram")] {
            let b = m.champion_build(id, mode, None, true).await.unwrap();
            println!(
                "{id} {mode} {} {:?} runes={} core={} levels={:?}",
                b.position,
                b.available_positions,
                b.rune_options.len(),
                b.core_items.len(),
                b.skill_level_order
            );
            assert!(b.available_positions.contains(&b.position));
            assert!(
                !b.rune_options.is_empty() && !b.core_items.is_empty() && !b.skill_order.is_empty()
            );
            assert!(
                b.rune_options
                    .iter()
                    .all(|r| r.selected_perk_ids.len() == 9)
            );
            assert_eq!(b.skill_level_order.len(), 15);
        }
    }

    #[test]
    fn render_description() {
        let values = serde_json::json!({"MaxStacks":[null,20], "GrievousAmount":0.40000000596});
        assert_eq!(
            render_augment_description(
                "  @maxstacks@<br>%i:scaleAP% <magicDamage>@GrievousAmount*100@%</magicDamage> @Unknown@<br/>@MaxStacks/10@<br />@MaxStacks*10@ @GrievousAmount*-100@",
                &values
            ),
            "20 40% 2 200 -40"
        );
    }

    #[test]
    fn kiwi_and_localization_priority() {
        let cherry = r#"[
            {"id":1,"augmentNameId":"Shared","nameTRA":"共享"},
            {"id":2,"augmentNameId":"ARAM_Shared","nameTRA":"共享"},
            {"id":3,"augmentNameId":"Other","nameTRA":" 共享 "},
            {"id":4,"augmentNameId":"ARAM_Blank","nameTRA":"  "},
            {"id":5,"augmentNameId":"Fallback","nameTRA":"其他","summaryDescription":"简述"}
        ]"#;
        let lists = r#"[{"modeName":"KIWI","augmentList":["Maps/SHARED"]},{"modeName":"OTHER","augmentList":["Other"]}]"#;
        let arena = r#"{"augments":[
            {"id":1,"desc":"效果@X@","dataValues":{"x":[3]}},
            {"apiName":"shared","desc":" ","tooltip":"提示"},
            {"name":"共享","desc":"中文名匹配"}
        ]}"#;
        let records = dictionary(cherry, Some(lists), Some(arena)).unwrap();
        assert_eq!(
            records
                .iter()
                .map(|r| (r.is_aram, r.description.as_str()))
                .collect::<Vec<_>>(),
            [
                (true, "效果3"),
                (true, "提示"),
                (false, "中文名匹配"),
                (false, "简述")
            ]
        );
        let fallback = dictionary(cherry, Some("bad"), None).unwrap();
        assert!(!fallback[0].is_aram && fallback[1].is_aram);
    }

    #[test]
    fn balance_fields_and_neutral_values() {
        let map = parse_balance_map(r#"{"_patch":"16.24.1",
            "103":{"stats":{"aram":{"dmg_dealt":1.1,"dmg_taken":0.9,"healing":0.8,"shielding":0.7,
                "ability_haste":-10,"tenacity":1.2,"attack_speed":1.3,"movement_speed":5,"energy_regen":1.4,"mana_regen":1.5}}},
            "2":{"stats":{"aram":{"dmg_dealt":1.0000001,"ability_haste":-0.0000001,"movement_speed":0,"healing":1}}},
            "3":{"stats":{"arena":{"dmg_taken":0.5}}}
        }"#).unwrap();
        assert_eq!(map.patch.as_deref(), Some("16.24.1"));
        assert_eq!(map.champions.len(), 1);
        assert_eq!(
            serde_json::to_value(&map.champions[&103]).unwrap(),
            serde_json::json!({
                "dmgDealt":1.1,"dmgTaken":0.9,"healing":0.8,"shielding":0.7,"abilityHaste":-10.0,
                "tenacity":1.2,"attackSpeed":1.3,"movementSpeed":5.0,"energyRegen":1.4,"manaRegen":1.5
            })
        );
        assert!(parse_balance_map("{}").is_err());
    }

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
    fn prioritizes_reliable_augments_within_each_rarity() {
        let records = [1, 2, 3].map(|id| AugmentRecord {
            id,
            ..Default::default()
        });
        let groups = augment_groups(r#"{"data":{"augment_group":[
            {"rarity":1,"augments":[{"id":1,"play":2,"win":2},{"id":2,"play":100,"win":51},{"id":3,"play":200,"win":98}]},
            {"rarity":4,"augments":[{"id":2,"play":99,"win":50},{"id":1,"play":2,"win":2}]}
        ]}}"#, &records).unwrap();
        assert_eq!(
            groups
                .silver
                .iter()
                .map(|s| s.play_count)
                .collect::<Vec<_>>(),
            [100, 200, 2]
        );
        assert_eq!(groups.gold[0].play_count, 2);
    }

    #[test]
    fn localized_pool_and_arena_reference() {
        let records=dictionary(r#"[{"id":1,"augmentNameId":"ARAM_Ping","nameTRA":"？？？","augmentSmallIconPath":"/lol-game-data/assets/ASSETS/X.PNG","rarity":"kPrismatic"},{"id":2,"augmentNameId":"PING","nameTRA":"信号"},{"id":3,"augmentNameId":"Other","nameTRA":"其他"},{"id":4,"nameTRA":""}]"#,None,None).unwrap();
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
    #[tokio::test]
    async fn enriches_legacy_cache_without_network() {
        let m = manager();
        m.storage
            .set_meta_cache("aram.tier_list", r#"{"champions":[{"championId":103}]}"#)
            .unwrap();
        m.storage
            .set_meta_cache(
                "aram.build.103",
                r#"{"championId":103,"coreItems":[{},{},{},{},{}],"augments":{"gold":[{"augment":{"id":8},"playCount":2,"winRate":1.0},{"augment":{"id":7},"playCount":100,"winRate":0.5}]}}"#,
            )
            .unwrap();
        m.storage
            .set_meta_cache(
                "aram.balance_map",
                r#"{"patch":"test","champions":{"103":{"dmgTaken":0.9}}}"#,
            )
            .unwrap();
        m.storage
            .replace_augments(&[AugmentRecord {
                id: 7,
                description: "效果".into(),
                is_aram: true,
                ..Default::default()
            }])
            .unwrap();
        let list = m.aram_tier_list(false).await.unwrap();
        let b = m.aram_champion_build(103, false).await.unwrap();
        assert_eq!(list.balance_patch.as_deref(), Some("test"));
        assert_eq!(b.balance_patch, list.balance_patch);
        assert_eq!(b.balance, list.champions[0].balance);
        assert_eq!(b.balance.unwrap().dmg_taken, Some(0.9));
        assert_eq!(b.core_items.len(), 4);
        assert_eq!(b.augments.gold[0].augment.description, "效果");
        assert!(b.augments.gold[0].in_aram_pool);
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
        let pool = m.list_augments(true).unwrap();
        let n = pool.len();
        let described = pool
            .iter()
            .filter(|a| a.description.chars().any(|c| ('一'..='鿿').contains(&c)))
            .count();
        let modified = list
            .champions
            .iter()
            .filter(|c| c.balance.is_some())
            .count();
        println!(
            "KIWI + ARAM_={n} Chinese={described} modified={modified} balance_patch={:?}",
            list.balance_patch
        );
        assert!(described >= 80 && modified >= 100);
        assert_eq!(b.balance_patch, list.balance_patch);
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
        assert!(list.champions.len() >= 170 && n >= 200);
        assert!(!b.rune_options.is_empty() && !b.core_items.is_empty());
        assert_eq!(b.augment_stats_source, "opgg-arena-ref");
    }
}
