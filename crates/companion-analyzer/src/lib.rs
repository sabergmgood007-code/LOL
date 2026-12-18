//! `companion-analyzer` —— 战绩分析与打标引擎。
//!
//! 这是一个纯计算 crate：输入是已经取回的 [`MatchSummaryInput`] 列表，输出标签、常用英雄和雷达图得分。
//! 发请求、读缓存、控制并发都不在这里做，由调用方负责 —— 这样规则可以被完整地单元测试。
//!
//! 调用方式：选人阶段拿到 10 个人的 PUUID 后，各自并发取战绩，再逐个调用 [`analyze_player`]，
//! 最后用 [`build_team`] 汇总。

use std::collections::BTreeMap;

use companion_model::{
    ChampionPick, MatchSummaryInput, PlayerAnalysis, PlayerTag, RadarScores, TagKind, TeamAnalysis,
    now_ms,
};

/// 阈值与归一化基准。目前都是经验起步值，等积累了真实数据再校准；集中放在这里方便调整。
pub mod thresholds {
    /// 连胜 / 连败达到多少场打标签
    pub const STREAK_GAMES: u32 = 3;
    /// 样本量不足时不做英雄池和风格判断，避免一两场偶然数据误导
    pub const MIN_SAMPLE: u32 = 6;
    /// 一个英雄的使用率超过该比例视为"绝活"
    pub const ONE_TRICK_SHARE: f32 = 0.6;
    /// 平均每场击杀 ≥ 此值且死亡 ≥ [`AGGRESSIVE_DEATHS`] 视为"激进"
    pub const AGGRESSIVE_KILLS: f32 = 6.0;
    pub const AGGRESSIVE_DEATHS: f32 = 4.0;
    /// 平均每场死亡 ≤ 此值视为"稳健"
    pub const STEADY_DEATHS: f32 = 3.0;

    // —— 雷达图归一化基准：达到该值记 100 分 ——
    /// 平均每场 8 次击杀
    pub const MAX_KILLS_PER_GAME: f32 = 8.0;
    /// 平均每场 8 次死亡记 0 分（生存）
    pub const MAX_DEATHS_PER_GAME: f32 = 8.0;
    /// 每分钟 9 个补刀
    pub const MAX_CS_PER_MIN: f32 = 9.0;
    /// 平均每场 40 视野分
    pub const MAX_VISION_PER_GAME: f32 = 40.0;
    /// 平均每场 12 次助攻
    pub const MAX_ASSISTS_PER_GAME: f32 = 12.0;
}

/// 分析一名玩家。`matches` 顺序不限，结果里一律"最新在前"。
pub fn analyze_player(
    puuid: impl Into<String>,
    display_name: Option<String>,
    matches: &[MatchSummaryInput],
) -> PlayerAnalysis {
    let mut sorted = matches.to_vec();
    sorted.sort_by(|a, b| b.game_creation_ms.cmp(&a.game_creation_ms));

    let games = sorted.len() as u32;
    let wins = sorted.iter().filter(|m| m.win).count() as u32;
    let totals = Totals::of(&sorted);

    PlayerAnalysis {
        puuid: puuid.into(),
        display_name,
        games,
        wins,
        win_rate: ratio(wins, games),
        kda: totals.kda(),
        current_streak: current_streak(&sorted),
        tags: derive_tags(games, &totals, &sorted),
        champion_picks: champion_picks(&sorted),
        radar: radar(games, &totals),
        recent_results: sorted.iter().map(|m| m.win).collect(),
    }
}

/// 汇总双方分析结果。`unavailable` 是战绩没取到的 PUUID，前端据此提示数据不完整。
pub fn build_team(
    allies: Vec<PlayerAnalysis>,
    enemies: Vec<PlayerAnalysis>,
    unavailable: Vec<String>,
) -> TeamAnalysis {
    TeamAnalysis {
        allies,
        enemies,
        unavailable,
        computed_in_ms: now_ms().unsigned_abs(),
    }
}

/// 连胜为正、连败为负。从最新一场开始数连续同结果的场次。
fn current_streak(sorted: &[MatchSummaryInput]) -> i32 {
    let Some(latest) = sorted.first() else {
        return 0;
    };
    let sign = if latest.win { 1 } else { -1 };
    sign * sorted.iter().take_while(|m| m.win == latest.win).count() as i32
}

fn derive_tags(games: u32, totals: &Totals, sorted: &[MatchSummaryInput]) -> Vec<PlayerTag> {
    let mut tags = Vec::new();

    let streak = current_streak(sorted);
    if streak >= thresholds::STREAK_GAMES as i32 {
        tags.push(PlayerTag::simple(TagKind::HotStreak));
    } else if streak <= -(thresholds::STREAK_GAMES as i32) {
        tags.push(PlayerTag::simple(TagKind::LosingStreak));
    }

    if games >= thresholds::MIN_SAMPLE {
        if let Some(pick) = champion_picks(sorted).first()
            && pick.games as f32 / games as f32 >= thresholds::ONE_TRICK_SHARE
        {
            tags.push(PlayerTag {
                kind: TagKind::OneTrick,
                champion_id: Some(pick.champion_id),
            });
        }

        let avg_kills = totals.kills / games as f32;
        let avg_deaths = totals.deaths / games as f32;
        if avg_kills >= thresholds::AGGRESSIVE_KILLS && avg_deaths >= thresholds::AGGRESSIVE_DEATHS
        {
            tags.push(PlayerTag::simple(TagKind::Aggressive));
        } else if avg_deaths <= thresholds::STEADY_DEATHS {
            tags.push(PlayerTag::simple(TagKind::Steady));
        }
    }

    tags
}

/// 各英雄的使用场次，按场次降序；同场次按英雄 id 升序，保证结果稳定。
fn champion_picks(sorted: &[MatchSummaryInput]) -> Vec<ChampionPick> {
    let mut by_champion: BTreeMap<i64, (u32, u32)> = BTreeMap::new();
    for m in sorted.iter().filter(|m| m.champion_id > 0) {
        let entry = by_champion.entry(m.champion_id).or_default();
        entry.0 += 1;
        if m.win {
            entry.1 += 1;
        }
    }
    let mut picks: Vec<ChampionPick> = by_champion
        .into_iter()
        .map(|(champion_id, (games, wins))| ChampionPick {
            champion_id,
            games,
            wins,
        })
        .collect();
    picks.sort_by(|a, b| {
        b.games
            .cmp(&a.games)
            .then(a.champion_id.cmp(&b.champion_id))
    });
    picks
}

fn radar(games: u32, totals: &Totals) -> RadarScores {
    if games == 0 {
        return zeroed_radar();
    }
    let per_game = |v: f32| v / games as f32;
    let cs_per_min = if totals.minutes > 0.0 {
        totals.creep_score / totals.minutes
    } else {
        0.0
    };
    let vision_per_game = match totals.vision_games {
        0 => 0.0,
        // 没有视野数据的对局不参与平均，否则会把分数整体拉低
        n => totals.vision_score / n as f32,
    };
    let score = |v: f32| clamp01(v) * 100.0;

    RadarScores {
        offense: score(per_game(totals.kills) / thresholds::MAX_KILLS_PER_GAME),
        survival: score(1.0 - per_game(totals.deaths) / thresholds::MAX_DEATHS_PER_GAME),
        farm: score(cs_per_min / thresholds::MAX_CS_PER_MIN),
        vision: score(vision_per_game / thresholds::MAX_VISION_PER_GAME),
        teamwork: score(per_game(totals.assists) / thresholds::MAX_ASSISTS_PER_GAME),
        consistency: score(1.0 - coeff_of_variation(&totals.per_game_kda)),
    }
}

/// 变异系数（标准差 / 均值），越大表示逐场发挥波动越大。
fn coeff_of_variation(values: &[f32]) -> f32 {
    let n = values.len() as f32;
    let mean = values.iter().sum::<f32>() / n;
    if mean <= f32::EPSILON {
        // 每场都是 0 参与：谈不上"稳定"，给最低分
        return f32::INFINITY;
    }
    let variance = values.iter().map(|v| (v - mean).powi(2)).sum::<f32>() / n;
    variance.sqrt() / mean
}

fn zeroed_radar() -> RadarScores {
    RadarScores {
        offense: 0.0,
        survival: 0.0,
        farm: 0.0,
        vision: 0.0,
        teamwork: 0.0,
        consistency: 0.0,
    }
}

fn ratio(part: u32, whole: u32) -> f32 {
    if whole == 0 {
        0.0
    } else {
        part as f32 / whole as f32
    }
}

fn clamp01(v: f32) -> f32 {
    if v.is_nan() { 0.0 } else { v.clamp(0.0, 1.0) }
}

#[derive(Debug, Default)]
struct Totals {
    kills: f32,
    deaths: f32,
    assists: f32,
    creep_score: f32,
    minutes: f32,
    vision_score: f32,
    vision_games: u32,
    /// 每场的 (击杀 + 助攻) / max(死亡, 1)，用于衡量发挥波动
    per_game_kda: Vec<f32>,
}

impl Totals {
    fn of(matches: &[MatchSummaryInput]) -> Self {
        let mut t = Self::default();
        for m in matches {
            t.kills += m.kills as f32;
            t.deaths += m.deaths as f32;
            t.assists += m.assists as f32;
            t.creep_score += m.creep_score as f32;
            t.minutes += (m.duration_secs / 60) as f32;
            if let Some(v) = m.vision_score {
                t.vision_score += v as f32;
                t.vision_games += 1;
            }
            t.per_game_kda
                .push((m.kills + m.assists) as f32 / m.deaths.max(1) as f32);
        }
        t
    }

    /// 总体 KDA：死亡为 0 时按 1 计算，避免除零。
    fn kda(&self) -> f32 {
        (self.kills + self.assists) / self.deaths.max(1.0)
    }
}

pub fn detect_premade_groups(team_histories: &[(String, Vec<i64>)]) -> BTreeMap<String, String> {
    use std::collections::BTreeSet;
    let mut remaining = BTreeMap::<_, BTreeSet<i64>>::new();
    for (id, games) in team_histories {
        remaining.entry(id).or_default().extend(games);
    }
    let mut groups = Vec::new();
    while let Some((first, games)) = remaining.pop_first() {
        let mut group = vec![first];
        let mut pending = vec![games];
        while let Some(ids) = pending.pop() {
            remaining.retain(|&id, other| {
                if ids.intersection(other).nth(1).is_none() {
                    return true;
                }
                group.push(id);
                pending.push(std::mem::take(other));
                false
            });
        }
        if group.len() > 1 {
            groups.push(group);
        }
    }
    // pop_first 已按最小 PUUID 排序，稳定排序保留同人数时的顺序。
    groups.sort_by_key(|g| std::cmp::Reverse(g.len()));
    let mut result = BTreeMap::new();
    for (index, group) in groups.into_iter().enumerate() {
        let label = char::from_u32('A' as u32 + index as u32)
            .unwrap_or('?')
            .to_string();
        for id in group {
            result.insert(id.clone(), label.clone());
        }
    }
    result
}

pub fn compute_player_score(a: &PlayerAnalysis) -> (u32, &'static str) {
    if a.games < 3 {
        return (0, "样本不足");
    }
    let r = a.radar;
    let radar = (r.offense + r.survival + r.farm + r.vision + r.teamwork + r.consistency) / 6.;
    let adjustment = match a.current_streak {
        3.. => 4.,
        ..=-3 => -4.,
        _ => 0.,
    };
    let score = (a.win_rate * 40. + (a.kda / 5.).clamp(0., 1.) * 35. + radar * 0.25 + adjustment)
        .round()
        .clamp(0., 100.) as u32;
    (
        score,
        match score {
            72.. => "上等马",
            52.. => "中等马",
            _ => "下等马",
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 造一场对局；`t` 是距最早一场的毫秒偏移，越大越新。
    #[test]
    fn premade_components() {
        let player = |id: &str, ids: &[i64]| (id.to_owned(), ids.to_vec());
        let a = player("a", &[1, 2]);
        let b = player("b", &[1, 2]);
        let c = player("c", &[3, 4]);
        let d = player("d", &[3, 4, 5, 6]);
        let e = player("e", &[5, 6]);
        assert!(detect_premade_groups(std::slice::from_ref(&a)).is_empty());
        assert!(detect_premade_groups(&[a.clone(), player("x", &[1, 1])]).is_empty());
        let mut team = vec![d, c];
        assert_eq!(detect_premade_groups(&team).len(), 2);
        team.extend([b, a]);
        assert_eq!(
            detect_premade_groups(&team)
                .into_values()
                .collect::<Vec<_>>(),
            ["A", "A", "B", "B"]
        );
        team.push(e);
        assert_eq!(
            detect_premade_groups(&team)
                .into_values()
                .collect::<Vec<_>>(),
            ["B", "B", "A", "A", "A"]
        );
    }
    #[test]
    fn score_boundaries() {
        let mut a = analyze_player("", None, &[]);
        a.games = 2;
        assert_eq!(compute_player_score(&a), (0, "样本不足"));
        a.games = 3;
        a.kda = 10.;
        a.win_rate = 0.425;
        assert_eq!(compute_player_score(&a), (52, "中等马"));
        a.current_streak = -3;
        assert_eq!(compute_player_score(&a), (48, "下等马"));
        a.win_rate = 0.825;
        a.current_streak = 2;
        assert_eq!(compute_player_score(&a), (68, "中等马"));
        a.current_streak = 3;
        assert_eq!(compute_player_score(&a), (72, "上等马"));
        a.win_rate = 1.;
        a.radar = RadarScores {
            offense: 100.,
            survival: 100.,
            farm: 100.,
            vision: 100.,
            teamwork: 100.,
            consistency: 100.,
        };
        assert_eq!(compute_player_score(&a).0, 100);
    }
    fn game(t: i64, champion_id: i64, win: bool, k: u32, d: u32, a: u32) -> MatchSummaryInput {
        MatchSummaryInput {
            champion_id,
            win,
            kills: k,
            deaths: d,
            assists: a,
            creep_score: 200,
            duration_secs: 30 * 60,
            vision_score: Some(20),
            game_creation_ms: 1_000_000 + t,
        }
    }

    fn streak_games(count: usize, win: bool) -> Vec<MatchSummaryInput> {
        (0..count)
            .map(|i| game(i as i64, 103, win, 5, 3, 8))
            .collect()
    }

    #[test]
    fn empty_history_is_all_zero_without_tags() {
        let p = analyze_player("p", None, &[]);
        assert_eq!(
            (p.games, p.wins, p.win_rate, p.kda, p.current_streak),
            (0, 0, 0.0, 0.0, 0)
        );
        assert!(p.tags.is_empty());
        assert!(p.champion_picks.is_empty());
        assert_eq!(p.radar, zeroed_radar());
    }

    #[test]
    fn results_are_newest_first_regardless_of_input_order() {
        let matches = vec![
            game(1, 103, false, 1, 1, 1),
            game(3, 64, true, 1, 1, 1),
            game(2, 103, true, 1, 1, 1),
        ];
        let p = analyze_player("p", None, &matches);
        assert_eq!(p.recent_results, vec![true, true, false]);
        assert_eq!(p.win_rate, 2.0 / 3.0);
    }

    #[test]
    fn three_wins_in_a_row_is_a_hot_streak() {
        let mut matches = streak_games(3, false);
        matches.extend(streak_games(3, true).into_iter().map(|mut m| {
            m.game_creation_ms += 100;
            m
        }));
        let p = analyze_player("p", None, &matches);
        assert_eq!(p.current_streak, 3);
        assert!(p.tags.contains(&PlayerTag::simple(TagKind::HotStreak)));
    }

    #[test]
    fn three_losses_in_a_row_is_a_losing_streak() {
        let p = analyze_player("p", None, &streak_games(4, false));
        assert_eq!(p.current_streak, -4);
        assert!(p.tags.contains(&PlayerTag::simple(TagKind::LosingStreak)));
    }

    #[test]
    fn dominant_champion_becomes_one_trick_only_with_enough_games() {
        let mut matches = streak_games(5, true); // 5 场阿狸
        let mut other = game(99, 64, true, 1, 1, 1);
        other.game_creation_ms = 999;
        matches.push(other);

        // 6 场里 5 场同一英雄 → 绝活
        let p = analyze_player("p", None, &matches);
        assert_eq!(
            p.champion_picks[0],
            ChampionPick {
                champion_id: 103,
                games: 5,
                wins: 5
            }
        );
        assert!(p.tags.contains(&PlayerTag {
            kind: TagKind::OneTrick,
            champion_id: Some(103)
        }));

        // 只有 3 场时不做判断
        let p = analyze_player("p", None, &matches[..3]);
        assert!(!p.tags.iter().any(|t| t.kind == TagKind::OneTrick));
    }

    #[test]
    fn aggressive_and_steady_are_exclusive() {
        let aggressive: Vec<_> = (0..8).map(|i| game(i, 103, i % 2 == 0, 9, 6, 6)).collect();
        let p = analyze_player("p", None, &aggressive);
        assert!(p.tags.contains(&PlayerTag::simple(TagKind::Aggressive)));
        assert!(!p.tags.iter().any(|t| t.kind == TagKind::Steady));

        let steady: Vec<_> = (0..8).map(|i| game(i, 103, i % 2 == 0, 3, 2, 10)).collect();
        let p = analyze_player("p", None, &steady);
        assert!(p.tags.contains(&PlayerTag::simple(TagKind::Steady)));
    }

    #[test]
    fn radar_normalizes_against_thresholds() {
        // 每场 8 杀 0 死 12 助攻、30 分钟 270 刀（9 刀/分）、视野 40 → 全部满分
        let matches: Vec<_> = (0..4)
            .map(|i| {
                let mut m = game(i, 103, true, 8, 0, 12);
                m.creep_score = 270;
                m.vision_score = Some(40);
                m
            })
            .collect();
        let r = analyze_player("p", None, &matches).radar;
        for (name, v) in [
            ("offense", r.offense),
            ("survival", r.survival),
            ("farm", r.farm),
            ("vision", r.vision),
            ("teamwork", r.teamwork),
            ("consistency", r.consistency),
        ] {
            assert!((v - 100.0).abs() < 0.01, "{name} = {v}");
        }
    }

    #[test]
    fn radar_ignores_games_without_vision_data() {
        let mut matches = streak_games(4, true);
        for (i, m) in matches.iter_mut().enumerate() {
            m.vision_score = if i < 2 { Some(40) } else { None };
        }
        let r = analyze_player("p", None, &matches).radar;
        assert!((r.vision - 100.0).abs() < 0.01);
    }

    #[test]
    fn missing_champion_id_is_not_a_pick() {
        let matches = vec![game(1, 0, true, 1, 1, 1), game(2, -1, true, 1, 1, 1)];
        assert!(
            analyze_player("p", None, &matches)
                .champion_picks
                .is_empty()
        );
    }

    #[test]
    fn build_team_records_unavailable_players_and_timestamp() {
        let team = build_team(vec![], vec![], vec!["missing".into()]);
        assert_eq!(team.unavailable, vec!["missing".to_string()]);
        assert!(team.computed_in_ms > 0);
    }
}
