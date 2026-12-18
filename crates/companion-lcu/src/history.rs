//! LCU 当前召唤师战绩响应，外层分页和内层对局数组均名为 games。
use companion_model::{MatchDetail, MatchParticipantDetail, MatchSummary, MatchTeamDetail};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
pub(super) struct History {
    games: Page,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Page {
    games: Vec<Game>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub(super) struct Game {
    game_id: i64,
    game_creation: i64,
    game_duration: u64,
    queue_id: i32,
    game_mode: String,
    map_id: i32,
    participants: Vec<Participant>,
    participant_identities: Vec<Identity>,
    teams: Vec<Team>,
    game_ended_in_early_surrender: Option<bool>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Identity {
    participant_id: i32,
    player: Option<Player>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Player {
    puuid: Option<String>,
    game_name: Option<String>,
    tag_line: Option<String>,
    summoner_name: Option<String>,
    profile_icon: u64,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Team {
    team_id: i32,
    win: Option<String>,
    tower_kills: u32,
    dragon_kills: u32,
    baron_kills: u32,
    inhibitor_kills: u32,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Participant {
    participant_id: i32,
    team_id: i32,
    champion_id: i64,
    spell1_id: i32,
    spell2_id: i32,
    stats: Stats,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Stats {
    player_augment1: i32,
    player_augment2: i32,
    player_augment3: i32,
    player_augment4: i32,
    player_augment5: i32,
    player_augment6: i32,
    champ_level: u32,
    game_ended_in_early_surrender: bool,
    win: bool,
    kills: u32,
    deaths: u32,
    assists: u32,
    total_minions_killed: u32,
    neutral_minions_killed: u32,
    gold_earned: u32,
    total_damage_dealt_to_champions: u32,
    total_damage_taken: u32,
    vision_score: u32,
    #[serde(rename = "timeCCingOthers")]
    cc_time: u32,
    item0: i32,
    item1: i32,
    item2: i32,
    item3: i32,
    item4: i32,
    item5: i32,
    item6: i32,
    perk_primary_style: i32,
    perk_sub_style: i32,
}

impl Stats {
    fn augments(&self) -> Vec<i32> {
        [
            self.player_augment1,
            self.player_augment2,
            self.player_augment3,
            self.player_augment4,
            self.player_augment5,
            self.player_augment6,
        ]
        .into_iter()
        .filter(|id| *id > 0)
        .collect()
    }
    fn items(&self) -> Vec<i32> {
        vec![
            self.item0, self.item1, self.item2, self.item3, self.item4, self.item5, self.item6,
        ]
    }

    fn cs(&self) -> u32 {
        self.total_minions_killed
            .saturating_add(self.neutral_minions_killed)
    }
}

fn percent(part: u32, total: u32) -> u8 {
    if total == 0 {
        return 0;
    }
    let total = u64::from(total);
    ((u64::from(part) * 100 + total / 2) / total).min(100) as u8
}

impl History {
    pub(super) fn summaries(self) -> Vec<MatchSummary> {
        let mut matches: Vec<_> = self
            .games
            .games
            .into_iter()
            .filter_map(Game::summary)
            .collect();
        matches.sort_by_key(|game| std::cmp::Reverse(game.game_creation));
        matches
    }
}

impl Game {
    fn summary(self) -> Option<MatchSummary> {
        // current-summoner 接口将本人放在首位，缺少参赛者的记录不能当作败局。
        let player = self.participants.into_iter().next()?;
        let stats = player.stats;
        Some(MatchSummary {
            augments: stats.augments(),
            team_id: player.team_id,
            champ_level: stats.champ_level,
            game_ended_in_early_surrender: self.game_ended_in_early_surrender.unwrap_or_default()
                || stats.game_ended_in_early_surrender,
            game_id: self.game_id,
            game_creation: self.game_creation,
            game_duration_secs: self.game_duration,
            queue_id: self.queue_id,
            game_mode: self.game_mode,
            map_id: self.map_id,
            champion_id: player.champion_id,
            spell1_id: player.spell1_id,
            spell2_id: player.spell2_id,
            win: stats.win,
            kills: stats.kills,
            deaths: stats.deaths,
            assists: stats.assists,
            cs: stats.cs(),
            gold_earned: stats.gold_earned,
            damage_dealt_to_champions: stats.total_damage_dealt_to_champions,
            damage_taken: stats.total_damage_taken,
            vision_score: stats.vision_score,
            cc_time_secs: stats.cc_time,
            items: stats.items(),
            perk_primary_style: stats.perk_primary_style,
            perk_sub_style: stats.perk_sub_style,
        })
    }

    pub(super) fn detail(self) -> MatchDetail {
        let mut identities: BTreeMap<_, _> = self
            .participant_identities
            .into_iter()
            .filter_map(|identity| {
                identity
                    .player
                    .map(|player| (identity.participant_id, player))
            })
            .collect();
        let mut teams = BTreeMap::<i32, MatchTeamDetail>::new();
        let mut participants = Vec::with_capacity(self.participants.len());
        let mut early = self.game_ended_in_early_surrender.unwrap_or_default();
        for p in self.participants {
            let s = p.stats;
            early |= s.game_ended_in_early_surrender;
            let team = teams.entry(p.team_id).or_default();
            team.team_id = p.team_id;
            team.win |= s.win;
            team.kills += s.kills;
            team.deaths += s.deaths;
            team.assists += s.assists;
            team.gold_earned += s.gold_earned;
            team.total_damage_to_champions += s.total_damage_dealt_to_champions;
            let player = identities.remove(&p.participant_id).unwrap_or_default();
            participants.push(MatchParticipantDetail {
                augments: s.augments(),
                participant_id: p.participant_id,
                team_id: p.team_id,
                puuid: player.puuid,
                game_name: player.game_name,
                tag_line: player.tag_line,
                summoner_name: player.summoner_name,
                profile_icon_id: player.profile_icon,
                champion_id: p.champion_id,
                champ_level: s.champ_level,
                spell1_id: p.spell1_id,
                spell2_id: p.spell2_id,
                win: s.win,
                kills: s.kills,
                deaths: s.deaths,
                assists: s.assists,
                cs: s.cs(),
                gold_earned: s.gold_earned,
                damage_dealt_to_champions: s.total_damage_dealt_to_champions,
                damage_taken: s.total_damage_taken,
                vision_score: s.vision_score,
                cc_time_secs: s.cc_time,
                items: s.items(),
                perk_primary_style: s.perk_primary_style,
                perk_sub_style: s.perk_sub_style,
                ..Default::default()
            });
        }
        for raw in self.teams {
            let team = teams.entry(raw.team_id).or_default();
            team.team_id = raw.team_id;
            if let Some(win) = raw.win {
                team.win = win == "Win";
            }
            team.tower_kills = raw.tower_kills;
            team.dragon_kills = raw.dragon_kills;
            team.baron_kills = raw.baron_kills;
            team.inhibitor_kills = raw.inhibitor_kills;
        }
        for p in &mut participants {
            let team = &teams[&p.team_id];
            p.kill_participation = percent(p.kills.saturating_add(p.assists), team.kills);
            p.damage_share = percent(p.damage_dealt_to_champions, team.total_damage_to_champions);
        }
        participants.sort_by_key(|p| (p.team_id, p.participant_id));
        MatchDetail {
            game_id: self.game_id,
            game_creation: self.game_creation,
            game_duration_secs: self.game_duration,
            queue_id: self.queue_id,
            game_mode: self.game_mode,
            map_id: self.map_id,
            game_ended_in_early_surrender: early,
            teams: teams.into_values().collect(),
            participants,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detail_joins_by_id_and_rounds_shares_even_with_zero_totals() {
        use serde_json::json;
        let players: Vec<_> = (1..=10)
            .rev()
            .map(|id| {
                json!({
                    "participantId":id,"teamId":if id<=5 {100}else{200},
                    "stats":{"playerAugment1":1,"playerAugment2":2,"playerAugment3":3,"playerAugment4":4,"playerAugment5":5,"playerAugment6":6,"kills":if id==1 {1}else if id==2 {5}else{0},
                        "assists":1,"deaths":2,"goldEarned":100,
                        "totalDamageDealtToChampions":if id==1 {1}else if id==2 {7}else{0},
                        "gameEndedInEarlySurrender":id==10,"champLevel":3}
                })
            })
            .collect();
        let ids: Vec<_> = (1..=10)
            .map(
                |id| json!({"participantId":id,"player":{"puuid":id.to_string(),"profileIcon":id}}),
            )
            .collect();
        let game: Game =
            serde_json::from_value(json!({"participants":players,"participantIdentities":ids,
            "teams":[{"teamId":200,"win":"Fail"},{"teamId":100,"win":"Win","towerKills":2}]}))
            .unwrap();
        let detail = game.detail();
        assert!(detail.game_ended_in_early_surrender);
        assert_eq!(detail.participants.len(), 10);
        for (i, p) in detail.participants.iter().enumerate() {
            assert_eq!(p.augments, [1, 2, 3, 4, 5, 6]);
            assert_eq!(p.puuid, Some((i + 1).to_string()));
            assert_eq!(p.profile_icon_id, (i + 1) as u64);
            assert_eq!(p.items.len(), 7);
        }
        let [blue, red] = detail.teams.as_slice() else {
            panic!()
        };
        assert!(blue.win && !red.win);
        assert_eq!(
            (
                blue.kills,
                blue.assists,
                blue.total_damage_to_champions,
                blue.tower_kills
            ),
            (6, 5, 8, 2)
        );
        assert_eq!((red.kills, red.deaths, red.gold_earned), (0, 10, 500));
        let first = &detail.participants[0];
        assert_eq!((first.kill_participation, first.damage_share), (33, 13));
        assert!(
            detail.participants[5..]
                .iter()
                .all(|p| p.kill_participation == 0 && p.damage_share == 0)
        );
    }

    #[test]
    fn kiwi_and_partial_games_are_sorted_and_mapped() {
        let data: History = serde_json::from_value(serde_json::json!({"games":{"games":[
            {"gameCreation":1,"participants":[{"stats":{"kills":1}}]},
            {"gameCreation":3,"participants":[]},
            {"gameId":123,"gameCreation":2,"gameDuration":901,"queueId":2400,"gameMode":"KIWI","mapId":30,
             "participants":[{"championId":103,"spell1Id":4,"spell2Id":7,"stats":{
                "win":true,"playerAugment1":7,"playerAugment2":-1,"playerAugment6":9,"kills":6,"deaths":2,"assists":8,"totalMinionsKilled":50,"neutralMinionsKilled":7,
                "timeCCingOthers":9,"totalDamageDealtToChampions":1234,"totalDamageTaken":4321,
                "goldEarned":4567,"visionScore":8,"perkPrimaryStyle":8000,"perkSubStyle":8100,
                "item0":228002,"item6":3363
             }}]}
        ]}})).unwrap();
        let games = data.summaries();
        assert_eq!(games.len(), 2);
        assert_eq!(games[1].items, vec![0; 7]);
        let game = &games[0];
        assert_eq!(
            (game.game_id, game.queue_id, game.game_mode.as_str()),
            (123, 2400, "KIWI")
        );
        assert_eq!(game.augments, [7, 9]);
        assert_eq!(game.items, [228002, 0, 0, 0, 0, 0, 3363]);
        assert_eq!(
            (game.cs, game.cc_time_secs, game.game_duration_secs),
            (57, 9, 901)
        );
        assert_eq!(
            (game.damage_taken, game.damage_dealt_to_champions),
            (4321, 1234)
        );
        let json = serde_json::to_value(game).unwrap();
        assert_eq!(json["spell1Id"], 4);
        assert_eq!(json["perkSubStyle"], 8100);
    }
}
